import { eq, sql } from 'drizzle-orm';
import { db } from '../db/client.js';
import * as schema from '../db/schema.js';
import { AppError } from '../util/errors.js';
import {
  ARCANE_GUIDANCE_ITEM_ID,
  ARCANE_GUIDANCE_NOTIFICATION_KIND,
} from './arcaneGuidance.js';

export const EVENT_RED_PACKET_ITEM_ID = 'event_red_packet';
export const EVENT_RED_PACKET_CONFIG_KEY = 'event-red-packet:config';

export const EVENT_RED_PACKET_ITEM_META = {
  itemId: EVENT_RED_PACKET_ITEM_ID,
  name: '活动红包',
  description: '活动期间抛竿有概率获得。开启后可随机获得金币、遗物、奥秘碎片、全服任意稀有度鱼获或珍稀道具（可在道具市场交易；开出的鱼获不计入亲自钓获）。',
  definitionVersion: 'v1',
  imagePath: '/items/event-red-packet.webp',
  category: 'consumable',
  marketSellerFeeBasisPoints: 1800,
  openReward: { relics: 0, fragments: 0, isRedPacket: true },
} as const;

export interface EventRedPacketConfig {
  enabled: boolean;
  /** Probability per completed cast (0..1), default 0.01 = 1% */
  dropRatePerCast: number;
  startsAt: string | null;
  endsAt: string | null;
}

export const DEFAULT_EVENT_RED_PACKET_CONFIG: EventRedPacketConfig = {
  enabled: false,
  dropRatePerCast: 0.01,
  startsAt: null,
  endsAt: null,
};

export function normalizeEventRedPacketConfig(raw: any): EventRedPacketConfig {
  const enabled = raw && typeof raw === 'object' && typeof raw.enabled === 'boolean'
    ? raw.enabled
    : DEFAULT_EVENT_RED_PACKET_CONFIG.enabled;
  const rawRate = Number(raw?.dropRatePerCast);
  const dropRatePerCast = Number.isFinite(rawRate) && rawRate >= 0 && rawRate <= 1
    ? rawRate
    : DEFAULT_EVENT_RED_PACKET_CONFIG.dropRatePerCast;
  const parseIso = (v: any): string | null => {
    if (!v || typeof v !== 'string') return null;
    const trimmed = v.trim();
    if (!trimmed) return null;
    const ms = Date.parse(trimmed);
    return Number.isFinite(ms) ? new Date(ms).toISOString() : null;
  };
  return {
    enabled,
    dropRatePerCast,
    startsAt: parseIso(raw?.startsAt),
    endsAt: parseIso(raw?.endsAt),
  };
}

export function isRedPacketEventActive(config: EventRedPacketConfig, now: Date = new Date()): boolean {
  if (!config.enabled || config.dropRatePerCast <= 0) return false;
  const nowMs = now.getTime();
  if (config.startsAt) {
    const startMs = Date.parse(config.startsAt);
    if (Number.isFinite(startMs) && nowMs < startMs) return false;
  }
  if (config.endsAt) {
    const endMs = Date.parse(config.endsAt);
    if (Number.isFinite(endMs) && nowMs > endMs) return false;
  }
  return true;
}

let cachedRedPacketConfig: { loadedAt: number; value: EventRedPacketConfig } | null = null;

export function invalidateRedPacketConfigCache() {
  cachedRedPacketConfig = null;
}

export async function loadEventRedPacketConfig(conn: any = db): Promise<EventRedPacketConfig> {
  const now = Date.now();
  if (conn === db && cachedRedPacketConfig && now - cachedRedPacketConfig.loadedAt < 3_000) {
    return cachedRedPacketConfig.value;
  }
  const rows = await conn
    .select({ value: schema.globalSettings.value })
    .from(schema.globalSettings)
    .where(eq(schema.globalSettings.key, EVENT_RED_PACKET_CONFIG_KEY))
    .limit(1);
  const normalized = normalizeEventRedPacketConfig(rows[0]?.value);
  if (conn === db) {
    cachedRedPacketConfig = { loadedAt: now, value: normalized };
  }
  return normalized;
}

export async function saveEventRedPacketConfig(input: any, conn: any = db): Promise<EventRedPacketConfig> {
  const normalized = normalizeEventRedPacketConfig(input);
  await conn.insert(schema.globalSettings).values({
    key: EVENT_RED_PACKET_CONFIG_KEY,
    value: normalized,
    updatedAt: new Date(),
  }).onConflictDoUpdate({
    target: schema.globalSettings.key,
    set: { value: normalized, updatedAt: new Date() },
  });
  invalidateRedPacketConfigCache();
  return normalized;
}

/**
 * Rolls how many event red packets drop across `castCount` completed casts.
 */
export function rollRedPacketDropCount(
  castCount: number,
  dropRatePerCast: number,
  rng: () => number = Math.random,
): number {
  const casts = Math.max(0, Math.floor(castCount));
  if (casts <= 0 || dropRatePerCast <= 0) return 0;
  if (dropRatePerCast >= 1) return casts;
  let drops = 0;
  for (let i = 0; i < casts; i += 1) {
    if (rng() < dropRatePerCast) drops += 1;
  }
  return drops;
}

export async function tryDropEventRedPacketsTx(
  tx: any,
  params: {
    playerId: string;
    castCount: number;
    isBot?: boolean;
    now?: Date;
  },
): Promise<number> {
  if (params.isBot || params.castCount <= 0) return 0;
  const config = await loadEventRedPacketConfig();
  const now = params.now ?? new Date();
  if (!isRedPacketEventActive(config, now)) return 0;
  const dropped = rollRedPacketDropCount(params.castCount, config.dropRatePerCast);
  if (dropped <= 0) return 0;

  const key = `player-items:${params.playerId}`;
  const row = (await tx.select().from(schema.globalSettings).where(eq(schema.globalSettings.key, key)))[0];
  const prev = row?.value && typeof row.value === 'object' ? { ...(row.value as Record<string, number>) } : {};
  prev[EVENT_RED_PACKET_ITEM_ID] = Number(prev[EVENT_RED_PACKET_ITEM_ID] ?? 0) + dropped;
  await tx.insert(schema.globalSettings).values({ key, value: prev })
    .onConflictDoUpdate({ target: schema.globalSettings.key, set: { value: prev, updatedAt: new Date() } });
  return dropped;
}

function pickWeighted<T>(items: ReadonlyArray<{ value: T; weight: number }>, rng: () => number): T {
  const total = items.reduce((s, it) => s + Math.max(0, it.weight), 0);
  let r = rng() * total;
  for (const it of items) {
    r -= Math.max(0, it.weight);
    if (r < 0) return it.value;
  }
  return items[items.length - 1]!.value;
}

function randIntInclusive(min: number, max: number, rng: () => number): number {
  return min + Math.floor(rng() * (max - min + 1));
}

export const RED_PACKET_CATEGORY_WEIGHTS = [
  { value: 'gold' as const, weight: 34 },
  { value: 'relics' as const, weight: 20 },
  { value: 'fragments' as const, weight: 10 },
  { value: 'fish' as const, weight: 24 },
  { value: 'item' as const, weight: 12 },
] as const;

export const RED_PACKET_FISH_RARITY_WEIGHTS = [
  { value: 'common', weight: 35.0 },
  { value: 'uncommon', weight: 24.0 },
  { value: 'fine', weight: 16.0 },
  { value: 'rare', weight: 11.0 },
  { value: 'epic', weight: 7.0 },
  { value: 'legendary', weight: 4.2 },
  { value: 'mythic', weight: 2.0 },
  { value: 'exotic', weight: 0.65 },
  { value: 'arcane', weight: 0.15 },
] as const;

export type RedPacketItemPoolEntry =
  | { kind: 'item'; itemId: string; name: string; minQty: number; maxQty: number }
  | { kind: 'chest'; chestId: string; name: string; minQty: number; maxQty: number };

export const RED_PACKET_ITEM_POOL: ReadonlyArray<{ value: RedPacketItemPoolEntry; weight: number }> = [
  { value: { kind: 'item', itemId: 'furnace_carbon', name: '炉岩碳', minQty: 1, maxQty: 3 }, weight: 60.0 },
  { value: { kind: 'item', itemId: 'legendary_gear_crystal', name: '传说结晶', minQty: 1, maxQty: 1 }, weight: 22.0 },
  { value: { kind: 'item', itemId: 'mythic_gear_crystal', name: '神话结晶', minQty: 1, maxQty: 1 }, weight: 10.0 },
  { value: { kind: 'item', itemId: 'exotic_gear_crystal', name: '奇异结晶', minQty: 1, maxQty: 1 }, weight: 4.5 },
  { value: { kind: 'chest', chestId: 'arcane_gear_chest', name: '奥术宝箱', minQty: 1, maxQty: 1 }, weight: 2.0 },
  { value: { kind: 'item', itemId: 'relic_fragment_gift_box', name: '遗物碎片礼盒', minQty: 1, maxQty: 1 }, weight: 1.0 },
  { value: { kind: 'item', itemId: ARCANE_GUIDANCE_ITEM_ID, name: '奥秘指引', minQty: 1, maxQty: 1 }, weight: 0.5 },
];

export type RedPacketSingleReward =
  | { kind: 'gold'; amount: number }
  | { kind: 'relics'; amount: number }
  | { kind: 'fragments'; amount: number }
  | { kind: 'fish'; fishId: string; name: string; rarity: string; quantity: number }
  | { kind: 'item'; itemId: string; name: string; quantity: number }
  | { kind: 'chest'; chestId: string; name: string; quantity: number };

export function rollSingleRedPacketReward(
  fishByRarity: Map<string, Array<{ id: string; name: string; rarity: string }>>,
  rng: () => number = Math.random,
): RedPacketSingleReward {
  const category = pickWeighted(RED_PACKET_CATEGORY_WEIGHTS, rng);

  if (category === 'gold') {
    const tier = pickWeighted([
      { value: [2_000, 10_000] as const, weight: 75 },
      { value: [10_000, 50_000] as const, weight: 20 },
      { value: [50_000, 200_000] as const, weight: 5 },
    ], rng);
    return { kind: 'gold', amount: randIntInclusive(tier[0], tier[1], rng) };
  }

  if (category === 'relics') {
    const tier = pickWeighted([
      { value: [5, 25] as const, weight: 75 },
      { value: [25, 80] as const, weight: 20 },
      { value: [80, 200] as const, weight: 5 },
    ], rng);
    return { kind: 'relics', amount: randIntInclusive(tier[0], tier[1], rng) };
  }

  if (category === 'fragments') {
    const tier = pickWeighted([
      { value: [1, 5] as const, weight: 75 },
      { value: [5, 15] as const, weight: 20 },
      { value: [15, 40] as const, weight: 5 },
    ], rng);
    return { kind: 'fragments', amount: randIntInclusive(tier[0], tier[1], rng) };
  }

  if (category === 'fish') {
    const rarity = pickWeighted(RED_PACKET_FISH_RARITY_WEIGHTS, rng);
    const list = fishByRarity.get(rarity) ?? fishByRarity.get('common') ?? [];
    if (list.length > 0) {
      const f = list[Math.floor(rng() * list.length)]!;
      return { kind: 'fish', fishId: f.id, name: f.name, rarity: f.rarity, quantity: 1 };
    }
    // Fallback if fish table empty in unit tests
    return { kind: 'gold', amount: randIntInclusive(2_000, 10_000, rng) };
  }

  const picked = pickWeighted(RED_PACKET_ITEM_POOL, rng);
  const qty = randIntInclusive(picked.minQty, picked.maxQty, rng);
  if (picked.kind === 'chest') {
    return { kind: 'chest', chestId: picked.chestId, name: picked.name, quantity: qty };
  }
  return { kind: 'item', itemId: picked.itemId, name: picked.name, quantity: qty };
}

export interface RedPacketOpenSummary {
  gold: number;
  relics: number;
  fragments: number;
  fish: Array<{ fishId: string; name: string; rarity: string; quantity: number }>;
  items: Array<{ itemId: string; name: string; quantity: number }>;
  chests: Array<{ chestId: string; name: string; quantity: number }>;
}

const RARITY_SORT_INDEX: Record<string, number> = {
  arcane: 0, exotic: 1, mythic: 2, legendary: 3, epic: 4, rare: 5, fine: 6, uncommon: 7, common: 8,
};

/**
 * Opens `quantity` event red packets inside an existing player-locked transaction.
 * Fish awarded from red packets do NOT increment `totalCaught` or `players.totalFishCaught`.
 */
export async function openEventRedPacketsTx(
  tx: any,
  playerId: string,
  quantity: number,
  now: Date = new Date(),
): Promise<{ summary: RedPacketOpenSummary; remainingQuantity: number }> {
  const qty = Math.floor(Number(quantity));
  if (!Number.isSafeInteger(qty) || qty < 1 || qty > 100) {
    throw new AppError('INVALID_QUANTITY', '单次最多开启 100 个活动红包。');
  }

  const itemKey = `player-items:${playerId}`;
  const itemRow = (await tx.select().from(schema.globalSettings).where(eq(schema.globalSettings.key, itemKey)))[0];
  const counts: Record<string, number> = itemRow?.value && typeof itemRow.value === 'object'
    ? { ...(itemRow.value as Record<string, number>) }
    : {};
  const owned = Number(counts[EVENT_RED_PACKET_ITEM_ID] ?? 0);
  if (owned < qty) {
    throw new AppError('INSUFFICIENT_ITEM', '活动红包数量不足。');
  }
  counts[EVENT_RED_PACKET_ITEM_ID] = owned - qty;

  const allFish = await tx.select({
    id: schema.fish.id,
    name: schema.fish.name,
    rarity: schema.fish.rarity,
  }).from(schema.fish);
  const fishByRarity = new Map<string, Array<{ id: string; name: string; rarity: string }>>();
  for (const f of allFish) {
    const arr = fishByRarity.get(f.rarity) ?? [];
    arr.push(f);
    fishByRarity.set(f.rarity, arr);
  }

  let gold = 0;
  let relics = 0;
  let fragments = 0;
  const fishMap = new Map<string, { fishId: string; name: string; rarity: string; quantity: number }>();
  const itemMap = new Map<string, { itemId: string; name: string; quantity: number }>();
  const chestMap = new Map<string, { chestId: string; name: string; quantity: number }>();

  for (let i = 0; i < qty; i += 1) {
    const r = rollSingleRedPacketReward(fishByRarity);
    if (r.kind === 'gold') gold += r.amount;
    else if (r.kind === 'relics') relics += r.amount;
    else if (r.kind === 'fragments') fragments += r.amount;
    else if (r.kind === 'fish') {
      const prev = fishMap.get(r.fishId);
      if (prev) prev.quantity += r.quantity;
      else fishMap.set(r.fishId, { ...r });
    } else if (r.kind === 'item') {
      const prev = itemMap.get(r.itemId);
      if (prev) prev.quantity += r.quantity;
      else itemMap.set(r.itemId, { itemId: r.itemId, name: r.name, quantity: r.quantity });
    } else if (r.kind === 'chest') {
      const prev = chestMap.get(r.chestId);
      if (prev) prev.quantity += r.quantity;
      else chestMap.set(r.chestId, { chestId: r.chestId, name: r.name, quantity: r.quantity });
    }
  }

  // Apply item rewards to counts & save once
  for (const it of itemMap.values()) {
    counts[it.itemId] = Number(counts[it.itemId] ?? 0) + it.quantity;
  }
  await tx.insert(schema.globalSettings).values({ key: itemKey, value: counts })
    .onConflictDoUpdate({ target: schema.globalSettings.key, set: { value: counts, updatedAt: new Date() } });

  // Apply currency rewards
  if (gold > 0 || relics > 0 || fragments > 0) {
    await tx.update(schema.players).set({
      gold: sql`${schema.players.gold} + ${gold}`,
      relics: sql`${schema.players.relics} + ${relics}`,
      fragments: sql`${schema.players.fragments} + ${fragments}`,
    }).where(eq(schema.players.id, playerId));
  }

  // Apply fish rewards WITHOUT incrementing totalCaught or players.totalFishCaught
  for (const f of fishMap.values()) {
    await tx.insert(schema.playerInventoryFish).values({
      playerId,
      fishId: f.fishId,
      quantity: f.quantity,
      totalCaught: 0,
    }).onConflictDoUpdate({
      target: [schema.playerInventoryFish.playerId, schema.playerInventoryFish.fishId],
      set: {
        quantity: sql`${schema.playerInventoryFish.quantity} + ${f.quantity}`,
      },
    });
    if (f.rarity === 'arcane' || f.rarity === 'exotic') {
      await tx.insert(schema.globalNotifications).values({
        kind: 'red_packet_fish',
        playerId,
        fishId: f.fishId,
        quantity: f.quantity,
        startsAt: now,
        endsAt: new Date(now.getTime() + 60_000),
      });
    }
  }

  // Apply chest rewards
  for (const ch of chestMap.values()) {
    await tx.insert(schema.playerChests)
      .values({ playerId, chestId: ch.chestId, quantity: ch.quantity })
      .onConflictDoUpdate({
        target: [schema.playerChests.playerId, schema.playerChests.chestId],
        set: { quantity: sql`${schema.playerChests.quantity} + ${ch.quantity}` },
      });
  }

  // Global notifications for rare items (distinct red_packet_item kind)
  const guidanceAward = itemMap.get(ARCANE_GUIDANCE_ITEM_ID);
  if (guidanceAward && guidanceAward.quantity > 0) {
    await tx.insert(schema.globalNotifications).values({
      kind: 'red_packet_item',
      playerId,
      fishId: ARCANE_GUIDANCE_ITEM_ID,
      quantity: guidanceAward.quantity,
      startsAt: now,
      endsAt: new Date(now.getTime() + 60_000),
    });
  }
  const giftBoxAward = itemMap.get('relic_fragment_gift_box');
  if (giftBoxAward && giftBoxAward.quantity > 0) {
    await tx.insert(schema.globalNotifications).values({
      kind: 'red_packet_item',
      playerId,
      fishId: 'relic_fragment_gift_box',
      quantity: giftBoxAward.quantity,
      startsAt: now,
      endsAt: new Date(now.getTime() + 60_000),
    });
  }

  const fish = [...fishMap.values()].sort(
    (a, b) => (RARITY_SORT_INDEX[a.rarity] ?? 99) - (RARITY_SORT_INDEX[b.rarity] ?? 99),
  );
  const items = [...itemMap.values()];
  const chests = [...chestMap.values()];

  return {
    summary: { gold, relics, fragments, fish, items, chests },
    remainingQuantity: counts[EVENT_RED_PACKET_ITEM_ID] ?? 0,
  };
}
