import { randomUUID } from 'node:crypto';
import { eq, sql } from 'drizzle-orm';
import { db } from '../db/client.js';
import * as schema from '../db/schema.js';
import { AppError } from '../util/errors.js';
import { withPlayerLock } from './playerLock.js';
import { ARCANE_GUIDANCE_ITEM_ID } from './arcaneGuidance.js';
import { EVENT_RED_PACKET_ITEM_ID } from './redPacket.js';
import { addPlayerLighthouseFreeDrawsTx } from '../routes/lighthouse.js';

export const GOLDEN_TIDE_SHOP_CONFIG_KEY = 'golden-tide:shop';
export const GOLDEN_TIDE_PLAYER_POINTS_PREFIX = 'golden-tide:player-points:';

export type GoldenTideShopRewardType =
  | 'item'
  | 'chest'
  | 'gold'
  | 'relics'
  | 'fragments'
  | 'lighthouse_draws';

export interface GoldenTideShopItem {
  id: string;
  name: string;
  description: string;
  enabled: boolean;
  costPoints: number;
  rewardType: GoldenTideShopRewardType;
  rewardId: string | null;
  quantity: number;
  dailyLimit: number | null;
  totalLimit: number | null;
  sortOrder: number;
}

export interface GoldenTideRankPointsConfig {
  rank1: number;
  rank2: number;
  rank3: number;
  rank4: number;
  rank5: number;
  top10: number;
  participation: number;
}

export interface GoldenTideShopConfig {
  rankPoints: GoldenTideRankPointsConfig;
  items: GoldenTideShopItem[];
}

export interface GoldenTidePointsLog {
  id: string;
  kind: 'earn' | 'redeem';
  delta: number;
  balanceAfter: number;
  note: string;
  at: string;
}

export interface GoldenTidePlayerPointsState {
  balance: number;
  totalEarned: number;
  totalSpent: number;
  dailyPurchasesDate: string;
  dailyPurchases: Record<string, number>;
  totalPurchases: Record<string, number>;
  logs: GoldenTidePointsLog[];
}

export const DEFAULT_RANK_POINTS_CONFIG: GoldenTideRankPointsConfig = {
  rank1: 100,
  rank2: 70,
  rank3: 50,
  rank4: 35,
  rank5: 25,
  top10: 15,
  participation: 10,
};

export const DEFAULT_GOLDEN_TIDE_SHOP_ITEMS: GoldenTideShopItem[] = [
  {
    id: 'gt-shop-carbon-10',
    name: '炉岩碳 ×10',
    description: '用于魔法石升阶与单槽重随。',
    enabled: true,
    costPoints: 20,
    rewardType: 'item',
    rewardId: 'furnace_carbon',
    quantity: 10,
    dailyLimit: null,
    totalLimit: null,
    sortOrder: 10,
  },
  {
    id: 'gt-shop-relics-500',
    name: '遗物补给 ×500',
    description: '直接存入遗物账户。',
    enabled: true,
    costPoints: 25,
    rewardType: 'relics',
    rewardId: null,
    quantity: 500,
    dailyLimit: null,
    totalLimit: null,
    sortOrder: 20,
  },
  {
    id: 'gt-shop-arcane-chest-1',
    name: '奥术宝箱 ×1',
    description: '可开出高稀有度装备。',
    enabled: true,
    costPoints: 40,
    rewardType: 'chest',
    rewardId: 'arcane_gear_chest',
    quantity: 1,
    dailyLimit: 3,
    totalLimit: null,
    sortOrder: 30,
  },
  {
    id: 'gt-shop-lighthouse-2',
    name: '灯塔免费抽奖 ×2',
    description: '灯塔祈愿免金币抽奖次数（可累计）。',
    enabled: true,
    costPoints: 50,
    rewardType: 'lighthouse_draws',
    rewardId: null,
    quantity: 2,
    dailyLimit: 2,
    totalLimit: null,
    sortOrder: 40,
  },
  {
    id: 'gt-shop-gift-box-1',
    name: '遗物碎片礼盒 ×1',
    description: '开启固定获得 800 遗物和 80 奥秘碎片。',
    enabled: true,
    costPoints: 60,
    rewardType: 'item',
    rewardId: 'relic_fragment_gift_box',
    quantity: 1,
    dailyLimit: 2,
    totalLimit: null,
    sortOrder: 50,
  },
  {
    id: 'gt-shop-arcane-guidance-1',
    name: '奥秘指引 ×1',
    description: '使用后下一杆必定钓得当前地图奥秘鱼 1 条。',
    enabled: true,
    costPoints: 150,
    rewardType: 'item',
    rewardId: ARCANE_GUIDANCE_ITEM_ID,
    quantity: 1,
    dailyLimit: 1,
    totalLimit: null,
    sortOrder: 60,
  },
];

const VALID_REWARD_TYPES: readonly GoldenTideShopRewardType[] = [
  'item', 'chest', 'gold', 'relics', 'fragments', 'lighthouse_draws',
];

const VALID_ITEM_IDS = new Set([
  'furnace_carbon',
  'legendary_gear_crystal',
  'mythic_gear_crystal',
  'exotic_gear_crystal',
  'relic_fragment_gift_box',
  ARCANE_GUIDANCE_ITEM_ID,
  EVENT_RED_PACKET_ITEM_ID,
]);

const VALID_CHEST_IDS = new Set([
  'rusted_gear_chest',
  'mysterious_gear_chest',
  'arcane_gear_chest',
]);

function chinaDate(now: Date = new Date()): string {
  const shifted = new Date(now.getTime() + 8 * 3600 * 1000);
  const p = (n: number) => String(n).padStart(2, '0');
  return `${shifted.getUTCFullYear()}-${p(shifted.getUTCMonth() + 1)}-${p(shifted.getUTCDate())}`;
}

function clampInt(v: any, min: number, max: number, fallback: number): number {
  const n = Math.floor(Number(v));
  if (!Number.isFinite(n)) return fallback;
  return Math.max(min, Math.min(max, n));
}

export function normalizeRankPointsConfig(raw: any): GoldenTideRankPointsConfig {
  const src = raw && typeof raw === 'object' ? raw : {};
  return {
    rank1: clampInt(src.rank1, 0, 100_000, DEFAULT_RANK_POINTS_CONFIG.rank1),
    rank2: clampInt(src.rank2, 0, 100_000, DEFAULT_RANK_POINTS_CONFIG.rank2),
    rank3: clampInt(src.rank3, 0, 100_000, DEFAULT_RANK_POINTS_CONFIG.rank3),
    rank4: clampInt(src.rank4, 0, 100_000, DEFAULT_RANK_POINTS_CONFIG.rank4),
    rank5: clampInt(src.rank5, 0, 100_000, DEFAULT_RANK_POINTS_CONFIG.rank5),
    top10: clampInt(src.top10, 0, 100_000, DEFAULT_RANK_POINTS_CONFIG.top10),
    participation: clampInt(src.participation, 0, 100_000, DEFAULT_RANK_POINTS_CONFIG.participation),
  };
}

export function pointsForGoldenTideRank(rank: number, cfg: GoldenTideRankPointsConfig): number {
  if (rank === 1) return cfg.rank1;
  if (rank === 2) return cfg.rank2;
  if (rank === 3) return cfg.rank3;
  if (rank === 4) return cfg.rank4;
  if (rank === 5) return cfg.rank5;
  if (rank >= 6 && rank <= 10) return cfg.top10;
  if (rank > 10) return cfg.participation;
  return 0;
}

export function normalizeGoldenTideShopItem(raw: any, index: number): GoldenTideShopItem | null {
  if (!raw || typeof raw !== 'object') return null;
  const rewardType: GoldenTideShopRewardType = VALID_REWARD_TYPES.includes(raw.rewardType)
    ? raw.rewardType
    : 'item';
  let rewardId: string | null = typeof raw.rewardId === 'string' && raw.rewardId.trim() ? raw.rewardId.trim() : null;
  if (rewardType === 'item' && (!rewardId || !VALID_ITEM_IDS.has(rewardId))) {
    rewardId = 'furnace_carbon';
  } else if (rewardType === 'chest' && (!rewardId || !VALID_CHEST_IDS.has(rewardId))) {
    rewardId = 'arcane_gear_chest';
  } else if (rewardType !== 'item' && rewardType !== 'chest') {
    rewardId = null;
  }
  const name = typeof raw.name === 'string' && raw.name.trim()
    ? raw.name.trim().slice(0, 60)
    : `兑换物品 #${index + 1}`;
  const description = typeof raw.description === 'string'
    ? raw.description.trim().slice(0, 160)
    : '';
  const id = typeof raw.id === 'string' && raw.id.trim()
    ? raw.id.trim().slice(0, 64)
    : `gt-shop-${randomUUID().slice(0, 8)}`;
  const costPoints = clampInt(raw.costPoints, 1, 1_000_000, 50);
  const quantity = clampInt(raw.quantity, 1, 100_000_000, 1);
  const dailyLimitRaw = raw.dailyLimit === null || raw.dailyLimit === '' || raw.dailyLimit === undefined ? 0 : Math.floor(Number(raw.dailyLimit));
  const totalLimitRaw = raw.totalLimit === null || raw.totalLimit === '' || raw.totalLimit === undefined ? 0 : Math.floor(Number(raw.totalLimit));
  const dailyLimit = Number.isFinite(dailyLimitRaw) && dailyLimitRaw > 0 ? Math.min(10_000, dailyLimitRaw) : null;
  const totalLimit = Number.isFinite(totalLimitRaw) && totalLimitRaw > 0 ? Math.min(100_000, totalLimitRaw) : null;
  const sortOrder = clampInt(raw.sortOrder, 0, 10_000, (index + 1) * 10);
  return {
    id,
    name,
    description,
    enabled: raw.enabled !== false,
    costPoints,
    rewardType,
    rewardId,
    quantity,
    dailyLimit,
    totalLimit,
    sortOrder,
  };
}

export function normalizeGoldenTideShopConfig(raw: any): GoldenTideShopConfig {
  if (!raw || typeof raw !== 'object') {
    return {
      rankPoints: { ...DEFAULT_RANK_POINTS_CONFIG },
      items: DEFAULT_GOLDEN_TIDE_SHOP_ITEMS.map((it) => ({ ...it })),
    };
  }
  const rankPoints = normalizeRankPointsConfig(raw.rankPoints);
  const items = Array.isArray(raw.items)
    ? raw.items
        .map((it: any, idx: number) => normalizeGoldenTideShopItem(it, idx))
        .filter((it: GoldenTideShopItem | null): it is GoldenTideShopItem => it !== null)
        .sort((a: GoldenTideShopItem, b: GoldenTideShopItem) => a.sortOrder - b.sortOrder)
    : DEFAULT_GOLDEN_TIDE_SHOP_ITEMS.map((it) => ({ ...it }));
  return { rankPoints, items };
}

let shopCache: { value: GoldenTideShopConfig; expiresAt: number } | null = null;
const SHOP_CACHE_TTL_MS = 10_000;

export function invalidateGoldenTideShopCache() {
  shopCache = null;
}

export async function loadGoldenTideShopConfig(conn: any = db): Promise<GoldenTideShopConfig> {
  const now = Date.now();
  if (conn === db && shopCache && shopCache.expiresAt > now) {
    return shopCache.value;
  }
  const row = (await conn
    .select()
    .from(schema.globalSettings)
    .where(eq(schema.globalSettings.key, GOLDEN_TIDE_SHOP_CONFIG_KEY)))[0];
  const cfg = normalizeGoldenTideShopConfig(row?.value);
  if (conn === db) {
    shopCache = { value: cfg, expiresAt: now + SHOP_CACHE_TTL_MS };
  }
  return cfg;
}

export async function saveGoldenTideShopConfig(input: any, conn: any = db): Promise<GoldenTideShopConfig> {
  const prev = await loadGoldenTideShopConfig(conn);
  const merged = normalizeGoldenTideShopConfig({
    rankPoints: input?.rankPoints !== undefined ? input.rankPoints : prev.rankPoints,
    items: input?.items !== undefined ? input.items : prev.items,
  });
  await conn
    .insert(schema.globalSettings)
    .values({ key: GOLDEN_TIDE_SHOP_CONFIG_KEY, value: merged })
    .onConflictDoUpdate({
      target: schema.globalSettings.key,
      set: { value: merged, updatedAt: new Date() },
    });
  invalidateGoldenTideShopCache();
  return merged;
}

function emptyPlayerPointsState(today: string): GoldenTidePlayerPointsState {
  return {
    balance: 0,
    totalEarned: 0,
    totalSpent: 0,
    dailyPurchasesDate: today,
    dailyPurchases: {},
    totalPurchases: {},
    logs: [],
  };
}

export async function loadPlayerGoldenTidePoints(
  playerId: string,
  conn: any = db,
  now: Date = new Date(),
): Promise<GoldenTidePlayerPointsState> {
  const today = chinaDate(now);
  const key = `${GOLDEN_TIDE_PLAYER_POINTS_PREFIX}${playerId}`;
  const row = (await conn.select().from(schema.globalSettings).where(eq(schema.globalSettings.key, key)))[0];
  const raw = row?.value as Partial<GoldenTidePlayerPointsState> | undefined;
  if (!raw || typeof raw !== 'object') return emptyPlayerPointsState(today);
  const sameDay = raw.dailyPurchasesDate === today;
  return {
    balance: Math.max(0, Math.floor(Number(raw.balance ?? 0))),
    totalEarned: Math.max(0, Math.floor(Number(raw.totalEarned ?? 0))),
    totalSpent: Math.max(0, Math.floor(Number(raw.totalSpent ?? 0))),
    dailyPurchasesDate: today,
    dailyPurchases: sameDay && raw.dailyPurchases && typeof raw.dailyPurchases === 'object' ? { ...raw.dailyPurchases } : {},
    totalPurchases: raw.totalPurchases && typeof raw.totalPurchases === 'object' ? { ...raw.totalPurchases } : {},
    logs: Array.isArray(raw.logs) ? raw.logs.slice(0, 30) : [],
  };
}

async function savePlayerGoldenTidePointsTx(
  tx: any,
  playerId: string,
  state: GoldenTidePlayerPointsState,
) {
  const key = `${GOLDEN_TIDE_PLAYER_POINTS_PREFIX}${playerId}`;
  await tx
    .insert(schema.globalSettings)
    .values({ key, value: state })
    .onConflictDoUpdate({
      target: schema.globalSettings.key,
      set: { value: state, updatedAt: new Date() },
    });
}

export async function grantGoldenTidePointsTx(
  tx: any,
  playerId: string,
  points: number,
  note: string,
  now: Date = new Date(),
): Promise<number> {
  const delta = Math.max(0, Math.floor(Number(points) || 0));
  if (delta <= 0) return 0;
  const state = await loadPlayerGoldenTidePoints(playerId, tx, now);
  state.balance += delta;
  state.totalEarned += delta;
  state.logs = [
    {
      id: randomUUID(),
      kind: 'earn' as const,
      delta,
      balanceAfter: state.balance,
      note,
      at: now.toISOString(),
    },
    ...state.logs,
  ].slice(0, 30);
  await savePlayerGoldenTidePointsTx(tx, playerId, state);
  return delta;
}

export async function getPlayerGoldenTideShopOverview(playerId: string, now: Date = new Date()) {
  const [config, points] = await Promise.all([
    loadGoldenTideShopConfig(),
    loadPlayerGoldenTidePoints(playerId, db, now),
  ]);
  const items = config.items
    .filter((it) => it.enabled)
    .map((it) => {
      const purchasedToday = Number(points.dailyPurchases[it.id] ?? 0);
      const purchasedTotal = Number(points.totalPurchases[it.id] ?? 0);
      return {
        ...it,
        purchasedToday,
        purchasedTotal,
        remainingToday: it.dailyLimit === null ? null : Math.max(0, it.dailyLimit - purchasedToday),
        remainingTotal: it.totalLimit === null ? null : Math.max(0, it.totalLimit - purchasedTotal),
      };
    });
  return {
    points: {
      balance: points.balance,
      totalEarned: points.totalEarned,
      totalSpent: points.totalSpent,
      logs: points.logs,
    },
    rankPoints: config.rankPoints,
    items,
    serverTime: now.toISOString(),
  };
}

export async function redeemGoldenTideShopItem(
  playerId: string,
  itemId: string,
  rawQuantity = 1,
) {
  const quantity = Math.floor(Number(rawQuantity));
  if (!Number.isSafeInteger(quantity) || quantity < 1 || quantity > 100) {
    throw new AppError('INVALID_QUANTITY', '单次兑换数量需在 1–100 之间。');
  }
  const now = new Date();
  return withPlayerLock(playerId, async (tx: any) => {
    const config = await loadGoldenTideShopConfig(tx);
    const item = config.items.find((it) => it.id === itemId);
    if (!item || !item.enabled) {
      throw new AppError('SHOP_ITEM_NOT_FOUND', '该兑换物品不存在或已下架。', 404);
    }
    const points = await loadPlayerGoldenTidePoints(playerId, tx, now);
    const purchasedToday = Number(points.dailyPurchases[item.id] ?? 0);
    const purchasedTotal = Number(points.totalPurchases[item.id] ?? 0);
    if (item.dailyLimit !== null && purchasedToday + quantity > item.dailyLimit) {
      throw new AppError('DAILY_LIMIT_REACHED', `该物品每日限购 ${item.dailyLimit} 次。`);
    }
    if (item.totalLimit !== null && purchasedTotal + quantity > item.totalLimit) {
      throw new AppError('TOTAL_LIMIT_REACHED', `该物品总限购 ${item.totalLimit} 次。`);
    }
    const totalCost = item.costPoints * quantity;
    if (points.balance < totalCost) {
      throw new AppError('INSUFFICIENT_POINTS', `千金积分不足（需要 ${totalCost} 积分，当前 ${points.balance} 积分）。`);
    }

    const totalRewardQty = item.quantity * quantity;
    if (item.rewardType === 'item' && item.rewardId) {
      const itemKey = `player-items:${playerId}`;
      const row = (await tx.select().from(schema.globalSettings).where(eq(schema.globalSettings.key, itemKey)))[0];
      const prev = row?.value && typeof row.value === 'object' ? { ...(row.value as Record<string, number>) } : {};
      prev[item.rewardId] = Number(prev[item.rewardId] ?? 0) + totalRewardQty;
      await tx.insert(schema.globalSettings).values({ key: itemKey, value: prev })
        .onConflictDoUpdate({ target: schema.globalSettings.key, set: { value: prev, updatedAt: now } });
    } else if (item.rewardType === 'chest' && item.rewardId) {
      await tx.insert(schema.playerChests)
        .values({ playerId, chestId: item.rewardId, quantity: totalRewardQty })
        .onConflictDoUpdate({
          target: [schema.playerChests.playerId, schema.playerChests.chestId],
          set: { quantity: sql`${schema.playerChests.quantity} + ${totalRewardQty}` },
        });
    } else if (item.rewardType === 'gold') {
      await tx.update(schema.players)
        .set({ gold: sql`${schema.players.gold} + ${totalRewardQty}` })
        .where(eq(schema.players.id, playerId));
    } else if (item.rewardType === 'relics') {
      await tx.update(schema.players)
        .set({ relics: sql`${schema.players.relics} + ${totalRewardQty}` })
        .where(eq(schema.players.id, playerId));
    } else if (item.rewardType === 'fragments') {
      await tx.update(schema.players)
        .set({ fragments: sql`${schema.players.fragments} + ${totalRewardQty}` })
        .where(eq(schema.players.id, playerId));
    } else if (item.rewardType === 'lighthouse_draws') {
      await addPlayerLighthouseFreeDrawsTx(tx, playerId, totalRewardQty);
    }

    points.balance -= totalCost;
    points.totalSpent += totalCost;
    points.dailyPurchases[item.id] = purchasedToday + quantity;
    points.totalPurchases[item.id] = purchasedTotal + quantity;
    points.logs = [
      {
        id: randomUUID(),
        kind: 'redeem' as const,
        delta: -totalCost,
        balanceAfter: points.balance,
        note: `兑换 ${item.name}${quantity > 1 ? ` ×${quantity}` : ''}`,
        at: now.toISOString(),
      },
      ...points.logs,
    ].slice(0, 30);
    await savePlayerGoldenTidePointsTx(tx, playerId, points);

    return {
      success: true,
      redeemedName: item.name,
      quantity,
      costPoints: totalCost,
      points: {
        balance: points.balance,
        totalEarned: points.totalEarned,
        totalSpent: points.totalSpent,
        logs: points.logs,
      },
      serverTime: now.toISOString(),
    };
  });
}
