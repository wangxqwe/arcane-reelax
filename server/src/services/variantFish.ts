import { and, desc, eq, inArray, sql } from 'drizzle-orm';
import { db } from '../db/client.js';
import * as schema from '../db/schema.js';
import { AppError } from '../util/errors.js';
import { withPlayerLock } from './playerLock.js';
import { unlockPlayerAvatarFrameTx, type AvatarFrameId } from './avatarFrames.js';
import { grantPlayerSpecialTitleTx } from './titles.js';
import { loadReincarnationRoundMap } from './reincarnationDisplay.js';
import { resolveAvatarInfo } from './customAvatar.js';
import { loadEquippedAvatarFrameMap } from './avatarFrames.js';
import { loadEquippedTitleMap } from './titles.js';
import type { TrophyTier } from './trophyFish.js';

export type VariantTypeId = 'starlight' | 'glaze' | 'gilded_tide' | 'abyss_shade';

export const TROPHY_TIER_RANK: Record<TrophyTier, number> = {
  normal: 0,
  plump: 1,
  trophy: 2,
  legendary_trophy: 3,
};

export function normalizeTrophyTier(value: unknown): TrophyTier {
  if (value === 'plump' || value === 'trophy' || value === 'legendary_trophy') return value;
  return 'normal';
}

export function higherTrophyTier(a: TrophyTier, b: TrophyTier): TrophyTier {
  return TROPHY_TIER_RANK[b] > TROPHY_TIER_RANK[a] ? b : a;
}

export interface TrophyResonanceTierDef {
  tier: number;
  requiredTrophySpecies: number;
  label: string;
  variantRateBonusPct: number;
  dispatchVariantBonusPct: number;
  trophyRateBonusPct: number;
}

export const TROPHY_RESONANCE_TIERS: readonly TrophyResonanceTierDef[] = [
  { tier: 1, requiredTrophySpecies: 5, label: '巨影初现', variantRateBonusPct: 5, dispatchVariantBonusPct: 4, trophyRateBonusPct: 5 },
  { tier: 2, requiredTrophySpecies: 15, label: '镇海巨威', variantRateBonusPct: 10, dispatchVariantBonusPct: 8, trophyRateBonusPct: 10 },
  { tier: 3, requiredTrophySpecies: 35, label: '鱼王共鸣', variantRateBonusPct: 15, dispatchVariantBonusPct: 12, trophyRateBonusPct: 15 },
  { tier: 4, requiredTrophySpecies: 80, label: '深渊巨霸', variantRateBonusPct: 20, dispatchVariantBonusPct: 16, trophyRateBonusPct: 20 },
  { tier: 5, requiredTrophySpecies: 150, label: '万海巨尊', variantRateBonusPct: 25, dispatchVariantBonusPct: 20, trophyRateBonusPct: 25 },
] as const;

export interface TrophyResonanceSummary {
  trophySpeciesCount: number;
  currentTier: number;
  currentLabel: string;
  nextRequiredSpecies: number | null;
  variantRateBonusPct: number;
  dispatchVariantBonusPct: number;
  trophyRateBonusPct: number;
  variantRateMult: number;
  dispatchVariantMult: number;
  trophyRateMult: number;
  tiers: Array<TrophyResonanceTierDef & { unlocked: boolean }>;
}

export function computeTrophyResonance(trophySpeciesCount: number): TrophyResonanceSummary {
  const safeCount = Math.max(0, Math.floor(Number(trophySpeciesCount) || 0));
  let active: TrophyResonanceTierDef | null = null;
  let next: TrophyResonanceTierDef | null = null;
  for (const t of TROPHY_RESONANCE_TIERS) {
    if (safeCount >= t.requiredTrophySpecies) active = t;
    else if (!next) next = t;
  }
  const variantRateBonusPct = active?.variantRateBonusPct ?? 0;
  const dispatchVariantBonusPct = active?.dispatchVariantBonusPct ?? 0;
  const trophyRateBonusPct = active?.trophyRateBonusPct ?? 0;
  return {
    trophySpeciesCount: safeCount,
    currentTier: active?.tier ?? 0,
    currentLabel: active?.label ?? '未激活',
    nextRequiredSpecies: next?.requiredTrophySpecies ?? null,
    variantRateBonusPct,
    dispatchVariantBonusPct,
    trophyRateBonusPct,
    variantRateMult: 1 + variantRateBonusPct / 100,
    dispatchVariantMult: 1 + dispatchVariantBonusPct / 100,
    trophyRateMult: 1 + trophyRateBonusPct / 100,
    tiers: TROPHY_RESONANCE_TIERS.map((t) => ({ ...t, unlocked: safeCount >= t.requiredTrophySpecies })),
  };
}

export async function loadPlayerTrophySpeciesCount(playerId: string, conn: any = db): Promise<number> {
  try {
    const res = await conn.execute(sql`
      SELECT COUNT(*)::int AS cnt
      FROM trophy_fish_player_bests
      WHERE player_id = ${playerId}::uuid
        AND tier IN ('trophy', 'legendary_trophy')
    `);
    return Math.max(0, Number((res as any)?.rows?.[0]?.cnt ?? 0));
  } catch {
    return 0;
  }
}

export interface VariantTypeDefinition {
  id: VariantTypeId;
  name: string;
  shortName: string;
  badgeText: string;
  description: string;
  accentColor: string;
  glowColor: string;
  affinityWeathers: readonly string[];
  affinityWeatherLabels: readonly string[];
}

export const VARIANT_TYPES: readonly VariantTypeDefinition[] = [
  {
    id: 'starlight',
    name: '星辉变异',
    shortName: '星辉',
    badgeText: '星辉',
    description: '沐浴清冷星汐而诞生的流光异色，鳞片泛起青蓝星尘微芒。',
    accentColor: '#38bdf8',
    glowColor: 'rgba(56, 189, 248, 0.55)',
    affinityWeathers: ['clear', 'arcane_surge'],
    affinityWeatherLabels: ['晴朗', '奥秘涌流'],
  },
  {
    id: 'glaze',
    name: '琉璃变异',
    shortName: '琉璃',
    badgeText: '琉璃',
    description: '雨雾凝霜映照而成的晶透异色，鱼身折射粉紫琉璃光晕。',
    accentColor: '#e879f9',
    glowColor: 'rgba(232, 121, 249, 0.55)',
    affinityWeathers: ['rain', 'mist'],
    affinityWeatherLabels: ['雨幕', '浓雾'],
  },
  {
    id: 'gilded_tide',
    name: '古潮变异',
    shortName: '古潮',
    badgeText: '古潮',
    description: '承载炽热古潮金辉的鎏金异色，自带温润琥珀与古卷华彩。',
    accentColor: '#f59e0b',
    glowColor: 'rgba(245, 158, 11, 0.55)',
    affinityWeathers: ['heatwave', 'gilded_current'],
    affinityWeatherLabels: ['热浪', '金风'],
  },
  {
    id: 'abyss_shade',
    name: '蚀影变异',
    shortName: '蚀影',
    badgeText: '蚀影',
    description: '狂风雷暴与深海枯潮淬炼出的暗影异色，周身缭绕幽紫霓光。',
    accentColor: '#a855f7',
    glowColor: 'rgba(168, 85, 247, 0.58)',
    affinityWeathers: ['gale', 'tempest', 'wither_tide'],
    affinityWeatherLabels: ['强风', '雷暴', '枯潮'],
  },
] as const;

export const VARIANT_TYPE_MAP = new Map<VariantTypeId, VariantTypeDefinition>(
  VARIANT_TYPES.map((v) => [v.id, v]),
);

export const VALID_VARIANT_IDS = new Set<string>(VARIANT_TYPES.map((v) => v.id));

export function isValidVariantType(value: unknown): value is VariantTypeId {
  return typeof value === 'string' && VALID_VARIANT_IDS.has(value);
}

export const VARIANT_BASE_RATE = 0.0005; // 0.05% (1 / 2000 casts)
export const VARIANT_BASE_HARD_PITY = 2000;
export const VARIANT_SOFT_PITY_START_RATIO = 0.7;
export const VARIANT_MAX_SINGLE_CAST_CHANCE = 0.25;
export const VARIANT_ELIXIR_MULT = 2.5;
export const VARIANT_ELIXIR_BATCH_CHARGES = 50;
export const VARIANT_ELIXIR_GLEAM_COST = 150;
export const VARIANT_GLOBAL_RATE_SETTING_KEY = 'phantom-tide:rate-multiplier';

export const VARIANT_RARITY_RATE_MULT: Record<string, number> = {
  common: 1.0,
  uncommon: 1.0,
  fine: 1.0,
  rare: 1.5,
  epic: 1.5,
  legendary: 3.0,
  mythic: 5.0,
  exotic: 8.0,
  arcane: 15.0,
};

export const VARIANT_EXTRACT_GLEAM_BY_RARITY: Record<string, number> = {
  common: 10,
  uncommon: 15,
  fine: 20,
  rare: 35,
  epic: 60,
  legendary: 150,
  mythic: 300,
  exotic: 600,
  arcane: 1500,
};

export const VARIANT_BROADCAST_RARITIES = new Set(['legendary', 'mythic', 'exotic', 'arcane']);
export const FOUR_HUE_GRAND_SLAM_GLEAM_MULT = 2;

export const VARIANT_COMBO_XP_GOLD_PCT = 0.1;
export const VARIANT_COMBO_XP_GOLD_CAP_PCT = 60;
export const VARIANT_GRAND_SLAM_XP_GOLD_PCT = 0.5;
export const VARIANT_GRAND_SLAM_XP_GOLD_CAP_PCT = 40;
export const VARIANT_TOTAL_XP_GOLD_CAP_PCT = 100;

export interface VariantFishpediaBonusSummary {
  discoveredCombos: number;
  grandSlamCount: number;
  comboXpBonusPct: number;
  comboGoldBonusPct: number;
  grandSlamXpBonusPct: number;
  grandSlamGoldBonusPct: number;
  xpBonusPct: number;
  goldBonusPct: number;
  xpMult: number;
  goldMult: number;
  comboCapPct: number;
  grandSlamCapPct: number;
  totalCapPct: number;
}

function roundVariantPct(val: number): number {
  return Math.round(val * 100) / 100;
}

export function computeVariantFishpediaBonuses(
  discoveredCombos: number,
  grandSlamCount: number,
): VariantFishpediaBonusSummary {
  const safeCombos = Math.max(0, Math.floor(Number(discoveredCombos) || 0));
  const safeGrandSlams = Math.max(0, Math.floor(Number(grandSlamCount) || 0));
  const comboPct = roundVariantPct(
    Math.min(VARIANT_COMBO_XP_GOLD_CAP_PCT, safeCombos * VARIANT_COMBO_XP_GOLD_PCT),
  );
  const grandSlamPct = roundVariantPct(
    Math.min(VARIANT_GRAND_SLAM_XP_GOLD_CAP_PCT, safeGrandSlams * VARIANT_GRAND_SLAM_XP_GOLD_PCT),
  );
  const totalPct = roundVariantPct(
    Math.min(VARIANT_TOTAL_XP_GOLD_CAP_PCT, comboPct + grandSlamPct),
  );
  const mult = 1 + totalPct / 100;
  return {
    discoveredCombos: safeCombos,
    grandSlamCount: safeGrandSlams,
    comboXpBonusPct: comboPct,
    comboGoldBonusPct: comboPct,
    grandSlamXpBonusPct: grandSlamPct,
    grandSlamGoldBonusPct: grandSlamPct,
    xpBonusPct: totalPct,
    goldBonusPct: totalPct,
    xpMult: mult,
    goldMult: mult,
    comboCapPct: VARIANT_COMBO_XP_GOLD_CAP_PCT,
    grandSlamCapPct: VARIANT_GRAND_SLAM_XP_GOLD_CAP_PCT,
    totalCapPct: VARIANT_TOTAL_XP_GOLD_CAP_PCT,
  };
}

const variantBonusCache = new Map<string, { expiresAt: number; summary: VariantFishpediaBonusSummary }>();
const VARIANT_BONUS_CACHE_TTL_MS = 30_000;

export function invalidatePlayerVariantBonusCache(playerId: string) {
  variantBonusCache.delete(playerId);
}

export async function loadPlayerVariantFishpediaBonuses(
  playerId: string,
  conn: any = db,
  knownDiscoveredCombos?: number,
): Promise<VariantFishpediaBonusSummary> {
  const now = Date.now();
  if (conn === db) {
    const cached = variantBonusCache.get(playerId);
    if (
      cached &&
      cached.expiresAt > now &&
      (knownDiscoveredCombos === undefined || cached.summary.discoveredCombos === knownDiscoveredCombos)
    ) {
      return cached.summary;
    }
  }
  await ensurePhantomTideTables();
  let combos = knownDiscoveredCombos;
  if (combos === undefined) {
    const row = (await conn
      .select({ totalDiscoveredCombos: schema.playerVariantState.totalDiscoveredCombos })
      .from(schema.playerVariantState)
      .where(eq(schema.playerVariantState.playerId, playerId)))[0];
    combos = Number(row?.totalDiscoveredCombos ?? 0);
  }
  const grandSlamCount = combos >= VARIANT_TYPES.length
    ? (await loadPlayerGrandSlamFishIds(playerId, conn)).size
    : 0;
  const summary = computeVariantFishpediaBonuses(combos, grandSlamCount);
  if (conn === db) {
    if (variantBonusCache.size > 2000) {
      const oldest = variantBonusCache.keys().next().value;
      if (oldest) variantBonusCache.delete(oldest);
    }
    variantBonusCache.set(playerId, { expiresAt: now + VARIANT_BONUS_CACHE_TTL_MS, summary });
  }
  return summary;
}

export interface VariantGrandSlamMilestoneDef {
  id: string;
  requiredGrandSlams: number;
  label: string;
  summary: string;
  rewards: {
    normalEggs?: number;
    rareEggs?: number;
    phantomGleam?: number;
    elixirCharges?: number;
    titleId?: string;
  };
}

export const VARIANT_GRAND_SLAM_MILESTONES: readonly VariantGrandSlamMilestoneDef[] = [
  {
    id: 'grand_slam_1',
    requiredGrandSlams: 1,
    label: '初成四色冠 · 1 种',
    summary: '潮汐灵蛋 ×2 + 幻潮微光 ×200',
    rewards: { normalEggs: 2, phantomGleam: 200 },
  },
  {
    id: 'grand_slam_3',
    requiredGrandSlams: 3,
    label: '幻彩初映 · 3 种',
    summary: '星渊圣蛋 ×1 + 幻潮诱发露 ×50 层',
    rewards: { rareEggs: 1, elixirCharges: 50 },
  },
  {
    id: 'grand_slam_10',
    requiredGrandSlams: 10,
    label: '十鳞全彩 · 10 种',
    summary: '专属称号「四色大满贯」+ 星渊圣蛋 ×1 + 幻潮微光 ×500',
    rewards: { titleId: 'four_hue_grand_slam', rareEggs: 1, phantomGleam: 500 },
  },
  {
    id: 'grand_slam_25',
    requiredGrandSlams: 25,
    label: '万华齐鸣 · 25 种',
    summary: '星渊圣蛋 ×2 + 幻潮微光 ×1,000 + 幻潮诱发露 ×100 层',
    rewards: { rareEggs: 2, phantomGleam: 1000, elixirCharges: 100 },
  },
  {
    id: 'grand_slam_60',
    requiredGrandSlams: 60,
    label: '幻潮至尊 · 60 种',
    summary: '终极称号「幻彩万鳞尊」+ 星渊圣蛋 ×3 + 幻潮微光 ×2,000',
    rewards: { titleId: 'prismatic_scales_sovereign', rareEggs: 3, phantomGleam: 2000 },
  },
] as const;

export const VARIANT_GRAND_SLAM_MILESTONE_MAP = new Map(
  VARIANT_GRAND_SLAM_MILESTONES.map((m) => [m.id, m]),
);

/** Compute fishIds that have discovered all 4 ecological variant hues (totalCaught > 0). */
export function computeFourHueGrandSlamFishIds(
  rows: Iterable<{ fishId: string; variantType: string; totalCaught?: number | string | null }>,
): Set<string> {
  const huesByFish = new Map<string, Set<VariantTypeId>>();
  for (const r of rows) {
    if (!r || !r.fishId) continue;
    if (!isValidVariantType(r.variantType)) continue;
    if (r.totalCaught !== undefined && Number(r.totalCaught ?? 0) <= 0) continue;
    let set = huesByFish.get(r.fishId);
    if (!set) {
      set = new Set();
      huesByFish.set(r.fishId, set);
    }
    set.add(r.variantType);
  }
  const grandSlam = new Set<string>();
  for (const [fishId, set] of huesByFish.entries()) {
    if (set.size >= VARIANT_TYPES.length) grandSlam.add(fishId);
  }
  return grandSlam;
}

export async function loadPlayerGrandSlamFishIds(playerId: string, conn: any = db): Promise<Set<string>> {
  try {
    const res = await conn.execute(sql`
      SELECT fish_id
      FROM player_variant_fish
      WHERE player_id = ${playerId}::uuid
        AND total_caught > 0
        AND variant_type IN ('starlight', 'glaze', 'gilded_tide', 'abyss_shade')
      GROUP BY fish_id
      HAVING COUNT(DISTINCT variant_type) >= 4
    `);
    const set = new Set<string>();
    for (const r of ((res as any)?.rows ?? [])) {
      if (r?.fish_id) set.add(String(r.fish_id));
    }
    return set;
  } catch {
    return new Set();
  }
}

export interface VariantMilestoneDefinition {
  id: string;
  requiredCombos: number;
  label: string;
  summary: string;
  unlockDispatchSlots?: number;
  pityReductionPct?: number;
  rewards: {
    normalEggs?: number;
    rareEggs?: number;
    phantomGleam?: number;
    elixirCharges?: number;
    titleId?: string;
    avatarFrameId?: Exclude<AvatarFrameId, 'rift_sovereign'>;
  };
}

export const VARIANT_MILESTONES: readonly VariantMilestoneDefinition[] = [
  {
    id: 'variant_m_5',
    requiredCombos: 5,
    label: '异色初现 · 5 条',
    summary: '潮汐灵蛋 ×2 + 幻潮微光 ×150',
    rewards: { normalEggs: 2, phantomGleam: 150 },
  },
  {
    id: 'variant_m_15',
    requiredCombos: 15,
    label: '双帆启航 · 15 条',
    summary: '解锁第 2 海灵派遣槽 + 称号「初窥幻潮」',
    unlockDispatchSlots: 2,
    rewards: { titleId: 'phantom_glimpse', phantomGleam: 200 },
  },
  {
    id: 'variant_m_35',
    requiredCombos: 35,
    label: '星渊共鸣 · 35 条',
    summary: '星渊圣蛋 ×1 + 异色硬保底 -5%（1,900 杆）',
    pityReductionPct: 5,
    rewards: { rareEggs: 1 },
  },
  {
    id: 'variant_m_60',
    requiredCombos: 60,
    label: '三队巡潮 · 60 条',
    summary: '解锁第 3 海灵派遣槽 + 限定光环「幻潮星涟」',
    unlockDispatchSlots: 3,
    rewards: { avatarFrameId: 'phantom_ripple', phantomGleam: 400 },
  },
  {
    id: 'variant_m_100',
    requiredCombos: 100,
    label: '百色潮痕 · 100 条',
    summary: '星渊圣蛋 ×1 + 幻潮诱发露 ×100 层 + 硬保底累计 -10%',
    pityReductionPct: 10,
    rewards: { rareEggs: 1, elixirCharges: 100 },
  },
  {
    id: 'variant_m_180',
    requiredCombos: 180,
    label: '四色巡旅 · 180 条',
    summary: '限定光环「琉璃秘境」+ 称号「四色寻潮者」+ 硬保底累计 -15%',
    pityReductionPct: 15,
    rewards: { avatarFrameId: 'glaze_prism', titleId: 'four_hue_seeker' },
  },
  {
    id: 'variant_m_300',
    requiredCombos: 300,
    label: '深渊万象 · 300 条',
    summary: '星渊圣蛋 ×2 + 限定光环「蚀影星穹」+ 硬保底累计 -20%（1,600 杆）',
    pityReductionPct: 20,
    rewards: { rareEggs: 2, avatarFrameId: 'abyss_eclipse' },
  },
  {
    id: 'variant_m_500',
    requiredCombos: 500,
    label: '万潮异色 · 500 条',
    summary: '终极动态称号「万潮异色录」+ 星渊圣蛋 ×2 + 幻潮微光 ×1,500',
    pityReductionPct: 20,
    rewards: { titleId: 'myriad_variants_chronicle', rareEggs: 2, phantomGleam: 1500 },
  },
] as const;

export const VARIANT_MILESTONE_MAP = new Map(VARIANT_MILESTONES.map((m) => [m.id, m]));

export const PHANTOM_TIDE_TITLE_DEFS = [
  {
    id: 'phantom_glimpse',
    name: '初窥幻潮',
    description: '异色博物志累计点亮 15 条生态变异条目后解锁。',
    imagePath: '',
    textColor: '#bae6fd',
    backgroundColor: '#0c4a6e',
    borderColor: '#38bdf8',
    borderEffect: 'starlight',
    isInternal: false,
    orderIndex: 930,
  },
  {
    id: 'four_hue_seeker',
    name: '四色寻潮者',
    description: '异色博物志累计点亮 180 条生态变异条目后解锁。',
    imagePath: '',
    textColor: '#f5d0fe',
    backgroundColor: '#4a044e',
    borderColor: '#e879f9',
    borderEffect: 'wave',
    isInternal: false,
    orderIndex: 935,
  },
  {
    id: 'myriad_variants_chronicle',
    name: '万潮异色录',
    description: '异色博物志累计点亮 500 条生态变异条目后解锁，见证四色幻潮之极境。',
    imagePath: '',
    textColor: '#fef08a',
    backgroundColor: '#1e1b4b',
    borderColor: '#f59e0b',
    borderEffect: 'aurora',
    isInternal: false,
    orderIndex: 940,
  },
  {
    id: 'four_hue_grand_slam',
    name: '四色大满贯',
    description: '异色图鉴累计达成 10 种鱼类四色大满贯（单鱼集齐星辉、琉璃、古潮、蚀影）后解锁。',
    imagePath: '',
    textColor: '#fef3c7',
    backgroundColor: '#312e81',
    borderColor: '#38bdf8',
    borderEffect: 'aurora',
    isInternal: false,
    orderIndex: 942,
  },
  {
    id: 'prismatic_scales_sovereign',
    name: '幻彩万鳞尊',
    description: '异色图鉴累计达成 60 种鱼类四色大满贯后解锁，执掌四色幻彩冠冕之极境。',
    imagePath: '',
    textColor: '#fef08a',
    backgroundColor: '#3b0764',
    borderColor: '#f59e0b',
    borderEffect: 'aurora',
    isInternal: false,
    orderIndex: 944,
  },
] as const;

let phantomTablesPromise: Promise<void> | null = null;

export async function ensurePhantomTideTables(): Promise<void> {
  if (!phantomTablesPromise) {
    phantomTablesPromise = (async () => {
      const check = await db.execute(sql`
        SELECT
          to_regclass('public.player_variant_state') AS vs,
          to_regclass('public.player_variant_fish') AS vf,
          to_regclass('public.player_spirit_state') AS ss,
          to_regclass('public.player_sea_spirits') AS sp,
          to_regclass('public.player_spirit_dispatches') AS sd
      `);
      const row = (check as any)?.rows?.[0] ?? {};
      if (!row.vs) {
        await db.execute(sql`
          CREATE TABLE IF NOT EXISTS "player_variant_state" (
            "player_id" uuid PRIMARY KEY NOT NULL REFERENCES "players"("id") ON DELETE cascade,
            "dry_casts" integer DEFAULT 0 NOT NULL,
            "phantom_gleam" bigint DEFAULT 0 NOT NULL,
            "elixir_charges" integer DEFAULT 0 NOT NULL,
            "elixir_variant_type" varchar(24),
            "total_discovered_combos" integer DEFAULT 0 NOT NULL,
            "total_discovered_species" integer DEFAULT 0 NOT NULL,
            "claimed_milestones" jsonb DEFAULT '[]'::jsonb NOT NULL,
            "updated_at" timestamp DEFAULT now() NOT NULL
          );
        `);
      }
      if (!row.vf) {
        await db.execute(sql`
          CREATE TABLE IF NOT EXISTS "player_variant_fish" (
            "player_id" uuid NOT NULL REFERENCES "players"("id") ON DELETE cascade,
            "fish_id" varchar(64) NOT NULL REFERENCES "fish"("id") ON DELETE cascade,
            "variant_type" varchar(24) NOT NULL,
            "quantity" bigint DEFAULT 0 NOT NULL,
            "total_caught" bigint DEFAULT 0 NOT NULL,
            "best_weight_grams" integer DEFAULT 0 NOT NULL,
            "best_trophy_tier" varchar(24) DEFAULT 'normal' NOT NULL,
            "is_locked" boolean DEFAULT false NOT NULL,
            "first_caught_at" timestamp DEFAULT now() NOT NULL,
            "last_caught_at" timestamp DEFAULT now() NOT NULL,
            CONSTRAINT "player_variant_fish_pk" PRIMARY KEY ("player_id", "fish_id", "variant_type")
          );
        `);
        await db.execute(sql`CREATE INDEX IF NOT EXISTS "player_variant_fish_player_idx" ON "player_variant_fish" ("player_id");`);
        await db.execute(sql`CREATE INDEX IF NOT EXISTS "player_variant_fish_recent_idx" ON "player_variant_fish" ("last_caught_at" DESC);`);
      } else {
        await db.execute(sql`
          ALTER TABLE "player_variant_fish"
          ADD COLUMN IF NOT EXISTS "best_trophy_tier" varchar(24) DEFAULT 'normal' NOT NULL;
        `);
      }
      if (!row.ss) {
        await db.execute(sql`
          CREATE TABLE IF NOT EXISTS "player_spirit_state" (
            "player_id" uuid PRIMARY KEY NOT NULL REFERENCES "players"("id") ON DELETE cascade,
            "egg_dry_casts" integer DEFAULT 0 NOT NULL,
            "shiny_egg_pity" integer DEFAULT 0 NOT NULL,
            "starter_egg_claimed" boolean DEFAULT false NOT NULL,
            "normal_eggs" integer DEFAULT 0 NOT NULL,
            "rare_eggs" integer DEFAULT 0 NOT NULL,
            "spirit_dew" bigint DEFAULT 0 NOT NULL,
            "spirit_marks" bigint DEFAULT 0 NOT NULL,
            "active_spirit_id" uuid,
            "daily_dispatch_date" varchar(10),
            "daily_dispatch_claims" integer DEFAULT 0 NOT NULL,
            "updated_at" timestamp DEFAULT now() NOT NULL
          );
        `);
      }
      if (!row.sp) {
        await db.execute(sql`
          CREATE TABLE IF NOT EXISTS "player_sea_spirits" (
            "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
            "player_id" uuid NOT NULL REFERENCES "players"("id") ON DELETE cascade,
            "species_id" varchar(32) NOT NULL,
            "nickname" varchar(24),
            "is_shiny" boolean DEFAULT false NOT NULL,
            "level" integer DEFAULT 1 NOT NULL,
            "exp" bigint DEFAULT 0 NOT NULL,
            "stars" integer DEFAULT 0 NOT NULL,
            "star_shards" integer DEFAULT 0 NOT NULL,
            "traits" jsonb DEFAULT '[]'::jsonb NOT NULL,
            "status" varchar(16) DEFAULT 'idle' NOT NULL,
            "acquired_at" timestamp DEFAULT now() NOT NULL,
            "updated_at" timestamp DEFAULT now() NOT NULL
          );
        `);
        await db.execute(sql`CREATE UNIQUE INDEX IF NOT EXISTS "player_sea_spirits_player_species_idx" ON "player_sea_spirits" ("player_id", "species_id");`);
        await db.execute(sql`CREATE INDEX IF NOT EXISTS "player_sea_spirits_player_idx" ON "player_sea_spirits" ("player_id");`);
      }
      if (!row.sd) {
        await db.execute(sql`
          CREATE TABLE IF NOT EXISTS "player_spirit_dispatches" (
            "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
            "player_id" uuid NOT NULL REFERENCES "players"("id") ON DELETE cascade,
            "spirit_id" uuid NOT NULL REFERENCES "player_sea_spirits"("id") ON DELETE cascade,
            "slot_index" integer NOT NULL,
            "biome_id" varchar(16) NOT NULL REFERENCES "biomes"("id"),
            "duration_hours" integer NOT NULL,
            "status" varchar(16) DEFAULT 'active' NOT NULL,
            "started_at" timestamp DEFAULT now() NOT NULL,
            "ends_at" timestamp NOT NULL,
            "reward_result" jsonb,
            "claimed_at" timestamp
          );
        `);
        await db.execute(sql`
          CREATE UNIQUE INDEX IF NOT EXISTS "player_spirit_dispatches_active_slot_idx"
            ON "player_spirit_dispatches" ("player_id", "slot_index") WHERE "status" = 'active';
        `);
        await db.execute(sql`
          CREATE UNIQUE INDEX IF NOT EXISTS "player_spirit_dispatches_active_spirit_idx"
            ON "player_spirit_dispatches" ("spirit_id") WHERE "status" = 'active';
        `);
        await db.execute(sql`
          CREATE INDEX IF NOT EXISTS "player_spirit_dispatches_player_idx"
            ON "player_spirit_dispatches" ("player_id", "status");
        `);
      }
      for (const t of PHANTOM_TIDE_TITLE_DEFS) {
        await db.insert(schema.titles).values({
          id: t.id,
          name: t.name,
          description: t.description,
          imagePath: t.imagePath,
          textColor: t.textColor,
          backgroundColor: t.backgroundColor,
          borderColor: t.borderColor,
          borderEffect: t.borderEffect,
          isInternal: t.isInternal,
          orderIndex: t.orderIndex,
        }).onConflictDoNothing();
      }
    })().catch((err) => {
      phantomTablesPromise = null;
      throw err;
    });
  }
  return phantomTablesPromise;
}

export function computeUnlockedDispatchSlots(discoveredCombos: number): number {
  let slots = 1;
  for (const m of VARIANT_MILESTONES) {
    if (m.unlockDispatchSlots && discoveredCombos >= m.requiredCombos) {
      slots = Math.max(slots, m.unlockDispatchSlots);
    }
  }
  return slots;
}

export function computeVariantPityReductionPct(discoveredCombos: number): number {
  let pct = 0;
  for (const m of VARIANT_MILESTONES) {
    if (m.pityReductionPct && discoveredCombos >= m.requiredCombos) {
      pct = Math.max(pct, m.pityReductionPct);
    }
  }
  return Math.min(20, pct);
}

export function computeEffectiveVariantHardPity(discoveredCombos: number): number {
  const reductionPct = computeVariantPityReductionPct(discoveredCombos);
  return Math.max(1000, Math.round(VARIANT_BASE_HARD_PITY * (1 - reductionPct / 100)));
}

export function computeVariantSoftPityMultiplier(dryCasts: number, hardPity: number): number {
  const safeHard = Math.max(1, hardPity);
  const start = Math.floor(safeHard * VARIANT_SOFT_PITY_START_RATIO);
  if (dryCasts < start) return 1;
  const span = Math.max(1, safeHard - start);
  const ratio = Math.min(1, (dryCasts - start) / span);
  return 1 + ratio * 3.0; // linearly ramps from 1x to 4x before hard pity triggers
}

export function computeVariantWeights(params: {
  weatherId?: string | null;
  companionAffinity?: VariantTypeId | null;
  elixirVariantType?: VariantTypeId | null;
}): Record<VariantTypeId, number> {
  const weights: Record<VariantTypeId, number> = {
    starlight: 25,
    glaze: 25,
    gilded_tide: 25,
    abyss_shade: 25,
  };
  for (const def of VARIANT_TYPES) {
    if (params.weatherId && def.affinityWeathers.includes(params.weatherId)) {
      weights[def.id] += 50;
    }
    if (params.companionAffinity === def.id) {
      weights[def.id] += 50;
    }
    if (params.elixirVariantType === def.id) {
      weights[def.id] += 150;
    }
  }
  return weights;
}

export function pickVariantType(
  weights: Record<VariantTypeId, number>,
  rng: () => number = Math.random,
): VariantTypeId {
  const entries = VARIANT_TYPES.map((v) => ({ id: v.id, w: Math.max(0, weights[v.id] ?? 0) }));
  const total = entries.reduce((sum, e) => sum + e.w, 0);
  if (total <= 0) return 'starlight';
  let roll = rng() * total;
  for (const e of entries) {
    roll -= e.w;
    if (roll <= 0) return e.id;
  }
  return entries[entries.length - 1]!.id;
}

export interface VariantRollInput {
  rarity: string;
  trophyTier?: TrophyTier;
  dryCasts: number;
  hardPity: number;
  weatherId?: string | null;
  companionAffinity?: VariantTypeId | null;
  companionRateMult?: number;
  companionExtraPityChance?: number;
  trophyResonanceVariantMult?: number;
  elixirCharges: number;
  elixirVariantType: VariantTypeId | null;
  globalRateMultiplier?: number;
  rng?: () => number;
}

export interface VariantRollOutput {
  triggered: boolean;
  variantType: VariantTypeId | null;
  hitHardPity: boolean;
  triggeredByLegendaryTrophy: boolean;
  nextDryCasts: number;
  nextElixirCharges: number;
  nextElixirVariantType: VariantTypeId | null;
  elixirConsumed: boolean;
}

export const VARIANT_TROPHY_RATE_MULT: Record<TrophyTier, number> = {
  normal: 1.0,
  plump: 2.0,
  trophy: 10.0,
  legendary_trophy: 1000.0,
};

export function rollEcologicalVariant(input: VariantRollInput): VariantRollOutput {
  const rng = input.rng ?? Math.random;
  const hardPity = Math.max(1, input.hardPity);
  const trophyTier = normalizeTrophyTier(input.trophyTier);
  const elixirActive = input.elixirCharges > 0;
  const elixirConsumed = elixirActive;
  const nextElixirCharges = elixirActive ? Math.max(0, input.elixirCharges - 1) : 0;
  const nextElixirVariantType = nextElixirCharges > 0 ? input.elixirVariantType : null;

  const weights = computeVariantWeights({
    weatherId: input.weatherId,
    companionAffinity: input.companionAffinity,
    elixirVariantType: elixirActive ? input.elixirVariantType : null,
  });

  // Legendary Trophy (传奇巨物) guarantees an ecological variant specimen WITHOUT resetting dryCasts pity!
  if (trophyTier === 'legendary_trophy') {
    const variantType = pickVariantType(weights, rng);
    return {
      triggered: true,
      variantType,
      hitHardPity: false,
      triggeredByLegendaryTrophy: true,
      nextDryCasts: input.dryCasts,
      nextElixirCharges,
      nextElixirVariantType,
      elixirConsumed,
    };
  }

  const extraStep =
    (input.companionExtraPityChance && input.companionExtraPityChance > 0 && rng() < input.companionExtraPityChance ? 1 : 0) +
    (trophyTier === 'trophy' ? 5 : 0);
  const nextCounter = input.dryCasts + 1 + extraStep;

  if (nextCounter >= hardPity) {
    const variantType = pickVariantType(weights, rng);
    return {
      triggered: true,
      variantType,
      hitHardPity: true,
      triggeredByLegendaryTrophy: false,
      nextDryCasts: 0,
      nextElixirCharges,
      nextElixirVariantType,
      elixirConsumed,
    };
  }

  const rarityMult = VARIANT_RARITY_RATE_MULT[input.rarity] ?? 1.0;
  const trophyMult = VARIANT_TROPHY_RATE_MULT[trophyTier] ?? 1.0;
  const spiritMult = Math.max(1, Number(input.companionRateMult ?? 1));
  const resonanceMult = Math.max(1, Number(input.trophyResonanceVariantMult ?? 1));
  const elixirMult = elixirActive ? VARIANT_ELIXIR_MULT : 1;
  const softPityMult = computeVariantSoftPityMultiplier(input.dryCasts, hardPity);
  const globalMult = Math.max(0.1, Math.min(20, Number(input.globalRateMultiplier ?? 1)));

  const chance = Math.min(
    trophyTier === 'trophy' ? 0.5 : VARIANT_MAX_SINGLE_CAST_CHANCE,
    VARIANT_BASE_RATE * rarityMult * trophyMult * spiritMult * resonanceMult * elixirMult * softPityMult * globalMult,
  );

  if (rng() < chance) {
    const variantType = pickVariantType(weights, rng);
    return {
      triggered: true,
      variantType,
      hitHardPity: false,
      triggeredByLegendaryTrophy: false,
      nextDryCasts: 0,
      nextElixirCharges,
      nextElixirVariantType,
      elixirConsumed,
    };
  }

  return {
    triggered: false,
    variantType: null,
    hitHardPity: false,
    triggeredByLegendaryTrophy: false,
    nextDryCasts: nextCounter,
    nextElixirCharges,
    nextElixirVariantType,
    elixirConsumed,
  };
}

export function gleamPerVariantFish(
  rarity: string,
  bestTrophyTier?: TrophyTier | string | null,
  isFourHueGrandSlam = false,
): number {
  const base = VARIANT_EXTRACT_GLEAM_BY_RARITY[rarity] ?? 10;
  const tier = normalizeTrophyTier(bestTrophyTier);
  let val = base;
  if (tier === 'legendary_trophy') val = Math.round(base * 2.5);
  else if (tier === 'trophy') val = Math.round(base * 1.5);
  return isFourHueGrandSlam ? val * FOUR_HUE_GRAND_SLAM_GLEAM_MULT : val;
}

export async function loadGlobalVariantRateMultiplier(conn: any = db): Promise<number> {
  try {
    const row = (await conn.select().from(schema.globalSettings).where(eq(schema.globalSettings.key, VARIANT_GLOBAL_RATE_SETTING_KEY)))[0];
    const num = Number((row?.value as any)?.multiplier ?? row?.value ?? 1);
    if (Number.isFinite(num) && num >= 0.1 && num <= 20) return num;
  } catch {
    // ignore
  }
  return 1;
}

export async function ensurePlayerVariantStateTx(tx: any, playerId: string) {
  await ensurePhantomTideTables();
  let row = (await tx.select().from(schema.playerVariantState).where(eq(schema.playerVariantState.playerId, playerId)))[0];
  if (!row) {
    [row] = await tx.insert(schema.playerVariantState).values({ playerId }).onConflictDoNothing().returning();
    if (!row) {
      row = (await tx.select().from(schema.playerVariantState).where(eq(schema.playerVariantState.playerId, playerId)))[0];
    }
  }
  return row;
}

export async function recomputeVariantDiscoveryCountsTx(tx: any, playerId: string) {
  const agg = await tx.execute(sql`
    SELECT
      COUNT(*)::int AS combos,
      COUNT(DISTINCT fish_id)::int AS species
    FROM player_variant_fish
    WHERE player_id = ${playerId} AND total_caught > 0
  `);
  const r = (agg as any)?.rows?.[0] ?? {};
  const combos = Number(r.combos ?? 0);
  const species = Number(r.species ?? 0);
  await tx.update(schema.playerVariantState)
    .set({
      totalDiscoveredCombos: combos,
      totalDiscoveredSpecies: species,
      updatedAt: new Date(),
    })
    .where(eq(schema.playerVariantState.playerId, playerId));
  return { combos, species };
}

export interface PendingVariantCatch {
  fishId: string;
  fishName: string;
  rarity: string;
  biomeId: string;
  variantType: VariantTypeId;
  weightGrams: number;
  trophyTier?: TrophyTier;
  caughtAt: Date;
}

export async function persistVariantBatchTx(
  tx: any,
  params: {
    playerId: string;
    catches: PendingVariantCatch[];
    nextDryCasts: number;
    nextElixirCharges: number;
    nextElixirVariantType: VariantTypeId | null;
    bonusGleamDelta?: number;
    now: Date;
  },
): Promise<{ broadcastCatch: PendingVariantCatch | null }> {
  await ensurePlayerVariantStateTx(tx, params.playerId);

  const agg = new Map<string, {
    fishId: string;
    variantType: VariantTypeId;
    qty: number;
    bestWeightGrams: number;
    bestTrophyTier: TrophyTier;
    firstAt: Date;
    lastAt: Date;
  }>();

  let broadcastCatch: PendingVariantCatch | null = null;
  const rarityRank = (r: string) =>
    ['common', 'uncommon', 'fine', 'rare', 'epic', 'legendary', 'mythic', 'exotic', 'arcane'].indexOf(r);

  for (const c of params.catches) {
    const key = `${c.fishId}:${c.variantType}`;
    const cTier = normalizeTrophyTier(c.trophyTier);
    const prev = agg.get(key);
    if (prev) {
      prev.qty += 1;
      if (c.weightGrams > prev.bestWeightGrams) prev.bestWeightGrams = c.weightGrams;
      prev.bestTrophyTier = higherTrophyTier(prev.bestTrophyTier, cTier);
      if (c.caughtAt > prev.lastAt) prev.lastAt = c.caughtAt;
    } else {
      agg.set(key, {
        fishId: c.fishId,
        variantType: c.variantType,
        qty: 1,
        bestWeightGrams: Math.max(0, Math.round(c.weightGrams)),
        bestTrophyTier: cTier,
        firstAt: c.caughtAt,
        lastAt: c.caughtAt,
      });
    }
    if (VARIANT_BROADCAST_RARITIES.has(c.rarity) || cTier === 'legendary_trophy') {
      if (!broadcastCatch || rarityRank(c.rarity) >= rarityRank(broadcastCatch.rarity)) {
        broadcastCatch = c;
      }
    }
  }

  if (agg.size > 0) {
    const rows = Array.from(agg.values()).map((item) => ({
      playerId: params.playerId,
      fishId: item.fishId,
      variantType: item.variantType,
      quantity: item.qty,
      totalCaught: item.qty,
      bestWeightGrams: item.bestWeightGrams,
      bestTrophyTier: item.bestTrophyTier,
      firstCaughtAt: item.firstAt,
      lastCaughtAt: item.lastAt,
    }));
    for (let i = 0; i < rows.length; i += 200) {
      await tx.insert(schema.playerVariantFish).values(rows.slice(i, i + 200)).onConflictDoUpdate({
        target: [
          schema.playerVariantFish.playerId,
          schema.playerVariantFish.fishId,
          schema.playerVariantFish.variantType,
        ],
        set: {
          quantity: sql`${schema.playerVariantFish.quantity} + excluded.quantity`,
          totalCaught: sql`${schema.playerVariantFish.totalCaught} + excluded.total_caught`,
          bestWeightGrams: sql`GREATEST(${schema.playerVariantFish.bestWeightGrams}, excluded.best_weight_grams)`,
          bestTrophyTier: sql`CASE
            WHEN excluded.best_trophy_tier = 'legendary_trophy' OR ${schema.playerVariantFish.bestTrophyTier} = 'legendary_trophy' THEN 'legendary_trophy'
            WHEN excluded.best_trophy_tier = 'trophy' OR ${schema.playerVariantFish.bestTrophyTier} = 'trophy' THEN 'trophy'
            WHEN excluded.best_trophy_tier = 'plump' OR ${schema.playerVariantFish.bestTrophyTier} = 'plump' THEN 'plump'
            ELSE 'normal'
          END`,
          lastCaughtAt: sql`GREATEST(${schema.playerVariantFish.lastCaughtAt}, excluded.last_caught_at)`,
        },
      });
    }
    await recomputeVariantDiscoveryCountsTx(tx, params.playerId);
    invalidatePlayerVariantBonusCache(params.playerId);
  }

  const bonusGleam = Math.max(0, Math.floor(Number(params.bonusGleamDelta ?? 0)));
  await tx.update(schema.playerVariantState)
    .set({
      dryCasts: Math.max(0, Math.floor(params.nextDryCasts)),
      elixirCharges: Math.max(0, Math.floor(params.nextElixirCharges)),
      elixirVariantType: params.nextElixirCharges > 0 ? params.nextElixirVariantType : null,
      ...(bonusGleam > 0 ? { phantomGleam: sql`${schema.playerVariantState.phantomGleam} + ${bonusGleam}` } : {}),
      updatedAt: params.now,
    })
    .where(eq(schema.playerVariantState.playerId, params.playerId));

  if (broadcastCatch) {
    // Store `${fishId}|${variantType}` in fishId (fits varchar 64 for most; fallback to fishId if too long)
    const packed = `${broadcastCatch.fishId}|${broadcastCatch.variantType}`;
    await tx.insert(schema.globalNotifications).values({
      kind: 'phantom_variant_catch',
      playerId: params.playerId,
      fishId: packed.length <= 64 ? packed : broadcastCatch.fishId,
      quantity: 1,
      startsAt: params.now,
      endsAt: new Date(params.now.getTime() + 60_000),
    });
  }

  return { broadcastCatch };
}

export async function toggleVariantFishLock(
  playerId: string,
  fishId: string,
  variantType: VariantTypeId,
  isLocked: boolean,
) {
  await ensurePhantomTideTables();
  return withPlayerLock(playerId, async (tx) => {
    const row = (await tx.select().from(schema.playerVariantFish).where(and(
      eq(schema.playerVariantFish.playerId, playerId),
      eq(schema.playerVariantFish.fishId, fishId),
      eq(schema.playerVariantFish.variantType, variantType),
    )))[0];
    if (!row) {
      throw new AppError('NOT_FOUND', '未找到对应的异色标本记录。', 404);
    }
    await tx.update(schema.playerVariantFish)
      .set({ isLocked: Boolean(isLocked) })
      .where(and(
        eq(schema.playerVariantFish.playerId, playerId),
        eq(schema.playerVariantFish.fishId, fishId),
        eq(schema.playerVariantFish.variantType, variantType),
      ));
    return { fishId, variantType, isLocked: Boolean(isLocked) };
  });
}

export async function extractExcessVariantFish(
  playerId: string,
  options: {
    fishId?: string;
    variantType?: VariantTypeId;
    maxRarity?: string;
    extractAll?: boolean;
  },
) {
  await ensurePhantomTideTables();
  const rarityOrder = ['common', 'uncommon', 'fine', 'rare', 'epic', 'legendary', 'mythic', 'exotic', 'arcane'];
  const maxRarityIdx = options.maxRarity ? rarityOrder.indexOf(options.maxRarity) : rarityOrder.indexOf('epic');

  return withPlayerLock(playerId, async (tx) => {
    await ensurePlayerVariantStateTx(tx, playerId);
    const ownedRows = await tx
      .select({
        fishId: schema.playerVariantFish.fishId,
        variantType: schema.playerVariantFish.variantType,
        quantity: schema.playerVariantFish.quantity,
        totalCaught: schema.playerVariantFish.totalCaught,
        bestTrophyTier: schema.playerVariantFish.bestTrophyTier,
        isLocked: schema.playerVariantFish.isLocked,
        rarity: schema.fish.rarity,
        fishName: schema.fish.name,
      })
      .from(schema.playerVariantFish)
      .innerJoin(schema.fish, eq(schema.fish.id, schema.playerVariantFish.fishId))
      .where(eq(schema.playerVariantFish.playerId, playerId));

    const grandSlamSet = computeFourHueGrandSlamFishIds(ownedRows);
    let extractedCount = 0;
    let gleamGained = 0;
    const updates: Array<{ fishId: string; variantType: string; keepQty: number; extractQty: number }> = [];

    for (const row of ownedRows) {
      if (row.isLocked) continue;
      const qty = Number(row.quantity ?? 0);
      if (qty <= 1) continue; // ALWAYS keep at least 1 specimen!
      if (options.fishId && row.fishId !== options.fishId) continue;
      if (options.variantType && row.variantType !== options.variantType) continue;
      if (!options.fishId && maxRarityIdx >= 0) {
        const rIdx = rarityOrder.indexOf(row.rarity);
        if (rIdx > maxRarityIdx) continue;
      }
      const extractQty = qty - 1;
      extractedCount += extractQty;
      gleamGained += extractQty * gleamPerVariantFish(row.rarity, row.bestTrophyTier, grandSlamSet.has(row.fishId));
      updates.push({ fishId: row.fishId, variantType: row.variantType, keepQty: 1, extractQty });
    }

    if (extractedCount <= 0) {
      throw new AppError('INVALID_ACTION', '没有可提炼的多余未锁定异色标本（每种标本至少保留 1 条）。', 400);
    }

    for (const u of updates) {
      await tx.update(schema.playerVariantFish)
        .set({ quantity: u.keepQty })
        .where(and(
          eq(schema.playerVariantFish.playerId, playerId),
          eq(schema.playerVariantFish.fishId, u.fishId),
          eq(schema.playerVariantFish.variantType, u.variantType),
        ));
    }

    const [updatedState] = await tx.update(schema.playerVariantState)
      .set({
        phantomGleam: sql`${schema.playerVariantState.phantomGleam} + ${gleamGained}`,
        updatedAt: new Date(),
      })
      .where(eq(schema.playerVariantState.playerId, playerId))
      .returning();

    return {
      extractedCount,
      gleamGained,
      phantomGleam: Number(updatedState?.phantomGleam ?? 0),
      affectedEntries: updates.length,
    };
  });
}

export async function craftVariantElixir(playerId: string, variantType: VariantTypeId, batches = 1) {
  await ensurePhantomTideTables();
  if (!isValidVariantType(variantType)) {
    throw new AppError('INVALID_INPUT', '无效的变异系别。', 400);
  }
  const safeBatches = Math.max(1, Math.min(20, Math.floor(Number(batches) || 1)));
  const totalCost = safeBatches * VARIANT_ELIXIR_GLEAM_COST;
  const chargesAdded = safeBatches * VARIANT_ELIXIR_BATCH_CHARGES;

  return withPlayerLock(playerId, async (tx) => {
    const state = await ensurePlayerVariantStateTx(tx, playerId);
    const currentGleam = Number(state.phantomGleam ?? 0);
    if (currentGleam < totalCost) {
      throw new AppError('INSUFFICIENT_RESOURCES', `幻潮微光不足，需要 ${totalCost} 份（当前 ${currentGleam}）。`, 400);
    }
    const existingCharges = Number(state.elixirCharges ?? 0);
    if (existingCharges > 0 && state.elixirVariantType && state.elixirVariantType !== variantType) {
      throw new AppError(
        'ELIXIR_CONFLICT',
        `当前仍有 ${existingCharges} 层「${VARIANT_TYPE_MAP.get(state.elixirVariantType as VariantTypeId)?.shortName ?? state.elixirVariantType}」诱发露生效中，请消耗完后再切换其他系别。`,
        400,
      );
    }
    const nextCharges = existingCharges + chargesAdded;
    const [updated] = await tx.update(schema.playerVariantState)
      .set({
        phantomGleam: currentGleam - totalCost,
        elixirCharges: nextCharges,
        elixirVariantType: variantType,
        updatedAt: new Date(),
      })
      .where(eq(schema.playerVariantState.playerId, playerId))
      .returning();

    return {
      variantType,
      chargesAdded,
      elixirCharges: Number(updated?.elixirCharges ?? nextCharges),
      phantomGleam: Number(updated?.phantomGleam ?? 0),
    };
  });
}

export async function claimVariantMilestone(playerId: string, milestoneId: string) {
  await ensurePhantomTideTables();
  const comboDef = VARIANT_MILESTONE_MAP.get(milestoneId);
  const grandSlamDef = comboDef ? null : VARIANT_GRAND_SLAM_MILESTONE_MAP.get(milestoneId);
  const def = comboDef ?? grandSlamDef;
  if (!def) {
    throw new AppError('NOT_FOUND', '不存在该异色图鉴里程碑。', 404);
  }

  return withPlayerLock(playerId, async (tx) => {
    const state = await ensurePlayerVariantStateTx(tx, playerId);
    const claimed = Array.isArray(state.claimedMilestones) ? [...state.claimedMilestones] : [];
    if (claimed.includes(milestoneId)) {
      throw new AppError('ALREADY_CLAIMED', '该里程碑奖励已经领取过了。', 400);
    }
    if (comboDef) {
      const combos = Number(state.totalDiscoveredCombos ?? 0);
      if (combos < comboDef.requiredCombos) {
        throw new AppError('NOT_ELIGIBLE', `需要点亮 ${comboDef.requiredCombos} 条异色鱼获（当前 ${combos} 条）。`, 400);
      }
    } else if (grandSlamDef) {
      const grandSlamSet = await loadPlayerGrandSlamFishIds(playerId, tx);
      if (grandSlamSet.size < grandSlamDef.requiredGrandSlams) {
        throw new AppError(
          'NOT_ELIGIBLE',
          `需要累计达成 ${grandSlamDef.requiredGrandSlams} 种鱼类四色大满贯（当前 ${grandSlamSet.size} 种）。`,
          400,
        );
      }
    }

    claimed.push(milestoneId);
    const addGleam = def.rewards.phantomGleam ?? 0;
    const addElixir = def.rewards.elixirCharges ?? 0;

    await tx.update(schema.playerVariantState)
      .set({
        claimedMilestones: claimed,
        phantomGleam: sql`${schema.playerVariantState.phantomGleam} + ${addGleam}`,
        elixirCharges: sql`${schema.playerVariantState.elixirCharges} + ${addElixir}`,
        elixirVariantType: addElixir > 0 && !state.elixirVariantType ? 'starlight' : state.elixirVariantType,
        updatedAt: new Date(),
      })
      .where(eq(schema.playerVariantState.playerId, playerId));

    if ((def.rewards.normalEggs ?? 0) > 0 || (def.rewards.rareEggs ?? 0) > 0) {
      await tx.insert(schema.playerSpiritState)
        .values({
          playerId,
          normalEggs: def.rewards.normalEggs ?? 0,
          rareEggs: def.rewards.rareEggs ?? 0,
        })
        .onConflictDoUpdate({
          target: schema.playerSpiritState.playerId,
          set: {
            normalEggs: sql`${schema.playerSpiritState.normalEggs} + ${def.rewards.normalEggs ?? 0}`,
            rareEggs: sql`${schema.playerSpiritState.rareEggs} + ${def.rewards.rareEggs ?? 0}`,
            updatedAt: new Date(),
          },
        });
    }

    if (def.rewards.titleId) {
      await grantPlayerSpecialTitleTx(tx, playerId, def.rewards.titleId);
    }
    if (comboDef?.rewards.avatarFrameId) {
      await unlockPlayerAvatarFrameTx(tx, playerId, comboDef.rewards.avatarFrameId);
    }

    return {
      milestoneId,
      label: def.label,
      summary: def.summary,
      rewards: def.rewards,
    };
  });
}

export async function getPlayerVariantFishpedia(
  playerId: string,
  filters: {
    biomeId?: string;
    rarity?: string;
    variantType?: string;
    onlyOwned?: boolean;
    onlyExtractable?: boolean;
    onlyGrandSlam?: boolean;
    search?: string;
    page?: number;
    pageSize?: number;
  },
) {
  await ensurePhantomTideTables();
  const [stateRow, allBiomes, allFish, ownedRows] = await Promise.all([
    db.select().from(schema.playerVariantState).where(eq(schema.playerVariantState.playerId, playerId)),
    db.select().from(schema.biomes).orderBy(schema.biomes.orderIndex),
    db.select().from(schema.fish),
    db.select().from(schema.playerVariantFish).where(eq(schema.playerVariantFish.playerId, playerId)),
  ]);

  const biomeMap = new Map(allBiomes.map((b) => [b.id, b]));
  const ownedByFish = new Map<string, Map<VariantTypeId, typeof schema.playerVariantFish.$inferSelect>>();
  const biomeProgress = new Map<string, { biomeId: string; biomeName: string; totalCombos: number; discoveredCombos: number; totalSpecies: number; discoveredSpecies: number; grandSlamSpecies: number }>();

  for (const b of allBiomes) {
    biomeProgress.set(b.id, {
      biomeId: b.id,
      biomeName: b.name,
      totalCombos: 0,
      discoveredCombos: 0,
      totalSpecies: 0,
      discoveredSpecies: 0,
      grandSlamSpecies: 0,
    });
  }

  for (const r of ownedRows) {
    if (!isValidVariantType(r.variantType)) continue;
    let m = ownedByFish.get(r.fishId);
    if (!m) {
      m = new Map();
      ownedByFish.set(r.fishId, m);
    }
    m.set(r.variantType, r);
  }

  let totalExtractableQty = 0;
  let totalExtractableGleam = 0;
  let trophyCrownCombos = 0;
  let grandSlamCount = 0;
  const rarityOrder = ['common', 'uncommon', 'fine', 'rare', 'epic', 'legendary', 'mythic', 'exotic', 'arcane'];

  const items: Array<{
    fishId: string;
    fishName: string;
    biomeId: string;
    biomeName: string;
    rarity: string;
    imagePath: string;
    discoveredCount: number;
    isFourHueGrandSlam: boolean;
    extractableQty: number;
    variants: Array<{
      variantType: VariantTypeId;
      discovered: boolean;
      quantity: number;
      totalCaught: number;
      bestWeightGrams: number;
      bestTrophyTier: TrophyTier;
      isLocked: boolean;
      gleamEach: number;
    }>;
  }> = [];

  const searchLower = (filters.search || '').trim().toLowerCase();

  for (const f of allFish) {
    const bp = biomeProgress.get(f.biomeId);
    const ownedMap = ownedByFish.get(f.id);
    if (bp) {
      bp.totalSpecies += 1;
      bp.totalCombos += VARIANT_TYPES.length;
    }

    let discoveredCount = 0;
    for (const vt of VARIANT_TYPES) {
      const rec = ownedMap?.get(vt.id);
      if (rec && Number(rec.totalCaught ?? 0) > 0) discoveredCount += 1;
    }
    const isFourHueGrandSlam = discoveredCount >= VARIANT_TYPES.length;
    if (isFourHueGrandSlam) {
      grandSlamCount += 1;
      if (bp) bp.grandSlamSpecies += 1;
    }

    let fishExtractableQty = 0;
    const variantCells = VARIANT_TYPES.map((vt) => {
      const rec = ownedMap?.get(vt.id);
      const discovered = Boolean(rec && Number(rec.totalCaught ?? 0) > 0);
      const qty = Number(rec?.quantity ?? 0);
      const locked = Boolean(rec?.isLocked);
      const bestTrophyTier = normalizeTrophyTier(rec?.bestTrophyTier);
      const gleamEach = gleamPerVariantFish(f.rarity, bestTrophyTier, isFourHueGrandSlam);
      if (discovered) {
        if (bestTrophyTier === 'trophy' || bestTrophyTier === 'legendary_trophy') {
          trophyCrownCombos += 1;
        }
      }
      if (!locked && qty > 1) {
        fishExtractableQty += qty - 1;
        totalExtractableQty += qty - 1;
        totalExtractableGleam += (qty - 1) * gleamEach;
      }
      return {
        variantType: vt.id,
        discovered,
        quantity: qty,
        totalCaught: Number(rec?.totalCaught ?? 0),
        bestWeightGrams: Number(rec?.bestWeightGrams ?? 0),
        bestTrophyTier,
        isLocked: locked,
        gleamEach,
      };
    });

    if (bp && discoveredCount > 0) {
      bp.discoveredSpecies += 1;
      bp.discoveredCombos += discoveredCount;
    }

    if (filters.biomeId && filters.biomeId !== 'all' && f.biomeId !== filters.biomeId) continue;
    if (filters.rarity && filters.rarity !== 'all' && f.rarity !== filters.rarity) continue;
    if (filters.onlyGrandSlam && !isFourHueGrandSlam) continue;
    if (searchLower && !f.name.toLowerCase().includes(searchLower)) continue;
    if (filters.variantType && isValidVariantType(filters.variantType)) {
      const cell = variantCells.find((c) => c.variantType === filters.variantType);
      if (filters.onlyOwned && !cell?.discovered) continue;
      if (filters.onlyExtractable && (!cell || cell.isLocked || cell.quantity <= 1)) continue;
    } else {
      if (filters.onlyOwned && discoveredCount === 0) continue;
      if (filters.onlyExtractable && fishExtractableQty === 0) continue;
    }

    items.push({
      fishId: f.id,
      fishName: f.name,
      biomeId: f.biomeId,
      biomeName: biomeMap.get(f.biomeId)?.name ?? f.biomeId,
      rarity: f.rarity,
      imagePath: f.imagePath,
      discoveredCount,
      isFourHueGrandSlam,
      extractableQty: fishExtractableQty,
      variants: variantCells,
    });
  }

  items.sort((a, b) => {
    if (b.discoveredCount !== a.discoveredCount) return b.discoveredCount - a.discoveredCount;
    const ra = rarityOrder.indexOf(a.rarity);
    const rb = rarityOrder.indexOf(b.rarity);
    if (rb !== ra) return rb - ra;
    return a.fishId.localeCompare(b.fishId);
  });

  const pageSize = Math.max(12, Math.min(80, Number(filters.pageSize) || 36));
  const totalItems = items.length;
  const totalPages = Math.max(1, Math.ceil(totalItems / pageSize));
  const page = Math.max(1, Math.min(totalPages, Number(filters.page) || 1));
  const paged = items.slice((page - 1) * pageSize, page * pageSize);

  const st = stateRow[0];
  const discoveredCombos = Number(st?.totalDiscoveredCombos ?? 0);
  const claimedSet = new Set<string>(Array.isArray(st?.claimedMilestones) ? st.claimedMilestones : []);

  return {
    summary: {
      discoveredCombos,
      totalPossibleCombos: allFish.length * VARIANT_TYPES.length,
      discoveredSpecies: Number(st?.totalDiscoveredSpecies ?? 0),
      totalSpecies: allFish.length,
      grandSlamCount,
      phantomGleam: Number(st?.phantomGleam ?? 0),
      dryCasts: Number(st?.dryCasts ?? 0),
      hardPity: computeEffectiveVariantHardPity(discoveredCombos),
      pityReductionPct: computeVariantPityReductionPct(discoveredCombos),
      elixirCharges: Number(st?.elixirCharges ?? 0),
      elixirVariantType: (st?.elixirVariantType as VariantTypeId | null) ?? null,
      totalExtractableQty,
      totalExtractableGleam,
      trophyCrownCombos,
      bonuses: computeVariantFishpediaBonuses(discoveredCombos, grandSlamCount),
    },
    variantTypes: VARIANT_TYPES,
    biomeProgress: Array.from(biomeProgress.values()),
    milestones: VARIANT_MILESTONES.map((m) => ({
      ...m,
      claimed: claimedSet.has(m.id),
      canClaim: discoveredCombos >= m.requiredCombos && !claimedSet.has(m.id),
    })),
    grandSlamMilestones: VARIANT_GRAND_SLAM_MILESTONES.map((m) => ({
      ...m,
      claimed: claimedSet.has(m.id),
      canClaim: grandSlamCount >= m.requiredGrandSlams && !claimedSet.has(m.id),
    })),
    pagination: { page, pageSize, totalItems, totalPages },
    items: paged,
  };
}

export async function getRecentVariantFeed(limit = 30) {
  await ensurePhantomTideTables();
  const safeLimit = Math.max(5, Math.min(60, Math.floor(limit)));
  const rows = await db
    .select({
      playerId: schema.playerVariantFish.playerId,
      fishId: schema.playerVariantFish.fishId,
      variantType: schema.playerVariantFish.variantType,
      bestWeightGrams: schema.playerVariantFish.bestWeightGrams,
      bestTrophyTier: schema.playerVariantFish.bestTrophyTier,
      lastCaughtAt: schema.playerVariantFish.lastCaughtAt,
      fishName: schema.fish.name,
      rarity: schema.fish.rarity,
      biomeId: schema.fish.biomeId,
      imagePath: schema.fish.imagePath,
      biomeName: schema.biomes.name,
      nickname: schema.players.nickname,
      publicId: schema.players.publicId,
      level: schema.players.level,
      avatarId: schema.players.avatarId,
    })
    .from(schema.playerVariantFish)
    .innerJoin(schema.fish, eq(schema.fish.id, schema.playerVariantFish.fishId))
    .innerJoin(schema.biomes, eq(schema.biomes.id, schema.fish.biomeId))
    .innerJoin(schema.players, eq(schema.players.id, schema.playerVariantFish.playerId))
    .where(sql`${schema.fish.rarity} IN ('legendary', 'mythic', 'exotic', 'arcane') OR ${schema.playerVariantFish.bestTrophyTier} = 'legendary_trophy'`)
    .orderBy(desc(schema.playerVariantFish.lastCaughtAt))
    .limit(safeLimit);

  const playerIds = rows.map((r) => r.playerId);
  const [reincMap, frameMap, titleMap] = await Promise.all([
    loadReincarnationRoundMap(playerIds),
    loadEquippedAvatarFrameMap(playerIds),
    loadEquippedTitleMap(playerIds),
  ]);

  return rows.map((r) => {
    const vDef = VARIANT_TYPE_MAP.get(r.variantType as VariantTypeId);
    return {
      fishId: r.fishId,
      fishName: r.fishName,
      rarity: r.rarity,
      biomeId: r.biomeId,
      biomeName: r.biomeName,
      imagePath: r.imagePath,
      variantType: r.variantType,
      variantName: vDef?.shortName ?? r.variantType,
      accentColor: vDef?.accentColor ?? '#38bdf8',
      bestWeightGrams: r.bestWeightGrams,
      bestTrophyTier: normalizeTrophyTier(r.bestTrophyTier),
      caughtAt: r.lastCaughtAt.toISOString(),
      player: {
        publicId: r.publicId,
        nickname: r.nickname,
        level: r.level,
        reincarnationRound: reincMap.get(r.playerId) ?? 0,
        avatar: resolveAvatarInfo(r.avatarId, null, frameMap.get(r.playerId) ?? null),
        equippedTitle: titleMap.get(r.playerId) ?? null,
      },
    };
  });
}
