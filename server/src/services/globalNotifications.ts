import { and, asc, desc, eq, inArray, sql } from 'drizzle-orm';
import { db } from '../db/client.js';
import * as schema from '../db/schema.js';
import {
  ARCANE_GUIDANCE_ITEM_ID,
  ARCANE_GUIDANCE_ITEM_META,
  ARCANE_GUIDANCE_NOTIFICATION_KIND,
} from './arcaneGuidance.js';
import { loadEquippedAvatarFrameMap } from './avatarFrames.js';
import { CHRISTMAS_TREE_STAGES } from './christmasEvent.js';
import { KINGS as CHRISTMAS_FISH_KINGS } from './christmasFestival.js';
import { resolveAvatarInfo } from './customAvatar.js';
import { loadReincarnationRoundMap } from './reincarnationDisplay.js';
import { SEA_SPIRIT_SPECIES_MAP } from './seaSpirits.js';
import { loadEquippedTitleMap } from './titles.js';
import { isValidVariantType, VARIANT_TYPE_MAP } from './variantFish.js';
import { VOID_RIFT_FISH_MAP } from './voidRift.js';

export type GlobalNotificationKind =
  | 'rare_catch'
  | 'arcane_surge_gift_box'
  | 'arcane_surge_guidance'
  | 'phantom_variant_catch'
  | 'phantom_shiny_spirit'
  | 'void_rift_true_god'
  | 'golden_tide_fish'
  | 'golden_tide_item'
  | 'red_packet_fish'
  | 'red_packet_item'
  | 'trophy_legendary'
  | 'trophy_world_record'
  | 'christmas_jackpot'
  | 'christmas_wish_jackpot'
  | 'christmas_tree_stage'
  | 'christmas_fish_king';

export type GlobalNotificationHistoryCategory =
  | 'all'
  | 'arcane'
  | 'exotic'
  | 'variant_spirit'
  | 'trophy_rift'
  | 'rare_items'
  | 'events'
  | 'gift_box'
  | 'arcane_guidance';

export const ALL_SUPPORTED_NOTIFICATION_KINDS: readonly GlobalNotificationKind[] = [
  'rare_catch',
  'arcane_surge_gift_box',
  'arcane_surge_guidance',
  'phantom_variant_catch',
  'phantom_shiny_spirit',
  'void_rift_true_god',
  'golden_tide_fish',
  'golden_tide_item',
  'red_packet_fish',
  'red_packet_item',
  'trophy_legendary',
  'trophy_world_record',
  'christmas_jackpot',
  'christmas_wish_jackpot',
  'christmas_tree_stage',
  'christmas_fish_king',
];

const FISH_RARITY_BROADCAST_SET = new Set(['exotic', 'arcane']);

interface BroadcastItemMeta {
  id: string;
  name: string;
  imagePath: string;
  accentColors: string[];
}

const BROADCAST_ITEM_META: Record<string, BroadcastItemMeta> = {
  relic_fragment_gift_box: {
    id: 'relic_fragment_gift_box',
    name: '遗物碎片礼盒',
    imagePath: '/items/relic-fragment-gift-box.webp',
    accentColors: ['var(--brass)'],
  },
  [ARCANE_GUIDANCE_ITEM_ID]: {
    id: ARCANE_GUIDANCE_ITEM_ID,
    name: ARCANE_GUIDANCE_ITEM_META.name,
    imagePath: ARCANE_GUIDANCE_ITEM_META.imagePath,
    accentColors: ['#eab308', '#f59e0b'],
  },
  exotic_gear_crystal: {
    id: 'exotic_gear_crystal',
    name: '奇异结晶',
    imagePath: '/items/exotic-gear-crystal.webp',
    accentColors: ['#06b6d4', '#38bdf8'],
  },
  arcane_gear_chest: {
    id: 'arcane_gear_chest',
    name: '奥术宝箱',
    imagePath: '/items/relic-fragment-gift-box.webp',
    accentColors: ['#a855f7', '#eab308'],
  },
};

const CHRISTMAS_KING_MAP = new Map(CHRISTMAS_FISH_KINGS.map((k) => [k.id, k]));

export interface NotificationCatalogFish {
  id: string;
  name: string;
  biomeId: string;
  rarity: string;
  imagePath: string;
}

export interface NotificationPlayerMeta {
  id: string;
  publicId: number;
  nickname: string;
  level: number;
  avatarId: string | null;
  nameStyleMode: string | null;
  nameStyleColors: string[] | null;
  nameStyleAngle: number | null;
}

export interface FormattedGlobalNotification {
  id: string;
  kind: string;
  rawKind: string;
  category: Exclude<GlobalNotificationHistoryCategory, 'all' | 'gift_box' | 'arcane_guidance'>;
  startsAt: string;
  endsAt: string;
  caughtAt: string;
  identity: {
    publicId: number;
    nickname: string;
    guildTag: null;
    level: number;
    reincarnationRound: number;
    avatar: ReturnType<typeof resolveAvatarInfo>;
    equippedTitle: any;
    nameStyle: { mode: string; colors: string[]; angle?: number };
  } | null;
  sourceLabel: string;
  actionLabel: string;
  badgeLabel: string | null;
  displayName: string;
  displayImagePath: string | null;
  detailText: string | null;
  accentColors: string[];
  fish: {
    id: string;
    name: string;
    biomeId: string;
    biomeName: string;
    rarity: string;
    imagePath?: string;
  } | null;
  item?: {
    id: string;
    name: string;
    imagePath: string;
  };
  quantity: number;
}

function formatWeightKg(grams: number): string {
  const g = Math.max(0, Number(grams || 0));
  if (g <= 0) return '';
  return `${(g / 1000).toFixed(2)} kg`;
}

function resolveBroadcastItem(itemKey: string | null | undefined, fallbackId: string): BroadcastItemMeta {
  if (itemKey && BROADCAST_ITEM_META[itemKey]) return BROADCAST_ITEM_META[itemKey]!;
  return BROADCAST_ITEM_META[fallbackId] ?? BROADCAST_ITEM_META.relic_fragment_gift_box!;
}

export function isBroadcastableNotificationRow(
  row: { kind: string; fishId: string | null },
  fishMap: Map<string, NotificationCatalogFish>,
): boolean {
  switch (row.kind) {
    case 'rare_catch':
    case 'golden_tide_fish':
    case 'red_packet_fish':
      return Boolean(row.fishId && FISH_RARITY_BROADCAST_SET.has(fishMap.get(row.fishId)?.rarity ?? ''));
    case 'arcane_surge_gift_box':
    case ARCANE_GUIDANCE_NOTIFICATION_KIND:
    case 'golden_tide_item':
    case 'red_packet_item':
    case 'phantom_variant_catch':
    case 'phantom_shiny_spirit':
    case 'christmas_jackpot':
    case 'christmas_wish_jackpot':
    case 'christmas_tree_stage':
    case 'christmas_fish_king':
      return true;
    case 'void_rift_true_god':
      return Boolean(row.fishId && VOID_RIFT_FISH_MAP.has(row.fishId));
    case 'trophy_legendary':
    case 'trophy_world_record':
      return Boolean(row.fishId && fishMap.has(row.fishId));
    default:
      return false;
  }
}

export function formatGlobalNotificationRow(
  row: {
    id: string;
    kind: string;
    playerId: string;
    fishId: string | null;
    quantity: number;
    startsAt: Date;
    endsAt: Date;
  },
  ctx: {
    fishMap: Map<string, NotificationCatalogFish>;
    biomeMap: Map<string, string>;
    player: NotificationPlayerMeta | null;
    reincarnationRound: number;
    avatarFrameId: any;
    equippedTitle: any;
  },
): FormattedGlobalNotification | null {
  const { fishMap, biomeMap, player, reincarnationRound, avatarFrameId, equippedTitle } = ctx;
  const startsAt = row.startsAt instanceof Date ? row.startsAt.toISOString() : String(row.startsAt);
  const endsAt = row.endsAt instanceof Date ? row.endsAt.toISOString() : String(row.endsAt);
  const identity = player
    ? {
        publicId: player.publicId,
        nickname: player.nickname,
        guildTag: null,
        level: player.level,
        reincarnationRound,
        avatar: resolveAvatarInfo(player.avatarId, null, avatarFrameId),
        equippedTitle,
        nameStyle: {
          mode: player.nameStyleMode ?? 'default',
          colors: player.nameStyleColors ?? [],
          angle: player.nameStyleAngle ?? undefined,
        },
      }
    : null;

  const qty = Math.max(1, Number(row.quantity ?? 1));
  const rawKind = row.kind;
  const base = {
    id: row.id,
    rawKind,
    startsAt,
    endsAt,
    caughtAt: startsAt,
    identity,
  };

  if (rawKind === 'rare_catch' || rawKind === 'golden_tide_fish' || rawKind === 'red_packet_fish') {
    const f = row.fishId ? fishMap.get(row.fishId) ?? null : null;
    if (!f || !FISH_RARITY_BROADCAST_SET.has(f.rarity)) return null;
    const biomeName = biomeMap.get(f.biomeId) ?? f.biomeId;
    const isGoldenTide = rawKind === 'golden_tide_fish';
    const isRedPacket = rawKind === 'red_packet_fish';
    return {
      ...base,
      kind: rawKind,
      category: f.rarity === 'arcane' ? 'arcane' : 'exotic',
      sourceLabel: isGoldenTide ? '千金引潮' : isRedPacket ? '活动红包' : biomeName,
      actionLabel: isGoldenTide ? '引潮斩获了' : isRedPacket ? '开出了' : '捕获了',
      badgeLabel: isGoldenTide ? '千金引潮' : isRedPacket ? '活动红包' : null,
      displayName: f.name,
      displayImagePath: f.imagePath || null,
      detailText: isGoldenTide || isRedPacket ? biomeName : null,
      accentColors: f.rarity === 'arcane' ? ['#eab308', '#f59e0b'] : ['#06b6d4', '#38bdf8'],
      fish: {
        id: f.id,
        name: f.name,
        biomeId: f.biomeId,
        biomeName,
        rarity: f.rarity,
        imagePath: f.imagePath,
      },
      quantity: qty,
    };
  }

  if (rawKind === 'arcane_surge_gift_box' || rawKind === ARCANE_GUIDANCE_NOTIFICATION_KIND) {
    const isGuidance = rawKind === ARCANE_GUIDANCE_NOTIFICATION_KIND;
    const itemMeta = resolveBroadcastItem(
      isGuidance ? ARCANE_GUIDANCE_ITEM_ID : 'relic_fragment_gift_box',
      'relic_fragment_gift_box',
    );
    return {
      ...base,
      kind: rawKind,
      category: 'rare_items',
      sourceLabel: '奥秘涌流',
      actionLabel: '获得了',
      badgeLabel: isGuidance ? '奥秘指引' : '碎片礼盒',
      displayName: itemMeta.name,
      displayImagePath: itemMeta.imagePath,
      detailText: null,
      accentColors: itemMeta.accentColors,
      fish: null,
      item: { id: itemMeta.id, name: itemMeta.name, imagePath: itemMeta.imagePath },
      quantity: qty,
    };
  }

  if (rawKind === 'golden_tide_item' || rawKind === 'red_packet_item') {
    const isGoldenTide = rawKind === 'golden_tide_item';
    const itemMeta = resolveBroadcastItem(row.fishId, 'relic_fragment_gift_box');
    return {
      ...base,
      kind: rawKind,
      category: 'rare_items',
      sourceLabel: isGoldenTide ? '千金引潮' : '活动红包',
      actionLabel: isGoldenTide ? '引潮获得了' : '开出了',
      badgeLabel: isGoldenTide ? '千金引潮' : '活动红包',
      displayName: itemMeta.name,
      displayImagePath: itemMeta.imagePath,
      detailText: null,
      accentColors: itemMeta.accentColors,
      fish: null,
      item: { id: itemMeta.id, name: itemMeta.name, imagePath: itemMeta.imagePath },
      quantity: qty,
    };
  }

  if (rawKind === 'phantom_variant_catch') {
    const [rawFid, rawVt] = String(row.fishId ?? '').split('|');
    const f = rawFid ? fishMap.get(rawFid) ?? null : null;
    if (!f) return null;
    const vDef = rawVt && isValidVariantType(rawVt) ? VARIANT_TYPE_MAP.get(rawVt) ?? null : null;
    const vLabel = vDef?.shortName ?? '幻潮';
    const biomeName = biomeMap.get(f.biomeId) ?? f.biomeId;
    const displayName = `【${vLabel}异色】${f.name}`;
    return {
      ...base,
      kind: rawKind,
      category: 'variant_spirit',
      sourceLabel: biomeName,
      actionLabel: '捕获了',
      badgeLabel: `${vLabel}异色`,
      displayName,
      displayImagePath: f.imagePath || null,
      detailText: null,
      accentColors: [vDef?.accentColor ?? '#38bdf8', '#a855f7'],
      fish: {
        id: f.id,
        name: displayName,
        biomeId: f.biomeId,
        biomeName,
        rarity: f.rarity,
        imagePath: f.imagePath,
      },
      quantity: qty,
    };
  }

  if (rawKind === 'phantom_shiny_spirit') {
    const sp = row.fishId ? SEA_SPIRIT_SPECIES_MAP.get(row.fishId) ?? null : null;
    const spName = sp?.name ?? '未知海灵';
    const displayName = `✦ 闪光·${spName}`;
    return {
      ...base,
      kind: rawKind,
      category: 'variant_spirit',
      sourceLabel: '幻潮灵蛋孵化',
      actionLabel: '孵化出了',
      badgeLabel: '闪光海灵',
      displayName,
      displayImagePath: sp?.imagePath ?? null,
      detailText: sp?.tier === 'legendary' ? '传说海灵' : '精良海灵',
      accentColors: ['#fbbf24', '#38bdf8'],
      fish: null,
      item: sp ? { id: sp.id, name: displayName, imagePath: sp.imagePath } : undefined,
      quantity: qty,
    };
  }

  if (rawKind === 'void_rift_true_god') {
    const riftFish = row.fishId ? VOID_RIFT_FISH_MAP.get(row.fishId) ?? null : null;
    if (!riftFish) return null;
    const displayName = `【虚空真神】${riftFish.name}`;
    return {
      ...base,
      kind: rawKind,
      category: 'trophy_rift',
      sourceLabel: '虚空潮汐裂隙 · Ⅲ 阶',
      actionLabel: '捕获了',
      badgeLabel: '虚空真神',
      displayName,
      displayImagePath: riftFish.imagePath || null,
      detailText: null,
      accentColors: ['#a855f7', '#eab308'],
      fish: {
        id: riftFish.id,
        name: displayName,
        biomeId: 'void_rift',
        biomeName: '虚空潮汐裂隙 · Ⅲ 阶',
        rarity: 'arcane',
        imagePath: riftFish.imagePath,
      },
      quantity: qty,
    };
  }

  if (rawKind === 'trophy_legendary' || rawKind === 'trophy_world_record') {
    const f = row.fishId ? fishMap.get(row.fishId) ?? null : null;
    if (!f) return null;
    const isWorldRecord = rawKind === 'trophy_world_record';
    const biomeName = biomeMap.get(f.biomeId) ?? f.biomeId;
    const weightText = row.quantity > 10 ? formatWeightKg(row.quantity) : '';
    const displayName = isWorldRecord ? `【世界纪录】${f.name}` : `【传奇巨物】${f.name}`;
    return {
      ...base,
      kind: rawKind,
      category: 'trophy_rift',
      sourceLabel: biomeName,
      actionLabel: isWorldRecord ? '刷新了纪录' : '钓起了',
      badgeLabel: isWorldRecord ? '世界纪录' : '传奇巨物',
      displayName,
      displayImagePath: f.imagePath || null,
      detailText: weightText || null,
      accentColors: isWorldRecord ? ['#f59e0b', '#ec4899'] : ['#f59e0b', '#fbbf24'],
      fish: {
        id: f.id,
        name: displayName,
        biomeId: f.biomeId,
        biomeName,
        rarity: f.rarity,
        imagePath: f.imagePath,
      },
      quantity: 1,
    };
  }

  if (rawKind === 'christmas_jackpot' || rawKind === 'christmas_wish_jackpot') {
    const isWish = rawKind === 'christmas_wish_jackpot';
    const itemMeta = resolveBroadcastItem(row.fishId, 'exotic_gear_crystal');
    return {
      ...base,
      kind: rawKind,
      category: 'events',
      sourceLabel: isWish ? '圣诞极光许愿' : '圣诞礼袜',
      actionLabel: isWish ? '许愿获得了' : '拆出了',
      badgeLabel: isWish ? '极光许愿' : '圣诞大奖',
      displayName: itemMeta.name,
      displayImagePath: itemMeta.imagePath,
      detailText: null,
      accentColors: ['#ef4444', '#f59e0b'],
      fish: null,
      item: { id: itemMeta.id, name: itemMeta.name, imagePath: itemMeta.imagePath },
      quantity: qty,
    };
  }

  if (rawKind === 'christmas_tree_stage') {
    const stageNum = Number(row.quantity ?? 0);
    const stageDef = CHRISTMAS_TREE_STAGES.find((s) => s.stage === stageNum) ?? null;
    const displayName = stageDef ? `星辉圣诞树 · ${stageDef.name}` : '星辉圣诞树阶段祝福';
    return {
      ...base,
      kind: rawKind,
      category: 'events',
      sourceLabel: '圣诞冬潮祭',
      actionLabel: '点亮了',
      badgeLabel: '全服祝福',
      displayName,
      displayImagePath: null,
      detailText: stageDef ? stageDef.blessingName : null,
      accentColors: ['#10b981', '#f59e0b'],
      fish: null,
      item: { id: 'christmas_tree', name: displayName, imagePath: '/items/relic-fragment-gift-box.webp' },
      quantity: 1,
    };
  }

  if (rawKind === 'christmas_fish_king') {
    const kingDef = row.fishId ? CHRISTMAS_KING_MAP.get(row.fishId) ?? null : null;
    const displayName = `【圣诞鱼王】${kingDef?.name ?? (row.fishId || '限定鱼王')}`;
    const weightText = row.quantity > 10 ? formatWeightKg(row.quantity) : '';
    return {
      ...base,
      kind: rawKind,
      category: 'events',
      sourceLabel: '圣诞冬潮祭',
      actionLabel: '捕获了',
      badgeLabel: '圣诞鱼王',
      displayName,
      displayImagePath: null,
      detailText: weightText || null,
      accentColors: ['#ef4444', '#eab308'],
      fish: null,
      item: { id: kingDef?.id ?? 'christmas_fish_king', name: displayName, imagePath: '/items/exotic-gear-crystal.webp' },
      quantity: 1,
    };
  }

  return null;
}

let catalogCache: {
  expiresAt: number;
  fishMap: Map<string, NotificationCatalogFish>;
  biomeMap: Map<string, string>;
} | null = null;

async function loadNotificationCatalog(conn: any = db) {
  if (catalogCache && Date.now() < catalogCache.expiresAt) return catalogCache;
  const [fishRows, biomeRows] = await Promise.all([
    conn
      .select({
        id: schema.fish.id,
        name: schema.fish.name,
        biomeId: schema.fish.biomeId,
        rarity: schema.fish.rarity,
        imagePath: schema.fish.imagePath,
      })
      .from(schema.fish),
    conn
      .select({ id: schema.biomes.id, name: schema.biomes.name })
      .from(schema.biomes),
  ]);
  const fishMap = new Map<string, NotificationCatalogFish>(
    (fishRows as any[]).map((f) => [
      String(f.id),
      {
        id: String(f.id),
        name: String(f.name),
        biomeId: String(f.biomeId),
        rarity: String(f.rarity),
        imagePath: String(f.imagePath ?? ''),
      },
    ]),
  );
  const biomeMap = new Map<string, string>((biomeRows as any[]).map((b) => [String(b.id), String(b.name)]));
  catalogCache = { expiresAt: Date.now() + 60_000, fishMap, biomeMap };
  return catalogCache;
}

async function hydrateNotificationRows(
  rows: Array<typeof schema.globalNotifications.$inferSelect>,
  conn: any = db,
): Promise<FormattedGlobalNotification[]> {
  if (!rows.length) return [];
  const { fishMap, biomeMap } = await loadNotificationCatalog(conn);
  const playerIds = [...new Set(rows.map((r) => r.playerId))];
  const [playerRows, reincMap, frameMap, titleMap] = await Promise.all([
    conn
      .select({
        id: schema.players.id,
        publicId: schema.players.publicId,
        nickname: schema.players.nickname,
        level: schema.players.level,
        avatarId: schema.players.avatarId,
        nameStyleMode: schema.players.nameStyleMode,
        nameStyleColors: schema.players.nameStyleColors,
        nameStyleAngle: schema.players.nameStyleAngle,
      })
      .from(schema.players)
      .where(inArray(schema.players.id, playerIds)),
    loadReincarnationRoundMap(playerIds, conn),
    loadEquippedAvatarFrameMap(playerIds, conn),
    loadEquippedTitleMap(playerIds),
  ]);

  const playerMap = new Map<string, NotificationPlayerMeta>(
    (playerRows as any[]).map((p) => [String(p.id), p]),
  );

  const out: FormattedGlobalNotification[] = [];
  for (const r of rows) {
    const formatted = formatGlobalNotificationRow(r, {
      fishMap,
      biomeMap,
      player: playerMap.get(r.playerId) ?? null,
      reincarnationRound: reincMap.get(r.playerId) ?? 0,
      avatarFrameId: frameMap.get(r.playerId) ?? null,
      equippedTitle: titleMap.get(r.playerId) ?? null,
    });
    if (formatted) out.push(formatted);
  }
  return out;
}

export async function getCurrentGlobalNotification(conn: any = db): Promise<FormattedGlobalNotification | null> {
  const rows = await conn
    .select()
    .from(schema.globalNotifications)
    .where(sql`${schema.globalNotifications.endsAt} > now()`)
    .orderBy(desc(schema.globalNotifications.startsAt))
    .limit(12);
  if (!rows.length) return null;
  const { fishMap } = await loadNotificationCatalog(conn);
  const picked = rows.find((r: any) => isBroadcastableNotificationRow(r, fishMap));
  if (!picked) return null;
  const hydrated = await hydrateNotificationRows([picked], conn);
  return hydrated[0] ?? null;
}

export async function getGlobalNotificationHistory(params: {
  category: string;
  limit: number;
  offset: number;
}): Promise<{ items: FormattedGlobalNotification[]; hasMore: boolean }> {
  const limit = Math.min(50, Math.max(1, Math.floor(params.limit || 20)));
  const offset = Math.max(0, Math.floor(params.offset || 0));
  const category = String(params.category || 'all');

  let fetchedRows: Array<typeof schema.globalNotifications.$inferSelect> = [];

  if (category === 'all') {
    // Filter out non-exotic/arcane rare_catch rows if any legacy ones exist
    fetchedRows = await db
      .select()
      .from(schema.globalNotifications)
      .where(
        and(
          inArray(schema.globalNotifications.kind, [...ALL_SUPPORTED_NOTIFICATION_KINDS]),
          sql`(
            ${schema.globalNotifications.kind} NOT IN ('rare_catch', 'golden_tide_fish', 'red_packet_fish')
            OR EXISTS (
              SELECT 1 FROM fish f
              WHERE f.id = ${schema.globalNotifications.fishId}
                AND f.rarity IN ('exotic', 'arcane')
            )
          )`,
        ),
      )
      .orderBy(desc(schema.globalNotifications.startsAt), asc(schema.globalNotifications.id))
      .limit(limit + 1)
      .offset(offset);
  } else if (category === 'arcane' || category === 'exotic') {
    fetchedRows = (
      await db
        .select({ notification: schema.globalNotifications })
        .from(schema.globalNotifications)
        .innerJoin(schema.fish, eq(schema.fish.id, schema.globalNotifications.fishId))
        .where(
          and(
            inArray(schema.globalNotifications.kind, ['rare_catch', 'golden_tide_fish', 'red_packet_fish']),
            eq(schema.fish.rarity, category),
          ),
        )
        .orderBy(desc(schema.globalNotifications.startsAt), asc(schema.globalNotifications.id))
        .limit(limit + 1)
        .offset(offset)
    ).map((r) => r.notification);
  } else if (category === 'variant_spirit') {
    fetchedRows = await db
      .select()
      .from(schema.globalNotifications)
      .where(inArray(schema.globalNotifications.kind, ['phantom_variant_catch', 'phantom_shiny_spirit']))
      .orderBy(desc(schema.globalNotifications.startsAt), asc(schema.globalNotifications.id))
      .limit(limit + 1)
      .offset(offset);
  } else if (category === 'trophy_rift') {
    fetchedRows = await db
      .select()
      .from(schema.globalNotifications)
      .where(inArray(schema.globalNotifications.kind, ['void_rift_true_god', 'trophy_legendary', 'trophy_world_record']))
      .orderBy(desc(schema.globalNotifications.startsAt), asc(schema.globalNotifications.id))
      .limit(limit + 1)
      .offset(offset);
  } else if (category === 'rare_items') {
    fetchedRows = await db
      .select()
      .from(schema.globalNotifications)
      .where(
        inArray(schema.globalNotifications.kind, [
          'arcane_surge_gift_box',
          ARCANE_GUIDANCE_NOTIFICATION_KIND,
          'golden_tide_item',
          'red_packet_item',
        ]),
      )
      .orderBy(desc(schema.globalNotifications.startsAt), asc(schema.globalNotifications.id))
      .limit(limit + 1)
      .offset(offset);
  } else if (category === 'events') {
    fetchedRows = await db
      .select()
      .from(schema.globalNotifications)
      .where(
        inArray(schema.globalNotifications.kind, [
          'christmas_jackpot',
          'christmas_wish_jackpot',
          'christmas_tree_stage',
          'christmas_fish_king',
        ]),
      )
      .orderBy(desc(schema.globalNotifications.startsAt), asc(schema.globalNotifications.id))
      .limit(limit + 1)
      .offset(offset);
  } else if (category === 'gift_box') {
    // Legacy alias
    fetchedRows = await db
      .select()
      .from(schema.globalNotifications)
      .where(
        sql`(
          ${schema.globalNotifications.kind} = 'arcane_surge_gift_box'
          OR (${schema.globalNotifications.kind} IN ('golden_tide_item', 'red_packet_item') AND ${schema.globalNotifications.fishId} = 'relic_fragment_gift_box')
        )`,
      )
      .orderBy(desc(schema.globalNotifications.startsAt), asc(schema.globalNotifications.id))
      .limit(limit + 1)
      .offset(offset);
  } else if (category === 'arcane_guidance') {
    // Legacy alias
    fetchedRows = await db
      .select()
      .from(schema.globalNotifications)
      .where(
        sql`(
          ${schema.globalNotifications.kind} = ${ARCANE_GUIDANCE_NOTIFICATION_KIND}
          OR (${schema.globalNotifications.kind} IN ('golden_tide_item', 'red_packet_item', 'christmas_jackpot', 'christmas_wish_jackpot') AND ${schema.globalNotifications.fishId} = ${ARCANE_GUIDANCE_ITEM_ID})
        )`,
      )
      .orderBy(desc(schema.globalNotifications.startsAt), asc(schema.globalNotifications.id))
      .limit(limit + 1)
      .offset(offset);
  }

  const hasMore = fetchedRows.length > limit;
  const pageRows = hasMore ? fetchedRows.slice(0, limit) : fetchedRows;
  const items = await hydrateNotificationRows(pageRows, db);
  return { items, hasMore };
}
