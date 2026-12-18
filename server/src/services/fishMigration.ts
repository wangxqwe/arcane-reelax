import { asc, eq } from 'drizzle-orm';
import { db } from '../db/client.js';
import * as schema from '../db/schema.js';

export type MigrationPhenomenonId =
  | 'bountiful_school'
  | 'giant_parade'
  | 'ancient_current'
  | 'spirit_tide';

export interface MigrationPhenomenonDef {
  id: MigrationPhenomenonId;
  name: string;
  badge: string;
  shortEffect: string;
  description: string;
  extraFishChance: number;
  weightMult: number;
  trophyRateMult: number;
  chestWeightMult: number;
  relicWeightMult: number;
  carbonChance: number;
  xpMult: number;
}

export const MIGRATION_WINDOW_MS = 2 * 3600_000; // 2 hours
const CHINA_OFFSET_MS = 8 * 3600_000;

export const MIGRATION_PHENOMENA: readonly MigrationPhenomenonDef[] = [
  {
    id: 'bountiful_school',
    name: '丰收鱼群',
    badge: '鱼群洄游',
    shortEffect: '20% 概率额外多获 1 条鱼',
    description: '大批洄游鱼群涌入该海域，每次钓起鱼类时有 20% 概率额外多收获 1 条。',
    extraFishChance: 0.2,
    weightMult: 1,
    trophyRateMult: 1,
    chestWeightMult: 1,
    relicWeightMult: 1,
    carbonChance: 0,
    xpMult: 1,
  },
  {
    id: 'giant_parade',
    name: '巨兽巡游',
    badge: '巨物异象',
    shortEffect: '体重 +10% · 巨物概率 +50%',
    description: '深水巨物随洋流迁徙至此，鱼体重提升 10%，巨物与传奇巨物触发概率提升 50%。',
    extraFishChance: 0,
    weightMult: 1.1,
    trophyRateMult: 1.5,
    chestWeightMult: 1,
    relicWeightMult: 1,
    carbonChance: 0,
    xpMult: 1,
  },
  {
    id: 'ancient_current',
    name: '古物暗流',
    badge: '沉宝暗流',
    shortEffect: '宝箱/遗物权重 +20% · 5% 附赠炉岩碳',
    description: '海底暗流卷起远古沉物，宝箱与遗物权重提升 20%，且每杆有 5% 概率额外捞起 1 份炉岩碳。',
    extraFishChance: 0,
    weightMult: 1,
    trophyRateMult: 1,
    chestWeightMult: 1.2,
    relicWeightMult: 1.2,
    carbonChance: 0.05,
    xpMult: 1,
  },
  {
    id: 'spirit_tide',
    name: '灵汐涌动',
    badge: '灵气潮汐',
    shortEffect: '钓鱼经验 +12%',
    description: '纯净灵汐在此海域汇聚，每杆钓鱼经验额外提升 12%（独立乘区，完全免费）。',
    extraFishChance: 0,
    weightMult: 1,
    trophyRateMult: 1,
    chestWeightMult: 1,
    relicWeightMult: 1,
    carbonChance: 0,
    xpMult: 1.12,
  },
] as const;

const PHENOMENON_MAP = new Map<MigrationPhenomenonId, MigrationPhenomenonDef>(
  MIGRATION_PHENOMENA.map((p) => [p.id, p]),
);

const EARLY_MID_BIOMES = ['b_001', 'b_002', 'b_003', 'b_004', 'b_005', 'b_006', 'b_007', 'b_008'] as const;
const MID_HIGH_BIOMES = ['b_006', 'b_007', 'b_008', 'b_009', 'b_010', 'b_011', 'b_012', 'b_013', 'b_014', 'b_015'] as const;
const ALL_BIOMES = [
  'b_001', 'b_002', 'b_003', 'b_004', 'b_005', 'b_006', 'b_007', 'b_008', 'b_009',
  'b_010', 'b_011', 'b_012', 'b_013', 'b_014', 'b_015', 'b_016', 'b_017',
] as const;

function mulberry32(seed: number) {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function migrationSlotForTime(nowMs: number = Date.now()) {
  const slotIndex = Math.floor((nowMs + CHINA_OFFSET_MS) / MIGRATION_WINDOW_MS);
  const startsAtMs = slotIndex * MIGRATION_WINDOW_MS - CHINA_OFFSET_MS;
  const endsAtMs = startsAtMs + MIGRATION_WINDOW_MS;
  return { slotIndex, startsAtMs, endsAtMs };
}

export interface MigrationSlotEntry {
  biomeId: string;
  phenomenonId: MigrationPhenomenonId;
  phenomenon: MigrationPhenomenonDef;
}

const slotCache = new Map<number, MigrationSlotEntry[]>();

function computeRawSlotBiomes(slotIndex: number, avoidSet?: Set<string>): string[] {
  const rng = mulberry32((slotIndex * 2654435761 + 0x9e3779b9) >>> 0);
  const pickFrom = (pool: readonly string[], used: Set<string>): string => {
    const preferred = pool.filter((id) => !used.has(id) && (!avoidSet || !avoidSet.has(id)));
    const fallback = pool.filter((id) => !used.has(id));
    const list = preferred.length > 0 ? preferred : fallback;
    const picked = list[Math.floor(rng() * list.length)] ?? list[0]!;
    used.add(picked);
    return picked;
  };

  const used = new Set<string>();
  const b1 = pickFrom(EARLY_MID_BIOMES, used);
  const b2 = pickFrom(MID_HIGH_BIOMES, used);
  const b3 = pickFrom(ALL_BIOMES, used);
  return [b1, b2, b3];
}

export function getMigrationsForSlot(slotIndex: number): MigrationSlotEntry[] {
  const cached = slotCache.get(slotIndex);
  if (cached) return cached;

  // Avoid immediately repeating the previous slot's biomes when selecting
  const prevBiomes = new Set(computeRawSlotBiomes(slotIndex - 1));
  const biomes = computeRawSlotBiomes(slotIndex, prevBiomes);

  const rng = mulberry32((slotIndex * 1597334677 + 0x517cc1b7) >>> 0);
  const phenPool = [...MIGRATION_PHENOMENA];
  for (let i = phenPool.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rng() * (i + 1));
    const tmp = phenPool[i]!;
    phenPool[i] = phenPool[j]!;
    phenPool[j] = tmp;
  }

  const entries: MigrationSlotEntry[] = biomes.map((biomeId, idx) => {
    const phen = phenPool[idx % phenPool.length]!;
    return {
      biomeId,
      phenomenonId: phen.id,
      phenomenon: phen,
    };
  });

  if (slotCache.size > 32) {
    const firstKey = slotCache.keys().next().value;
    if (firstKey !== undefined) slotCache.delete(firstKey);
  }
  slotCache.set(slotIndex, entries);
  return entries;
}

export function getActiveMigrationForBiome(
  biomeId: string,
  nowMs: number = Date.now(),
): MigrationSlotEntry | null {
  const { slotIndex } = migrationSlotForTime(nowMs);
  const list = getMigrationsForSlot(slotIndex);
  return list.find((e) => e.biomeId === biomeId) ?? null;
}

export function getMigrationPhenomenonDef(id: MigrationPhenomenonId): MigrationPhenomenonDef {
  return PHENOMENON_MAP.get(id)!;
}

export async function getFishMigrationOverview(playerId: string, nowMs: number = Date.now()) {
  const { slotIndex, startsAtMs, endsAtMs } = migrationSlotForTime(nowMs);
  const currentEntries = getMigrationsForSlot(slotIndex);
  const nextEntries = getMigrationsForSlot(slotIndex + 1);

  const [playerRows, allBiomes, unlockedRows] = await Promise.all([
    db.select({ currentBiomeId: schema.players.currentBiomeId }).from(schema.players).where(eq(schema.players.id, playerId)),
    db.select().from(schema.biomes).orderBy(asc(schema.biomes.orderIndex)),
    db.select({ biomeId: schema.playerBiomes.biomeId, isUnlocked: schema.playerBiomes.isUnlocked })
      .from(schema.playerBiomes)
      .where(eq(schema.playerBiomes.playerId, playerId)),
  ]);

  const playerCurrentBiomeId = playerRows[0]?.currentBiomeId ?? 'b_001';
  const biomeMap = new Map(allBiomes.map((b) => [b.id, b]));
  const unlockedSet = new Set<string>(['b_001']);
  for (const row of unlockedRows) {
    if (row.isUnlocked) unlockedSet.add(row.biomeId);
  }

  const formatEntry = (entry: MigrationSlotEntry) => {
    const b = biomeMap.get(entry.biomeId);
    return {
      biomeId: entry.biomeId,
      biomeName: b?.name ?? entry.biomeId,
      requiredLevel: Number(b?.requiredLevel ?? 0),
      requiredReincarnationRound: Number(b?.requiredReincarnationRound ?? 0),
      isUnlocked: unlockedSet.has(entry.biomeId),
      isCurrentBiome: entry.biomeId === playerCurrentBiomeId,
      phenomenonId: entry.phenomenonId,
      name: entry.phenomenon.name,
      badge: entry.phenomenon.badge,
      shortEffect: entry.phenomenon.shortEffect,
      description: entry.phenomenon.description,
    };
  };

  const active = currentEntries.map(formatEntry);
  const upcoming = nextEntries.map(formatEntry);
  const activeOnCurrentBiome = active.find((a) => a.biomeId === playerCurrentBiomeId) ?? null;

  return {
    currentSlot: slotIndex,
    startsAt: new Date(startsAtMs).toISOString(),
    endsAt: new Date(endsAtMs).toISOString(),
    remainingMs: Math.max(0, endsAtMs - nowMs),
    playerCurrentBiomeId,
    activeOnCurrentBiome,
    active,
    upcoming: {
      startsAt: new Date(endsAtMs).toISOString(),
      endsAt: new Date(endsAtMs + MIGRATION_WINDOW_MS).toISOString(),
      entries: upcoming,
    },
    serverTime: new Date(nowMs).toISOString(),
  };
}
