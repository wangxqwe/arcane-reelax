import { and, desc, eq, inArray, sql } from 'drizzle-orm';
import { db } from '../db/client.js';
import * as schema from '../db/schema.js';
import { AppError } from '../util/errors.js';
import { withPlayerLock } from './playerLock.js';
import {
  computeFourHueGrandSlamFishIds,
  ensurePhantomTideTables,
  higherTrophyTier,
  isValidVariantType,
  normalizeTrophyTier,
  TROPHY_TIER_RANK,
  VARIANT_TYPE_MAP,
  VARIANT_TYPES,
  type VariantTypeId,
} from './variantFish.js';
import {
  chinaDateString,
  SEA_SPIRIT_SPECIES_MAP,
  type SpiritTier,
} from './seaSpirits.js';
import {
  ensureTrophyFishTables,
  TROPHY_TIER_LABELS,
  type TrophyTier,
} from './trophyFish.js';
import { VOID_RIFT_FISH_MAP } from './voidRift.js';
import { loadPlayerSpecialBaitState, savePlayerSpecialBaitState } from './specialBait.js';
import {
  loadEquippedAvatarFrameMap,
  unlockPlayerAvatarFrameTx,
  type AvatarFrameId,
} from './avatarFrames.js';
import {
  AQUARIUM_CANONICAL_TITLES,
  grantPlayerSpecialTitleTx,
  loadEquippedTitleMap,
} from './titles.js';
import { loadReincarnationRoundMap } from './reincarnationDisplay.js';
import { resolveAvatarInfo } from './customAvatar.js';
import { loadLeaderboardExcluded } from './leaderboardExclusion.js';

export type AquariumThemeId =
  | 'coral_sunlight'
  | 'starlight_sanctuary'
  | 'glaze_rainforest'
  | 'gilded_palace'
  | 'ember_abyss'
  | 'void_starfield';

export interface AquariumThemeDefinition {
  id: AquariumThemeId;
  name: string;
  tagline: string;
  matchHint: string;
  pearlCost: number;
  accentColor: string;
  defaultUnlocked: boolean;
}

export const AQUARIUM_THEMES: readonly AquariumThemeDefinition[] = [
  {
    id: 'coral_sunlight',
    name: '浅海珊瑚庭',
    tagline: '碧蓝阳光穿透珊瑚浅湾，气泡与微光缓缓升腾。',
    matchHint: '浅海 1–5 号海域鱼类或普通系观赏鱼生态分 +15%',
    pearlCost: 0,
    accentColor: '#38bdf8',
    defaultUnlocked: true,
  },
  {
    id: 'starlight_sanctuary',
    name: '星汐镜渊',
    tagline: '深邃星海映出极光幕帘，星尘随潮汐轻舞。',
    matchHint: '星辉异色标本或 13–15 号星海/时镜海域鱼类生态分 +15%',
    pearlCost: 200,
    accentColor: '#60a5fa',
    defaultUnlocked: false,
  },
  {
    id: 'glaze_rainforest',
    name: '琉璃雾苑',
    tagline: '暮紫青翠水雾凝结晶透光晕，水母与灯鱼如梦游弋。',
    matchHint: '琉璃异色标本或水母/灯鱼/雨雾海域(6–10)鱼类生态分 +15%',
    pearlCost: 350,
    accentColor: '#e879f9',
    defaultUnlocked: false,
  },
  {
    id: 'gilded_palace',
    name: '古潮沉金殿',
    tagline: '沉没遗迹金柱洒落暖琥珀光束，专属于巨物与古潮珍鳞。',
    matchHint: '古潮异色标本或任意巨物/传奇巨物生态分 +15%',
    pearlCost: 500,
    accentColor: '#f59e0b',
    defaultUnlocked: false,
  },
  {
    id: 'ember_abyss',
    name: '永烬熔海窟',
    tagline: '曜黑海底涌动熔金热流，炽焰余烬在深水中明灭。',
    matchHint: '熔岩海域(8/12/16)或神话/奇异/奥秘珍鱼生态分 +15%',
    pearlCost: 750,
    accentColor: '#fb7185',
    defaultUnlocked: false,
  },
  {
    id: 'void_starfield',
    name: '虚空万界穹',
    tagline: '深紫星云与裂隙星环交错，镇守最稀有的虚空异兽与蚀影标本。',
    matchHint: '蚀影异色标本或虚空裂隙异兽生态分 +15%',
    pearlCost: 1200,
    accentColor: '#a855f7',
    defaultUnlocked: false,
  },
] as const;

export const AQUARIUM_THEME_MAP = new Map<AquariumThemeId, AquariumThemeDefinition>(
  AQUARIUM_THEMES.map((t) => [t.id, t]),
);

export function isValidAquariumThemeId(value: unknown): value is AquariumThemeId {
  return typeof value === 'string' && AQUARIUM_THEME_MAP.has(value as AquariumThemeId);
}

export const AQUARIUM_RARITY_BASE_SCORE: Record<string, number> = {
  common: 10,
  uncommon: 18,
  fine: 30,
  rare: 50,
  epic: 85,
  legendary: 150,
  mythic: 260,
  exotic: 420,
  arcane: 700,
};

export const AQUARIUM_SOURCE_MULT: Record<'normal' | 'variant' | 'rift', number> = {
  normal: 1.0,
  variant: 1.8,
  rift: 2.1,
};

export const AQUARIUM_TROPHY_MULT: Record<TrophyTier, number> = {
  normal: 1.0,
  plump: 1.25,
  trophy: 2.0,
  legendary_trophy: 3.5,
};

export const AQUARIUM_TROPHY_VISUAL_SCALE: Record<TrophyTier, number> = {
  normal: 1.0,
  plump: 1.12,
  trophy: 1.30,
  legendary_trophy: 1.48,
};

/** Per-fish base direct bonuses (%) determined by fish quality/rarity */
export interface AquariumFishBonusStats {
  xpPct: number;
  goldPct: number;
  treasurePct: number;
  highRarityPct: number;
  weightPct: number;
  trophyRatePct: number;
  variantRatePct: number;
}

export const AQUARIUM_RARITY_BASE_BONUSES: Record<string, AquariumFishBonusStats> = {
  common:    { xpPct: 0.08, goldPct: 0.08, treasurePct: 0.00, highRarityPct: 0.00, weightPct: 0.05, trophyRatePct: 0.08, variantRatePct: 0.00 },
  uncommon:  { xpPct: 0.14, goldPct: 0.14, treasurePct: 0.05, highRarityPct: 0.00, weightPct: 0.08, trophyRatePct: 0.12, variantRatePct: 0.05 },
  fine:      { xpPct: 0.22, goldPct: 0.22, treasurePct: 0.10, highRarityPct: 0.00, weightPct: 0.12, trophyRatePct: 0.18, variantRatePct: 0.10 },
  rare:      { xpPct: 0.32, goldPct: 0.32, treasurePct: 0.18, highRarityPct: 0.06, weightPct: 0.18, trophyRatePct: 0.28, variantRatePct: 0.18 },
  epic:      { xpPct: 0.46, goldPct: 0.46, treasurePct: 0.28, highRarityPct: 0.12, weightPct: 0.25, trophyRatePct: 0.40, variantRatePct: 0.28 },
  legendary: { xpPct: 0.68, goldPct: 0.68, treasurePct: 0.42, highRarityPct: 0.20, weightPct: 0.36, trophyRatePct: 0.60, variantRatePct: 0.45 },
  mythic:    { xpPct: 0.95, goldPct: 0.95, treasurePct: 0.60, highRarityPct: 0.32, weightPct: 0.50, trophyRatePct: 0.85, variantRatePct: 0.68 },
  exotic:    { xpPct: 1.28, goldPct: 1.28, treasurePct: 0.80, highRarityPct: 0.46, weightPct: 0.68, trophyRatePct: 1.15, variantRatePct: 0.95 },
  arcane:    { xpPct: 1.68, goldPct: 1.68, treasurePct: 1.05, highRarityPct: 0.62, weightPct: 0.88, trophyRatePct: 1.50, variantRatePct: 1.25 },
};

export const AQUARIUM_BONUS_SOURCE_MULT: Record<'normal' | 'variant' | 'rift', number> = {
  normal: 1.0,
  variant: 1.22,
  rift: 1.28,
};

export const AQUARIUM_BONUS_TROPHY_MULT: Record<TrophyTier, number> = {
  normal: 1.0,
  plump: 1.10,
  trophy: 1.30,
  legendary_trophy: 1.60,
};

export const AQUARIUM_GRAND_SLAM_SCORE_MULT = 1.25;
export const AQUARIUM_GRAND_SLAM_BONUS_MULT = 1.15;

/** Global anti-inflation ceilings across all unlocked tanks (up to 3 tanks / 36 fish) */
export const AQUARIUM_BONUS_CAPS = {
  xpBonusPct: 100,
  goldBonusPct: 100,
  treasureBonusPct: 60,
  highRarityBonusPct: 35,
  weightBonusPct: 50,
  trophyRateBonusPct: 80,
  variantRateBonusPct: 80,
} as const;

export interface AquariumHallTierDef {
  level: number;
  name: string;
  requiredScore: number;
  offlineNote: string;
}

export const AQUARIUM_HALL_TIERS: readonly AquariumHallTierDef[] = [
  { level: 1, name: '珊瑚微潭', requiredScore: 300, offlineNote: '海馆挂机产出基础海韵珠华与幻潮微光' },
  { level: 2, name: '星汐展厅', requiredScore: 1200, offlineNote: '每 4 小时额外凝聚海灵露 ×2' },
  { level: 3, name: '琉璃水阁', requiredScore: 3500, offlineNote: '每 4 小时额外凝聚海灵露 ×3 · 可扩建 3 号缸' },
  { level: 4, name: '古潮海殿', requiredScore: 8000, offlineNote: '每 4 小时额外凝聚海灵露 ×4' },
  { level: 5, name: '深渊巨馆', requiredScore: 16000, offlineNote: '每 4 小时额外凝聚海灵露 ×6' },
  { level: 6, name: '万海奥秘宫', requiredScore: 30000, offlineNote: '满阶荣誉殿堂 · 解锁终极称号里程碑' },
] as const;

export interface AquariumHallTierSummary {
  totalEcologyScore: number;
  level: number;
  name: string;
  nextLevelRequiredScore: number | null;
  tiers: Array<AquariumHallTierDef & { unlocked: boolean }>;
}

/** Live fishing buffs directly driven by the quality & weight of fish displayed inside the Aquarium */
export interface AquariumActiveBonusesSummary {
  xpBonusPct: number;
  goldBonusPct: number;
  treasureBonusPct: number;
  highRarityBonusPct: number;
  weightBonusPct: number;
  trophyRateBonusPct: number;
  variantRateBonusPct: number;
  xpMult: number;
  goldMult: number;
  treasureMult: number;
  highRarityMult: number;
  weightMult: number;
  trophyRateMult: number;
  variantRateMult: number;
  displayedFishCount: number;
  totalWeightGrams: number;
  hallLevel: number;
  hallName: string;
  totalEcologyScore: number;
  caps: typeof AQUARIUM_BONUS_CAPS;
}

export type AquariumHallBuffSummary = AquariumActiveBonusesSummary;

export const AQUARIUM_TANK_UNLOCK_COSTS: Record<number, { pearlCost: number; requiredScore: number; defaultName: string }> = {
  2: { pearlCost: 400, requiredScore: 600, defaultName: '星潮副缸' },
  3: { pearlCost: 1200, requiredScore: 3000, defaultName: '秘渊典藏缸' },
};

export const AQUARIUM_CAPACITY_UPGRADES: Record<number, { nextCapacity: number; pearlCost: number }> = {
  6: { nextCapacity: 8, pearlCost: 250 },
  8: { nextCapacity: 10, pearlCost: 600 },
  10: { nextCapacity: 12, pearlCost: 1200 },
};

export interface AquariumShopItemDef {
  id: string;
  name: string;
  description: string;
  pearlCost: number;
  weeklyLimit: number;
  reward: {
    normalEggs?: number;
    rareEggs?: number;
    spiritDew?: number;
    phantomGleam?: number;
    giantBait?: number;
  };
}

export const AQUARIUM_SHOP_ITEMS: readonly AquariumShopItemDef[] = [
  {
    id: 'spirit_dew_pack',
    name: '海灵露礼瓶 ×10',
    description: '海馆凝结的纯净海灵露，助力随行与镇馆海灵突破。',
    pearlCost: 180,
    weeklyLimit: 5,
    reward: { spiritDew: 10 },
  },
  {
    id: 'gleam_pack',
    name: '幻潮微光结晶 ×100',
    description: '可直接用于调配定向幻潮引诱剂或重塑海灵词条。',
    pearlCost: 200,
    weeklyLimit: 5,
    reward: { phantomGleam: 100 },
  },
  {
    id: 'giant_bait_pack',
    name: '巨物诱饵补给 ×15',
    description: '鱼体重 +12%、巨物与传奇巨物概率翻倍，专攻馆藏皇冠巨物。',
    pearlCost: 220,
    weeklyLimit: 5,
    reward: { giantBait: 15 },
  },
  {
    id: 'tide_egg',
    name: '潮汐灵蛋 ×1',
    description: '在海灵殿孵化任意核心海灵，有概率诞生闪光形态。',
    pearlCost: 350,
    weeklyLimit: 3,
    reward: { normalEggs: 1 },
  },
  {
    id: 'astral_egg',
    name: '星海灵蛋 ×1',
    description: '高阶星海灵蛋，传说海灵孵化率大幅提升。',
    pearlCost: 1400,
    weeklyLimit: 1,
    reward: { rareEggs: 1 },
  },
] as const;

export interface AquariumMilestoneDef {
  id: string;
  requiredScore: number;
  label: string;
  summary: string;
  rewards: {
    pearlEssence?: number;
    normalEggs?: number;
    rareEggs?: number;
    titleId?: string;
    avatarFrameId?: Exclude<AvatarFrameId, 'rift_sovereign'>;
  };
}

export const AQUARIUM_MILESTONES: readonly AquariumMilestoneDef[] = [
  {
    id: 'aq_m_300',
    requiredScore: 300,
    label: '初开海馆 · 300 分',
    summary: '海韵珠华 ×180 + 潮汐灵蛋 ×1',
    rewards: { pearlEssence: 180, normalEggs: 1 },
  },
  {
    id: 'aq_m_1500',
    requiredScore: 1500,
    label: '珊瑚名邸 · 1,500 分',
    summary: '海韵珠华 ×350 + 潮汐灵蛋 ×1',
    rewards: { pearlEssence: 350, normalEggs: 1 },
  },
  {
    id: 'aq_m_5000',
    requiredScore: 5000,
    label: '幻潮秘殿 · 5,000 分',
    summary: '专属称号「星海馆长」+ 海韵珠华 ×600',
    rewards: { pearlEssence: 600, titleId: 'aquarium_curator' },
  },
  {
    id: 'aq_m_15000',
    requiredScore: 15000,
    label: '巨鲸星宫 · 15,000 分',
    summary: '动态头像框「琉璃海镜环」+ 星海灵蛋 ×1',
    rewards: { rareEggs: 1, avatarFrameId: 'aquarium_glass' },
  },
  {
    id: 'aq_m_30000',
    requiredScore: 30000,
    label: '万海馆主 · 30,000 分',
    summary: '终极称号「万海秘境之主」+ 星海灵蛋 ×1 + 海韵珠华 ×1,200',
    rewards: { pearlEssence: 1200, rareEggs: 1, titleId: 'aquarium_sovereign' },
  },
] as const;

export const AQUARIUM_MAX_HARVEST_HOURS = 24;
export const AQUARIUM_DAILY_VISIT_LIKE_LIMIT = 5;
export const AQUARIUM_LIKE_VISITOR_PEARL = 25;
export const AQUARIUM_LIKE_VISITOR_GLEAM = 15;
export const AQUARIUM_LIKE_HOST_PEARL = 15;

export function aquariumEntryKey(entry: { source: string; fishId: string; variantType?: string | null }): string {
  return `${entry.source}:${entry.fishId}:${entry.source === 'variant' ? (entry.variantType || '') : ''}`;
}

export function doesFishMatchAquariumTheme(
  fish: {
    biomeId: string;
    rarity: string;
    name: string;
    source: 'normal' | 'variant' | 'rift';
    variantType: VariantTypeId | null;
    trophyTier: TrophyTier;
    isFourHueGrandSlam?: boolean;
  },
  themeId: AquariumThemeId,
): boolean {
  const isGrandSlamVariant = fish.source === 'variant' && Boolean(fish.isFourHueGrandSlam);
  switch (themeId) {
    case 'coral_sunlight':
      return ['b_001', 'b_002', 'b_003', 'b_004', 'b_005'].includes(fish.biomeId);
    case 'starlight_sanctuary':
      return isGrandSlamVariant || fish.variantType === 'starlight' || ['b_013', 'b_014', 'b_015'].includes(fish.biomeId);
    case 'glaze_rainforest':
      return (
        isGrandSlamVariant ||
        fish.variantType === 'glaze' ||
        fish.name.includes('水母') ||
        fish.name.includes('灯') ||
        ['b_006', 'b_007', 'b_009', 'b_010'].includes(fish.biomeId)
      );
    case 'gilded_palace':
      return (
        isGrandSlamVariant ||
        fish.variantType === 'gilded_tide' ||
        fish.trophyTier === 'trophy' ||
        fish.trophyTier === 'legendary_trophy'
      );
    case 'ember_abyss':
      return (
        ['b_008', 'b_012', 'b_016'].includes(fish.biomeId) ||
        ['mythic', 'exotic', 'arcane'].includes(fish.rarity)
      );
    case 'void_starfield':
      return isGrandSlamVariant || fish.variantType === 'abyss_shade' || fish.source === 'rift';
    default:
      return false;
  }
}

function round2(n: number): number {
  return Math.round((Number(n) || 0) * 100) / 100;
}

function round1(n: number): number {
  return Math.round((Number(n) || 0) * 10) / 10;
}

/**
 * Continuous weight multiplier driven directly by the fish's actual best weight (kg) + Trophy Crown tier.
 * Heavier fish always grant higher bonuses (even within the same species/tier).
 */
export function computeFishWeightBonusMultiplier(weightGrams: number, trophyTier: TrophyTier): {
  weightKg: number;
  kgFactor: number;
  trophyFactor: number;
  totalMult: number;
} {
  const weightKg = Math.max(0, Number(weightGrams || 0)) / 1000;
  const kgFactor = 1 + Math.min(1.5, Math.log10(1 + weightKg) * 0.36);
  const trophyFactor = AQUARIUM_BONUS_TROPHY_MULT[normalizeTrophyTier(trophyTier)] ?? 1.0;
  return {
    weightKg: round2(weightKg),
    kgFactor: round2(kgFactor),
    trophyFactor,
    totalMult: round2(kgFactor * trophyFactor),
  };
}

/** Compute direct fishing stat bonuses (%) contributed by a single fish based on its quality & weight */
export function computeAquariumFishBonuses(params: {
  rarity: string;
  weightGrams: number;
  source: 'normal' | 'variant' | 'rift';
  trophyTier: TrophyTier;
  themeMatch: boolean;
  isFourHueGrandSlam?: boolean;
}): AquariumFishBonusStats & { weightMultiplier: number } {
  const base = AQUARIUM_RARITY_BASE_BONUSES[params.rarity] ?? AQUARIUM_RARITY_BASE_BONUSES.common!;
  const size = computeFishWeightBonusMultiplier(params.weightGrams, params.trophyTier);
  const sourceMult = AQUARIUM_BONUS_SOURCE_MULT[params.source] ?? 1.0;
  const themeMult = params.themeMatch ? 1.1 : 1.0;
  const grandSlamMult = params.source === 'variant' && params.isFourHueGrandSlam ? AQUARIUM_GRAND_SLAM_BONUS_MULT : 1.0;
  const mult = size.totalMult * sourceMult * themeMult * grandSlamMult;

  return {
    xpPct: round2(base.xpPct * mult),
    goldPct: round2(base.goldPct * mult),
    treasurePct: round2(base.treasurePct * mult),
    highRarityPct: round2(base.highRarityPct * mult),
    weightPct: round2(base.weightPct * mult),
    trophyRatePct: round2(base.trophyRatePct * mult),
    variantRatePct: round2(base.variantRatePct * mult),
    weightMultiplier: size.totalMult,
  };
}

export function computeAquariumFishScore(params: {
  rarity: string;
  source: 'normal' | 'variant' | 'rift';
  trophyTier: TrophyTier;
  themeMatch: boolean;
  weightGrams?: number;
  isFourHueGrandSlam?: boolean;
}): number {
  const base = AQUARIUM_RARITY_BASE_SCORE[params.rarity] ?? 15;
  const sourceMult = AQUARIUM_SOURCE_MULT[params.source] ?? 1.0;
  const trophyMult = AQUARIUM_TROPHY_MULT[normalizeTrophyTier(params.trophyTier)] ?? 1.0;
  const themeMult = params.themeMatch ? 1.15 : 1.0;
  const weightKg = Math.max(0, Number(params.weightGrams ?? 0)) / 1000;
  // Heavier specimens also earn up to +40% bonus ecology score
  const kgScoreMult = weightKg > 0 ? 1 + Math.min(0.4, Math.log10(1 + weightKg) * 0.12) : 1.0;
  const grandSlamMult = params.source === 'variant' && params.isFourHueGrandSlam ? AQUARIUM_GRAND_SLAM_SCORE_MULT : 1.0;
  return Math.max(1, Math.round(base * sourceMult * trophyMult * themeMult * kgScoreMult * grandSlamMult));
}

export function computeGuardianSpiritBonusAmp(spirit: {
  tier: SpiritTier;
  level: number;
  stars: number;
  isShiny: boolean;
} | null | undefined): number {
  if (!spirit) return 0;
  const base = spirit.tier === 'legendary' ? 0.06 : 0.03;
  const lvPart = Math.min(0.04, (Math.max(1, Number(spirit.level || 1)) - 1) / 49 * 0.04);
  const starPart = Math.min(0.03, Math.max(0, Number(spirit.stars || 0)) * 0.006);
  const shinyPart = spirit.isShiny ? 0.02 : 0;
  return round2(Math.min(0.15, base + lvPart + starPart + shinyPart));
}

export function computeGuardianSpiritScore(spirit: {
  tier: SpiritTier;
  level: number;
  stars: number;
  isShiny: boolean;
} | null | undefined): number {
  if (!spirit) return 0;
  const base = spirit.tier === 'legendary' ? 260 : 120;
  const lvScore = Math.max(0, Number(spirit.level || 1) - 1) * 8;
  const starScore = Math.max(0, Number(spirit.stars || 0)) * 60;
  const raw = base + lvScore + starScore;
  return Math.round(spirit.isShiny ? raw * 1.35 : raw);
}

export interface TankSynergyEval {
  id: string;
  name: string;
  description: string;
  active: boolean;
  upgraded?: boolean;
  bonusPct: number;
  progressText: string;
}

export interface TankScoringInputEntry {
  biomeId: string;
  rarity: string;
  source: 'normal' | 'variant' | 'rift';
  variantType: VariantTypeId | null;
  trophyTier: TrophyTier;
  itemScore: number;
  isFourHueGrandSlam?: boolean;
}

export function evaluateTankSynergies(params: {
  entries: TankScoringInputEntry[];
  guardianAffinityVariant: VariantTypeId | null;
  guardianScore: number;
}): {
  synergies: TankSynergyEval[];
  totalSynergyBonusPct: number;
  baseScore: number;
  finalScore: number;
} {
  const entries = params.entries;
  const biomeCounts = new Map<string, number>();
  const distinctVariants = new Set<VariantTypeId>();
  let giantCount = 0;
  let legendaryGiantCount = 0;
  let riftCount = 0;
  let apexCount = 0;
  let matchingSpiritVariantCount = 0;
  let fishScoreSum = 0;

  for (const e of entries) {
    fishScoreSum += e.itemScore;
    if (e.biomeId && e.biomeId !== 'void_rift') {
      biomeCounts.set(e.biomeId, (biomeCounts.get(e.biomeId) ?? 0) + 1);
    }
    const isGrandSlamVariant = e.source === 'variant' && Boolean(e.isFourHueGrandSlam);
    if (isGrandSlamVariant) {
      for (const vt of VARIANT_TYPES) distinctVariants.add(vt.id);
      if (params.guardianAffinityVariant) {
        matchingSpiritVariantCount += 1;
      }
    } else if (e.variantType) {
      distinctVariants.add(e.variantType);
      if (params.guardianAffinityVariant && e.variantType === params.guardianAffinityVariant) {
        matchingSpiritVariantCount += 1;
      }
    }
    if (e.trophyTier === 'trophy' || e.trophyTier === 'legendary_trophy') giantCount += 1;
    if (e.trophyTier === 'legendary_trophy') legendaryGiantCount += 1;
    if (e.source === 'rift') riftCount += 1;
    if (e.rarity === 'mythic' || e.rarity === 'exotic' || e.rarity === 'arcane') apexCount += 1;
  }

  let maxSameBiome = 0;
  for (const cnt of biomeCounts.values()) {
    if (cnt > maxSameBiome) maxSameBiome = cnt;
  }
  const distinctBiomeCount = biomeCounts.size;

  const giantUpgraded = giantCount >= 3 && legendaryGiantCount >= 1;
  const synergies: TankSynergyEval[] = [
    {
      id: 'giant_parade',
      name: giantUpgraded ? '传奇鱼王巡礼' : '巨物巡游方阵',
      description: giantUpgraded
        ? '缸内含 ≥3 条巨物且包含传奇巨物，全缸生态分 +28%'
        : '缸内放入 ≥3 条巨物/传奇巨物（含传奇巨物升级为 +28%）',
      active: giantCount >= 3,
      upgraded: giantUpgraded,
      bonusPct: giantUpgraded ? 28 : 18,
      progressText: `${Math.min(giantCount, 3)}/3 巨物${legendaryGiantCount > 0 ? ` · ${legendaryGiantCount}传奇` : ''}`,
    },
    {
      id: 'four_hue_symphony',
      name: '四色幻潮交响',
      description: '缸内集齐星辉、琉璃、古潮、蚀影全部 4 系异色标本（四色大满贯单条即可通配），生态分 +22%',
      active: distinctVariants.size >= 4,
      bonusPct: 22,
      progressText: `${distinctVariants.size}/4 异色系`,
    },
    {
      id: 'spirit_affinity',
      name: '海灵同源共鸣',
      description: '镇馆海灵与缸内 ≥2 条同源异色鱼共鸣，生态分 +16%',
      active: Boolean(params.guardianAffinityVariant && matchingSpiritVariantCount >= 2),
      bonusPct: 16,
      progressText: params.guardianAffinityVariant
        ? `${Math.min(matchingSpiritVariantCount, 2)}/2 同源异色`
        : '需任命镇馆海灵',
    },
    {
      id: 'void_sanctuary',
      name: '星海异兽殿',
      description: '缸内展示 ≥2 条虚空潮汐裂隙限定异兽，生态分 +15%',
      active: riftCount >= 2,
      bonusPct: 15,
      progressText: `${Math.min(riftCount, 2)}/2 裂隙异兽`,
    },
    {
      id: 'apex_curators',
      name: '秘海奇珍阁',
      description: '缸内展示 ≥3 条神话、奇异或奥秘阶珍鱼，生态分 +14%',
      active: apexCount >= 3,
      bonusPct: 14,
      progressText: `${Math.min(apexCount, 3)}/3 高阶珍鱼`,
    },
    {
      id: 'native_biome',
      name: '原生水域生态',
      description: '缸内至少 4 条鱼来自同一常规海域，生态分 +12%',
      active: maxSameBiome >= 4,
      bonusPct: 12,
      progressText: `${Math.min(maxSameBiome, 4)}/4 同海域`,
    },
    {
      id: 'diverse_waters',
      name: '百川共游',
      description: '缸内鱼群跨越 ≥5 座不同常规海域，生态分 +10%',
      active: distinctBiomeCount >= 5,
      bonusPct: 10,
      progressText: `${Math.min(distinctBiomeCount, 5)}/5 海域`,
    },
  ];

  const totalSynergyBonusPct = synergies.reduce((sum, s) => sum + (s.active ? s.bonusPct : 0), 0);
  const baseScore = fishScoreSum + Math.max(0, Math.round(params.guardianScore || 0));
  const finalScore = Math.round(baseScore * (1 + totalSynergyBonusPct / 100));

  return {
    synergies,
    totalSynergyBonusPct,
    baseScore,
    finalScore,
  };
}

export function computeAquariumHallTier(totalEcologyScore: number): AquariumHallTierSummary {
  const safeScore = Math.max(0, Math.floor(Number(totalEcologyScore) || 0));
  let active: AquariumHallTierDef | null = null;
  let next: AquariumHallTierDef | null = null;
  for (const t of AQUARIUM_HALL_TIERS) {
    if (safeScore >= t.requiredScore) active = t;
    else if (!next) next = t;
  }
  return {
    totalEcologyScore: safeScore,
    level: active?.level ?? 0,
    name: active?.name ?? '初建海馆',
    nextLevelRequiredScore: next?.requiredScore ?? null,
    tiers: AQUARIUM_HALL_TIERS.map((t) => ({ ...t, unlocked: safeScore >= t.requiredScore })),
  };
}

export function buildActiveBonusesSummary(
  raw: Partial<schema.AquariumCachedBonuses> | null | undefined,
  totalEcologyScore: number,
): AquariumActiveBonusesSummary {
  const tier = computeAquariumHallTier(totalEcologyScore);
  const clamp = (val: unknown, cap: number) => round1(Math.max(0, Math.min(cap, Number(val || 0))));
  const xpBonusPct = clamp(raw?.xpBonusPct, AQUARIUM_BONUS_CAPS.xpBonusPct);
  const goldBonusPct = clamp(raw?.goldBonusPct, AQUARIUM_BONUS_CAPS.goldBonusPct);
  const treasureBonusPct = clamp(raw?.treasureBonusPct, AQUARIUM_BONUS_CAPS.treasureBonusPct);
  const highRarityBonusPct = clamp(raw?.highRarityBonusPct, AQUARIUM_BONUS_CAPS.highRarityBonusPct);
  const weightBonusPct = clamp(raw?.weightBonusPct, AQUARIUM_BONUS_CAPS.weightBonusPct);
  const trophyRateBonusPct = clamp(raw?.trophyRateBonusPct, AQUARIUM_BONUS_CAPS.trophyRateBonusPct);
  const variantRateBonusPct = clamp(raw?.variantRateBonusPct, AQUARIUM_BONUS_CAPS.variantRateBonusPct);

  return {
    xpBonusPct,
    goldBonusPct,
    treasureBonusPct,
    highRarityBonusPct,
    weightBonusPct,
    trophyRateBonusPct,
    variantRateBonusPct,
    xpMult: 1 + xpBonusPct / 100,
    goldMult: 1 + goldBonusPct / 100,
    treasureMult: 1 + treasureBonusPct / 100,
    highRarityMult: 1 + highRarityBonusPct / 100,
    weightMult: 1 + weightBonusPct / 100,
    trophyRateMult: 1 + trophyRateBonusPct / 100,
    variantRateMult: 1 + variantRateBonusPct / 100,
    displayedFishCount: Math.max(0, Math.floor(Number(raw?.displayedFishCount ?? 0))),
    totalWeightGrams: Math.max(0, Math.floor(Number(raw?.totalWeightGrams ?? 0))),
    hallLevel: tier.level,
    hallName: tier.name,
    totalEcologyScore: tier.totalEcologyScore,
    caps: AQUARIUM_BONUS_CAPS,
  };
}

export function aggregateAquariumTankBonuses(
  entries: Array<{ bonuses: AquariumFishBonusStats; bestWeightGrams: number }>,
  totalSynergyBonusPct: number,
  guardianBonusAmp: number,
): AquariumFishBonusStats & { ampMult: number; totalWeightGrams: number } {
  const synergyAmp = Math.min(0.6, Math.max(0, totalSynergyBonusPct) / 200);
  const ampMult = round2(1 + synergyAmp + Math.max(0, guardianBonusAmp));
  let xp = 0;
  let gold = 0;
  let treasure = 0;
  let highRarity = 0;
  let weight = 0;
  let trophyRate = 0;
  let variantRate = 0;
  let totalWeightGrams = 0;
  for (const e of entries) {
    xp += e.bonuses.xpPct;
    gold += e.bonuses.goldPct;
    treasure += e.bonuses.treasurePct;
    highRarity += e.bonuses.highRarityPct;
    weight += e.bonuses.weightPct;
    trophyRate += e.bonuses.trophyRatePct;
    variantRate += e.bonuses.variantRatePct;
    totalWeightGrams += Math.max(0, Math.floor(Number(e.bestWeightGrams || 0)));
  }
  return {
    xpPct: round2(xp * ampMult),
    goldPct: round2(gold * ampMult),
    treasurePct: round2(treasure * ampMult),
    highRarityPct: round2(highRarity * ampMult),
    weightPct: round2(weight * ampMult),
    trophyRatePct: round2(trophyRate * ampMult),
    variantRatePct: round2(variantRate * ampMult),
    ampMult,
    totalWeightGrams,
  };
}

export interface AquariumHarvestPreview {
  elapsedMinutes: number;
  maxHours: number;
  progressPct: number;
  pearlPerHour: number;
  gleamPerHour: number;
  dewPer4Hours: number;
  pendingPearl: number;
  pendingGleam: number;
  pendingDew: number;
  canHarvest: boolean;
}

export function computeAquariumHarvestPreview(
  totalEcologyScore: number,
  lastHarvestAt: Date | string,
  now: Date = new Date(),
): AquariumHarvestPreview {
  const safeScore = Math.max(0, Math.floor(Number(totalEcologyScore) || 0));
  const pearlPerHour = safeScore > 0 ? Math.min(220, Math.max(12, 12 + Math.floor(Math.sqrt(safeScore) * 1.4))) : 0;
  const gleamPerHour = safeScore > 0 ? Math.min(70, Math.max(4, 4 + Math.floor(Math.sqrt(safeScore) * 0.45))) : 0;
  const dewPer4Hours =
    safeScore >= 16000 ? 6
    : safeScore >= 8000 ? 4
    : safeScore >= 3500 ? 3
    : safeScore >= 1200 ? 2
    : safeScore >= 200 ? 1
    : 0;

  const lastMs = lastHarvestAt instanceof Date ? lastHarvestAt.getTime() : Date.parse(String(lastHarvestAt || ''));
  const rawElapsedMs = Number.isFinite(lastMs) ? Math.max(0, now.getTime() - lastMs) : 0;
  const cappedMs = Math.min(AQUARIUM_MAX_HARVEST_HOURS * 3600_000, rawElapsedMs);
  const elapsedMinutes = Math.floor(cappedMs / 60_000);
  const hours = cappedMs / 3600_000;

  const pendingPearl = Math.floor(pearlPerHour * hours);
  const pendingGleam = Math.floor(gleamPerHour * hours);
  const pendingDew = Math.floor(hours / 4) * dewPer4Hours;
  const progressPct = Math.min(100, Math.round((cappedMs / (AQUARIUM_MAX_HARVEST_HOURS * 3600_000)) * 100));

  return {
    elapsedMinutes,
    maxHours: AQUARIUM_MAX_HARVEST_HOURS,
    progressPct,
    pearlPerHour,
    gleamPerHour,
    dewPer4Hours,
    pendingPearl,
    pendingGleam,
    pendingDew,
    canHarvest: pendingPearl > 0 || pendingGleam > 0 || pendingDew > 0,
  };
}

function currentChinaWeekKey(now: Date = new Date()): string {
  const chinaMs = now.getTime() + 8 * 3600_000;
  const d = new Date(chinaMs);
  const dow = d.getUTCDay();
  const mondayOffset = dow === 0 ? -6 : 1 - dow;
  const monday = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() + mondayOffset));
  return `${monday.getUTCFullYear()}-${String(monday.getUTCMonth() + 1).padStart(2, '0')}-${String(monday.getUTCDate()).padStart(2, '0')}`;
}

let aquariumTablesPromise: Promise<void> | null = null;

export function ensureAquariumTables(): Promise<void> {
  if (!aquariumTablesPromise) {
    aquariumTablesPromise = (async () => {
      await ensurePhantomTideTables();
      await ensureTrophyFishTables();
      const check = await db.execute(sql`
        SELECT
          to_regclass('public.player_aquarium_state') AS st,
          to_regclass('public.player_aquarium_tanks') AS tk,
          to_regclass('public.player_aquarium_likes') AS lk
      `);
      const row = (check as any).rows?.[0] ?? {};
      if (!row.st) {
        await db.execute(sql`
          CREATE TABLE IF NOT EXISTS "player_aquarium_state" (
            "player_id" uuid PRIMARY KEY NOT NULL REFERENCES "players"("id") ON DELETE cascade,
            "hall_name" varchar(32) DEFAULT '星澜奥术海馆' NOT NULL,
            "hall_motto" varchar(80) DEFAULT '汇万海珍鳞，藏星汐巨影。' NOT NULL,
            "is_public" boolean DEFAULT true NOT NULL,
            "unlocked_tanks" integer DEFAULT 1 NOT NULL,
            "unlocked_themes" jsonb DEFAULT '["coral_sunlight"]'::jsonb NOT NULL,
            "pearl_essence" bigint DEFAULT 0 NOT NULL,
            "total_ecology_score" integer DEFAULT 0 NOT NULL,
            "cached_bonuses" jsonb DEFAULT '{}'::jsonb NOT NULL,
            "total_likes" integer DEFAULT 0 NOT NULL,
            "last_harvest_at" timestamp DEFAULT now() NOT NULL,
            "daily_visit_date" varchar(10),
            "daily_visit_likes" integer DEFAULT 0 NOT NULL,
            "claimed_milestones" jsonb DEFAULT '[]'::jsonb NOT NULL,
            "shop_purchases" jsonb DEFAULT '{}'::jsonb NOT NULL,
            "updated_at" timestamp DEFAULT now() NOT NULL
          );
        `);
        await db.execute(sql`
          CREATE INDEX IF NOT EXISTS "player_aquarium_state_public_score_idx"
            ON "player_aquarium_state" ("is_public", "total_ecology_score" DESC);
        `);
      } else {
        await db.execute(sql`
          ALTER TABLE "player_aquarium_state"
            ADD COLUMN IF NOT EXISTS "cached_bonuses" jsonb DEFAULT '{}'::jsonb NOT NULL;
        `);
      }
      if (!row.tk) {
        await db.execute(sql`
          CREATE TABLE IF NOT EXISTS "player_aquarium_tanks" (
            "player_id" uuid NOT NULL REFERENCES "players"("id") ON DELETE cascade,
            "tank_index" integer NOT NULL,
            "name" varchar(24) DEFAULT '主展缸' NOT NULL,
            "theme_id" varchar(32) DEFAULT 'coral_sunlight' NOT NULL,
            "capacity" integer DEFAULT 6 NOT NULL,
            "guardian_spirit_id" uuid,
            "entries" jsonb DEFAULT '[]'::jsonb NOT NULL,
            "updated_at" timestamp DEFAULT now() NOT NULL,
            CONSTRAINT "player_aquarium_tanks_pk" PRIMARY KEY ("player_id", "tank_index")
          );
        `);
        await db.execute(sql`
          CREATE INDEX IF NOT EXISTS "player_aquarium_tanks_player_idx"
            ON "player_aquarium_tanks" ("player_id");
        `);
      }
      if (!row.lk) {
        await db.execute(sql`
          CREATE TABLE IF NOT EXISTS "player_aquarium_likes" (
            "visitor_id" uuid NOT NULL REFERENCES "players"("id") ON DELETE cascade,
            "host_id" uuid NOT NULL REFERENCES "players"("id") ON DELETE cascade,
            "like_date" varchar(10) NOT NULL,
            "created_at" timestamp DEFAULT now() NOT NULL,
            CONSTRAINT "player_aquarium_likes_pk" PRIMARY KEY ("visitor_id", "host_id", "like_date")
          );
        `);
        await db.execute(sql`
          CREATE INDEX IF NOT EXISTS "player_aquarium_likes_host_idx"
            ON "player_aquarium_likes" ("host_id", "like_date");
        `);
      }
      for (const t of AQUARIUM_CANONICAL_TITLES) {
        await db.insert(schema.titles).values({
          id: t.id,
          name: t.name,
          description: t.description,
          imagePath: t.imagePath,
          textColor: t.style?.textColor ?? null,
          backgroundColor: t.style?.backgroundColor ?? null,
          borderColor: t.style?.borderColor ?? null,
          borderEffect: t.style?.borderEffect ?? null,
          isInternal: Boolean(t.isInternal),
          orderIndex: t.orderIndex,
        }).onConflictDoNothing();
      }
    })().catch((err) => {
      aquariumTablesPromise = null;
      throw err;
    });
  }
  return aquariumTablesPromise;
}

/** O(1) single-PK lookup for fishing cast settlement & active buffs panel */
export async function loadPlayerAquariumBuffsTx(conn: any, playerId: string): Promise<AquariumActiveBonusesSummary> {
  try {
    await ensureAquariumTables();
    const row = (await conn
      .select({
        totalEcologyScore: schema.playerAquariumState.totalEcologyScore,
        cachedBonuses: schema.playerAquariumState.cachedBonuses,
      })
      .from(schema.playerAquariumState)
      .where(eq(schema.playerAquariumState.playerId, playerId))
      .limit(1))[0];
    return buildActiveBonusesSummary(row?.cachedBonuses, Number(row?.totalEcologyScore ?? 0));
  } catch {
    return buildActiveBonusesSummary(null, 0);
  }
}

/** Automatically refresh cached Aquarium bonuses if any newly caught fish is currently exhibited in the player's tanks */
export async function refreshAquariumBonusesIfFishDisplayedTx(
  tx: any,
  playerId: string,
  caughtFishIds: Iterable<string>,
): Promise<void> {
  try {
    const idSet = new Set<string>();
    for (const id of caughtFishIds) {
      if (id) idSet.add(id);
    }
    if (idSet.size === 0) return;
    await ensureAquariumTables();
    const stateRow = (await tx
      .select({ unlockedTanks: schema.playerAquariumState.unlockedTanks })
      .from(schema.playerAquariumState)
      .where(eq(schema.playerAquariumState.playerId, playerId))
      .limit(1))[0];
    if (!stateRow) return;
    const tankRows = await tx
      .select()
      .from(schema.playerAquariumTanks)
      .where(eq(schema.playerAquariumTanks.playerId, playerId));
    let affected = false;
    for (const tk of tankRows) {
      const entries = Array.isArray(tk.entries) ? tk.entries : [];
      if (entries.some((e: any) => e && idSet.has(String(e.fishId || '')))) {
        affected = true;
        break;
      }
    }
    if (!affected) return;
    await recalculateAndPersistScoreTx(tx, playerId, tankRows, Number(stateRow.unlockedTanks ?? 1));
  } catch {
    // non-fatal background refresh
  }
}

async function ensurePlayerAquariumRowsTx(tx: any, playerId: string) {
  await ensureAquariumTables();
  let stateRow = (await tx
    .select()
    .from(schema.playerAquariumState)
    .where(eq(schema.playerAquariumState.playerId, playerId))
    .limit(1))[0];
  if (!stateRow) {
    const playerRow = (await tx
      .select({ nickname: schema.players.nickname })
      .from(schema.players)
      .where(eq(schema.players.id, playerId))
      .limit(1))[0];
    const defaultHallName = playerRow?.nickname
      ? `${String(playerRow.nickname).slice(0, 14)}的奥术海馆`
      : '星澜奥术海馆';
    await tx.insert(schema.playerAquariumState).values({
      playerId,
      hallName: defaultHallName,
    }).onConflictDoNothing();
    stateRow = (await tx
      .select()
      .from(schema.playerAquariumState)
      .where(eq(schema.playerAquariumState.playerId, playerId))
      .limit(1))[0];
  }
  let tankRows = await tx
    .select()
    .from(schema.playerAquariumTanks)
    .where(eq(schema.playerAquariumTanks.playerId, playerId));
  if (!tankRows.some((t: any) => Number(t.tankIndex) === 1)) {
    await tx.insert(schema.playerAquariumTanks).values({
      playerId,
      tankIndex: 1,
      name: '主展缸',
      themeId: 'coral_sunlight',
      capacity: 6,
      entries: [],
    }).onConflictDoNothing();
    tankRows = await tx
      .select()
      .from(schema.playerAquariumTanks)
      .where(eq(schema.playerAquariumTanks.playerId, playerId));
  }
  tankRows.sort((a: any, b: any) => Number(a.tankIndex) - Number(b.tankIndex));
  return { stateRow, tankRows };
}

type CatalogFishMeta = {
  id: string;
  name: string;
  biomeId: string;
  biomeName: string;
  rarity: string;
  imagePath: string;
};

let aqCatalogCache: { expiresAt: number; fishById: Map<string, CatalogFishMeta>; biomes: Array<{ id: string; name: string; orderIndex: number }> } | null = null;

async function loadAquariumCatalog(conn: any = db) {
  if (aqCatalogCache && Date.now() < aqCatalogCache.expiresAt) return aqCatalogCache;
  const [biomeRows, fishRows] = await Promise.all([
    conn.select().from(schema.biomes),
    conn.select().from(schema.fish),
  ]);
  const biomes = [...biomeRows]
    .map((b: any) => ({ id: String(b.id), name: String(b.name), orderIndex: Number(b.orderIndex ?? 0) }))
    .sort((a, b) => a.orderIndex - b.orderIndex);
  const biomeById = new Map(biomes.map((b) => [b.id, b]));
  const fishById = new Map<string, CatalogFishMeta>();
  for (const f of fishRows as any[]) {
    const b = biomeById.get(String(f.biomeId));
    fishById.set(String(f.id), {
      id: String(f.id),
      name: String(f.name),
      biomeId: String(f.biomeId),
      biomeName: b?.name ?? String(f.biomeId),
      rarity: String(f.rarity),
      imagePath: String(f.imagePath ?? ''),
    });
  }
  aqCatalogCache = { expiresAt: Date.now() + 60_000, fishById, biomes };
  return aqCatalogCache;
}

async function loadPlayerTrophyBestMap(conn: any, playerId: string): Promise<Map<string, { weightGrams: number; tier: TrophyTier }>> {
  const map = new Map<string, { weightGrams: number; tier: TrophyTier }>();
  try {
    const res: any = await conn.execute(sql`
      SELECT fish_id, weight_grams, tier
      FROM trophy_fish_player_bests
      WHERE player_id = ${playerId}::uuid
    `);
    for (const r of (res.rows ?? res ?? [])) {
      map.set(String(r.fish_id), {
        weightGrams: Math.max(0, Number(r.weight_grams ?? 0)),
        tier: normalizeTrophyTier(r.tier),
      });
    }
  } catch (err: any) {
    // Only ignore undefined_table (42P01); rethrow real DB errors so callers never overwrite cached bonuses with empty trophy data
    const code = err?.code ?? err?.cause?.code;
    if (code !== '42P01') throw err;
  }
  return map;
}

interface ResolvedAquariumFishEntry {
  slot: number;
  key: string;
  source: 'normal' | 'variant' | 'rift';
  fishId: string;
  fishName: string;
  biomeId: string;
  biomeName: string;
  rarity: string;
  imagePath: string;
  variantType: VariantTypeId | null;
  variantName: string | null;
  variantAccentColor: string | null;
  isFourHueGrandSlam: boolean;
  bestWeightGrams: number;
  bestTrophyTier: TrophyTier;
  trophyTierLabel: string;
  visualScale: number;
  themeMatch: boolean;
  weightMultiplier: number;
  bonuses: AquariumFishBonusStats;
  itemScore: number;
  addedAt: string;
}

interface ResolvedTankView {
  tankIndex: number;
  name: string;
  themeId: AquariumThemeId;
  themeName: string;
  themeAccentColor: string;
  capacity: number;
  nextCapacityUpgrade: { nextCapacity: number; pearlCost: number } | null;
  guardianSpirit: {
    id: string;
    speciesId: string;
    name: string;
    tier: SpiritTier;
    isShiny: boolean;
    level: number;
    stars: number;
    imagePath: string;
    affinityVariant: VariantTypeId;
    affinityLabel: string;
    guardianScore: number;
    bonusAmpPct: number;
  } | null;
  entries: ResolvedAquariumFishEntry[];
  synergies: TankSynergyEval[];
  totalSynergyBonusPct: number;
  tankBonuses: AquariumFishBonusStats & { ampMult: number; totalWeightGrams: number };
  baseScore: number;
  finalScore: number;
}

async function buildResolvedTanksAndTotalScore(
  conn: any,
  playerId: string,
  tankRows: Array<typeof schema.playerAquariumTanks.$inferSelect>,
  unlockedTanks: number,
) {
  const [catalog, trophyBestMap, variantRows, riftRows, spiritRows] = await Promise.all([
    loadAquariumCatalog(conn),
    loadPlayerTrophyBestMap(conn, playerId),
    conn.select().from(schema.playerVariantFish).where(eq(schema.playerVariantFish.playerId, playerId)),
    conn.select().from(schema.playerRiftFish).where(eq(schema.playerRiftFish.playerId, playerId)),
    conn.select().from(schema.playerSeaSpirits).where(eq(schema.playerSeaSpirits.playerId, playerId)),
  ]);

  const variantMap = new Map<string, typeof schema.playerVariantFish.$inferSelect>();
  for (const v of variantRows) {
    variantMap.set(`${v.fishId}:${v.variantType}`, v);
  }
  const grandSlamFishIds = computeFourHueGrandSlamFishIds(variantRows);
  const riftMap = new Map<string, typeof schema.playerRiftFish.$inferSelect>();
  for (const r of riftRows) {
    riftMap.set(r.fishId, r);
  }
  const spiritMap = new Map<string, typeof schema.playerSeaSpirits.$inferSelect>();
  for (const s of spiritRows) {
    spiritMap.set(s.id, s);
  }

  const resolvedTanks: ResolvedTankView[] = [];
  let totalScore = 0;
  let sumXpPct = 0;
  let sumGoldPct = 0;
  let sumTreasurePct = 0;
  let sumHighRarityPct = 0;
  let sumWeightPct = 0;
  let sumTrophyRatePct = 0;
  let sumVariantRatePct = 0;
  let totalDisplayedFish = 0;
  let totalHallWeightGrams = 0;

  for (const tk of tankRows) {
    if (Number(tk.tankIndex) > unlockedTanks) continue;
    const themeId: AquariumThemeId = isValidAquariumThemeId(tk.themeId) ? tk.themeId : 'coral_sunlight';
    const themeDef = AQUARIUM_THEME_MAP.get(themeId)!;
    const rawEntries = Array.isArray(tk.entries) ? tk.entries : [];
    const resolvedEntries: ResolvedAquariumFishEntry[] = [];

    for (const raw of rawEntries) {
      if (!raw || typeof raw !== 'object') continue;
      const slot = Math.max(0, Math.floor(Number(raw.slot ?? 0)));
      const source = raw.source === 'variant' || raw.source === 'rift' ? raw.source : 'normal';
      const fishId = String(raw.fishId ?? '');
      if (!fishId) continue;

      if (source === 'rift') {
        const rDef = VOID_RIFT_FISH_MAP.get(fishId);
        if (!rDef) continue;
        const owned = riftMap.get(fishId);
        const bestWeightGrams = Number(owned?.bestWeightGrams ?? 0);
        const bestTrophyTier = normalizeTrophyTier(owned?.bestTier);
        const themeMatch = doesFishMatchAquariumTheme(
          { biomeId: 'void_rift', rarity: rDef.rarity, name: rDef.name, source: 'rift', variantType: null, trophyTier: bestTrophyTier },
          themeId,
        );
        const { weightMultiplier, ...bonuses } = computeAquariumFishBonuses({
          rarity: rDef.rarity,
          weightGrams: bestWeightGrams,
          source: 'rift',
          trophyTier: bestTrophyTier,
          themeMatch,
        });
        const itemScore = computeAquariumFishScore({
          rarity: rDef.rarity,
          source: 'rift',
          trophyTier: bestTrophyTier,
          themeMatch,
          weightGrams: bestWeightGrams,
        });
        resolvedEntries.push({
          slot,
          key: aquariumEntryKey({ source: 'rift', fishId }),
          source: 'rift',
          fishId,
          fishName: rDef.name,
          biomeId: 'void_rift',
          biomeName: '虚空潮汐裂隙',
          rarity: rDef.rarity,
          imagePath: rDef.imagePath,
          variantType: null,
          variantName: '虚空异兽',
          variantAccentColor: '#a855f7',
          isFourHueGrandSlam: false,
          bestWeightGrams,
          bestTrophyTier,
          trophyTierLabel: TROPHY_TIER_LABELS[bestTrophyTier],
          visualScale: AQUARIUM_TROPHY_VISUAL_SCALE[bestTrophyTier],
          themeMatch,
          weightMultiplier,
          bonuses,
          itemScore,
          addedAt: String(raw.addedAt ?? ''),
        });
        continue;
      }

      const fMeta = catalog.fishById.get(fishId);
      if (!fMeta) continue;
      const vType: VariantTypeId | null =
        source === 'variant' && isValidVariantType(raw.variantType) ? raw.variantType : null;
      if (source === 'variant' && !vType) continue;
      const vDef = vType ? VARIANT_TYPE_MAP.get(vType) ?? null : null;

      const globalBest = trophyBestMap.get(fishId);
      let bestWeightGrams = globalBest?.weightGrams ?? 0;
      let bestTrophyTier: TrophyTier = globalBest?.tier ?? 'normal';
      if (source === 'variant' && vType) {
        const vRow = variantMap.get(`${fishId}:${vType}`);
        if (vRow) {
          bestWeightGrams = Math.max(bestWeightGrams, Number(vRow.bestWeightGrams ?? 0));
          bestTrophyTier = higherTrophyTier(bestTrophyTier, normalizeTrophyTier(vRow.bestTrophyTier));
        }
      }

      const isFourHueGrandSlam = source === 'variant' && grandSlamFishIds.has(fishId);
      const themeMatch = doesFishMatchAquariumTheme(
        {
          biomeId: fMeta.biomeId,
          rarity: fMeta.rarity,
          name: fMeta.name,
          source,
          variantType: vType,
          trophyTier: bestTrophyTier,
          isFourHueGrandSlam,
        },
        themeId,
      );
      const { weightMultiplier, ...bonuses } = computeAquariumFishBonuses({
        rarity: fMeta.rarity,
        weightGrams: bestWeightGrams,
        source,
        trophyTier: bestTrophyTier,
        themeMatch,
        isFourHueGrandSlam,
      });
      const itemScore = computeAquariumFishScore({
        rarity: fMeta.rarity,
        source,
        trophyTier: bestTrophyTier,
        themeMatch,
        weightGrams: bestWeightGrams,
        isFourHueGrandSlam,
      });

      resolvedEntries.push({
        slot,
        key: aquariumEntryKey({ source, fishId, variantType: vType }),
        source,
        fishId,
        fishName: fMeta.name,
        biomeId: fMeta.biomeId,
        biomeName: fMeta.biomeName,
        rarity: fMeta.rarity,
        imagePath: fMeta.imagePath,
        variantType: vType,
        variantName: vDef?.shortName ?? null,
        variantAccentColor: vDef?.accentColor ?? null,
        isFourHueGrandSlam,
        bestWeightGrams,
        bestTrophyTier,
        trophyTierLabel: TROPHY_TIER_LABELS[bestTrophyTier],
        visualScale: AQUARIUM_TROPHY_VISUAL_SCALE[bestTrophyTier],
        themeMatch,
        weightMultiplier,
        bonuses,
        itemScore,
        addedAt: String(raw.addedAt ?? ''),
      });
    }

    resolvedEntries.sort((a, b) => a.slot - b.slot);

    let guardianSpirit: ResolvedTankView['guardianSpirit'] = null;
    let guardianAffinity: VariantTypeId | null = null;
    let guardianScore = 0;
    let guardianBonusAmp = 0;
    if (tk.guardianSpiritId) {
      const spRow = spiritMap.get(tk.guardianSpiritId);
      const spDef = spRow ? SEA_SPIRIT_SPECIES_MAP.get(spRow.speciesId) : null;
      if (spRow && spDef) {
        guardianAffinity = spDef.affinityVariant;
        guardianScore = computeGuardianSpiritScore({
          tier: spDef.tier,
          level: spRow.level,
          stars: spRow.stars,
          isShiny: spRow.isShiny,
        });
        guardianBonusAmp = computeGuardianSpiritBonusAmp({
          tier: spDef.tier,
          level: spRow.level,
          stars: spRow.stars,
          isShiny: spRow.isShiny,
        });
        const affDef = VARIANT_TYPE_MAP.get(spDef.affinityVariant);
        guardianSpirit = {
          id: spRow.id,
          speciesId: spDef.id,
          name: spRow.nickname || spDef.name,
          tier: spDef.tier,
          isShiny: spRow.isShiny,
          level: spRow.level,
          stars: spRow.stars,
          imagePath: spDef.imagePath,
          affinityVariant: spDef.affinityVariant,
          affinityLabel: affDef?.shortName ?? spDef.affinityVariant,
          guardianScore,
          bonusAmpPct: Math.round(guardianBonusAmp * 100),
        };
      }
    }

    const evalRes = evaluateTankSynergies({
      entries: resolvedEntries.map((e) => ({
        biomeId: e.biomeId,
        rarity: e.rarity,
        source: e.source,
        variantType: e.variantType,
        trophyTier: e.bestTrophyTier,
        itemScore: e.itemScore,
        isFourHueGrandSlam: e.isFourHueGrandSlam,
      })),
      guardianAffinityVariant: guardianAffinity,
      guardianScore,
    });

    const tankBonuses = aggregateAquariumTankBonuses(
      resolvedEntries.map((e) => ({ bonuses: e.bonuses, bestWeightGrams: e.bestWeightGrams })),
      evalRes.totalSynergyBonusPct,
      guardianBonusAmp,
    );

    totalScore += evalRes.finalScore;
    sumXpPct += tankBonuses.xpPct;
    sumGoldPct += tankBonuses.goldPct;
    sumTreasurePct += tankBonuses.treasurePct;
    sumHighRarityPct += tankBonuses.highRarityPct;
    sumWeightPct += tankBonuses.weightPct;
    sumTrophyRatePct += tankBonuses.trophyRatePct;
    sumVariantRatePct += tankBonuses.variantRatePct;
    totalDisplayedFish += resolvedEntries.length;
    totalHallWeightGrams += tankBonuses.totalWeightGrams;

    resolvedTanks.push({
      tankIndex: Number(tk.tankIndex),
      name: tk.name,
      themeId,
      themeName: themeDef.name,
      themeAccentColor: themeDef.accentColor,
      capacity: Number(tk.capacity ?? 6),
      nextCapacityUpgrade: AQUARIUM_CAPACITY_UPGRADES[Number(tk.capacity ?? 6)] ?? null,
      guardianSpirit,
      entries: resolvedEntries,
      synergies: evalRes.synergies,
      totalSynergyBonusPct: evalRes.totalSynergyBonusPct,
      tankBonuses,
      baseScore: evalRes.baseScore,
      finalScore: evalRes.finalScore,
    });
  }

  const rawCachedBonuses: schema.AquariumCachedBonuses = {
    xpBonusPct: round1(Math.min(AQUARIUM_BONUS_CAPS.xpBonusPct, sumXpPct)),
    goldBonusPct: round1(Math.min(AQUARIUM_BONUS_CAPS.goldBonusPct, sumGoldPct)),
    treasureBonusPct: round1(Math.min(AQUARIUM_BONUS_CAPS.treasureBonusPct, sumTreasurePct)),
    highRarityBonusPct: round1(Math.min(AQUARIUM_BONUS_CAPS.highRarityBonusPct, sumHighRarityPct)),
    weightBonusPct: round1(Math.min(AQUARIUM_BONUS_CAPS.weightBonusPct, sumWeightPct)),
    trophyRateBonusPct: round1(Math.min(AQUARIUM_BONUS_CAPS.trophyRateBonusPct, sumTrophyRatePct)),
    variantRateBonusPct: round1(Math.min(AQUARIUM_BONUS_CAPS.variantRateBonusPct, sumVariantRatePct)),
    displayedFishCount: totalDisplayedFish,
    totalWeightGrams: totalHallWeightGrams,
  };
  const activeBonuses = buildActiveBonusesSummary(rawCachedBonuses, totalScore);

  return { resolvedTanks, totalScore, activeBonuses, rawCachedBonuses, spiritRows };
}

async function recalculateAndPersistScoreTx(
  tx: any,
  playerId: string,
  tankRows: Array<typeof schema.playerAquariumTanks.$inferSelect>,
  unlockedTanks: number,
) {
  const { resolvedTanks, totalScore, activeBonuses, rawCachedBonuses, spiritRows } = await buildResolvedTanksAndTotalScore(
    tx,
    playerId,
    tankRows,
    unlockedTanks,
  );
  await tx.update(schema.playerAquariumState)
    .set({ totalEcologyScore: totalScore, cachedBonuses: rawCachedBonuses, updatedAt: new Date() })
    .where(eq(schema.playerAquariumState.playerId, playerId));
  return { resolvedTanks, totalScore, activeBonuses, rawCachedBonuses, spiritRows };
}

export async function getPlayerAquariumOverview(playerId: string) {
  await ensureAquariumTables();
  const { stateRow, tankRows } = await db.transaction(async (tx) => ensurePlayerAquariumRowsTx(tx, playerId));
  const { resolvedTanks, totalScore, activeBonuses, rawCachedBonuses, spiritRows } = await buildResolvedTanksAndTotalScore(
    db,
    playerId,
    tankRows,
    Number(stateRow.unlockedTanks ?? 1),
  );
  const prevCachedStr = JSON.stringify(stateRow.cachedBonuses ?? {});
  const nextCachedStr = JSON.stringify(rawCachedBonuses);
  if (totalScore !== Number(stateRow.totalEcologyScore ?? 0) || prevCachedStr !== nextCachedStr) {
    await db.update(schema.playerAquariumState)
      .set({ totalEcologyScore: totalScore, cachedBonuses: rawCachedBonuses, updatedAt: new Date() })
      .where(eq(schema.playerAquariumState.playerId, playerId));
  }

  const now = new Date();
  const today = chinaDateString(now);
  const weekKey = currentChinaWeekKey(now);
  const dailyLikesUsed = stateRow.dailyVisitDate === today ? Number(stateRow.dailyVisitLikes ?? 0) : 0;
  const unlockedThemesSet = new Set<string>(Array.isArray(stateRow.unlockedThemes) ? stateRow.unlockedThemes : ['coral_sunlight']);
  unlockedThemesSet.add('coral_sunlight');
  const claimedSet = new Set<string>(Array.isArray(stateRow.claimedMilestones) ? stateRow.claimedMilestones : []);
  const shopMap = (stateRow.shopPurchases && typeof stateRow.shopPurchases === 'object' ? stateRow.shopPurchases : {}) as Record<string, number>;

  const guardianTankBySpiritId = new Map<string, number>();
  for (const tk of resolvedTanks) {
    if (tk.guardianSpirit) guardianTankBySpiritId.set(tk.guardianSpirit.id, tk.tankIndex);
  }

  const ownedSpirits = spiritRows
    .map((sp: any) => {
      const def = SEA_SPIRIT_SPECIES_MAP.get(sp.speciesId);
      if (!def) return null;
      const affDef = VARIANT_TYPE_MAP.get(def.affinityVariant);
      return {
        id: sp.id,
        speciesId: def.id,
        name: sp.nickname || def.name,
        tier: def.tier,
        isShiny: Boolean(sp.isShiny),
        level: Number(sp.level ?? 1),
        stars: Number(sp.stars ?? 0),
        imagePath: def.imagePath,
        affinityVariant: def.affinityVariant,
        affinityLabel: affDef?.shortName ?? def.affinityVariant,
        guardianScore: computeGuardianSpiritScore({
          tier: def.tier,
          level: sp.level,
          stars: sp.stars,
          isShiny: sp.isShiny,
        }),
        assignedTankIndex: guardianTankBySpiritId.get(sp.id) ?? null,
      };
    })
    .filter(Boolean)
    .sort((a: any, b: any) => b.guardianScore - a.guardianScore);

  const unlockedTanks = Number(stateRow.unlockedTanks ?? 1);
  const nextTankIndex = unlockedTanks < 3 ? unlockedTanks + 1 : null;
  const nextTankRule = nextTankIndex ? AQUARIUM_TANK_UNLOCK_COSTS[nextTankIndex] : null;

  return {
    hall: {
      hallName: stateRow.hallName,
      hallMotto: stateRow.hallMotto,
      isPublic: Boolean(stateRow.isPublic),
      unlockedTanks,
      maxTanks: 3,
      pearlEssence: Number(stateRow.pearlEssence ?? 0),
      totalEcologyScore: totalScore,
      totalLikes: Number(stateRow.totalLikes ?? 0),
      dailyVisitLikesUsed: dailyLikesUsed,
      dailyVisitLikesLimit: AQUARIUM_DAILY_VISIT_LIKE_LIMIT,
      nextTankUnlock: nextTankIndex && nextTankRule
        ? {
            tankIndex: nextTankIndex,
            pearlCost: nextTankRule.pearlCost,
            requiredScore: nextTankRule.requiredScore,
            canUnlock: Number(stateRow.pearlEssence ?? 0) >= nextTankRule.pearlCost && totalScore >= nextTankRule.requiredScore,
          }
        : null,
    },
    hallTier: computeAquariumHallTier(totalScore),
    activeBonuses,
    harvest: computeAquariumHarvestPreview(totalScore, stateRow.lastHarvestAt, now),
    tanks: resolvedTanks,
    ownedSpirits,
    themes: AQUARIUM_THEMES.map((t) => ({
      ...t,
      unlocked: unlockedThemesSet.has(t.id),
    })),
    shop: AQUARIUM_SHOP_ITEMS.map((item) => {
      const boughtThisWeek = Math.max(0, Number(shopMap[`${weekKey}:${item.id}`] ?? 0));
      return {
        ...item,
        boughtThisWeek,
        remainingThisWeek: Math.max(0, item.weeklyLimit - boughtThisWeek),
      };
    }),
    milestones: AQUARIUM_MILESTONES.map((m) => ({
      ...m,
      claimed: claimedSet.has(m.id),
      claimable: !claimedSet.has(m.id) && totalScore >= m.requiredScore,
    })),
    serverTime: now.toISOString(),
  };
}

export interface AquariumPickerCandidate {
  key: string;
  source: 'normal' | 'variant' | 'rift';
  fishId: string;
  fishName: string;
  biomeId: string;
  biomeName: string;
  rarity: string;
  imagePath: string;
  variantType: VariantTypeId | null;
  variantName: string | null;
  variantAccentColor: string | null;
  isFourHueGrandSlam: boolean;
  bestWeightGrams: number;
  bestTrophyTier: TrophyTier;
  trophyTierLabel: string;
  themeMatch: boolean;
  weightMultiplier: number;
  estimatedBonuses: AquariumFishBonusStats;
  estimatedScore: number;
  placedTankIndex: number | null;
}

async function buildPlayerExhibitionCandidates(
  conn: any,
  playerId: string,
  targetThemeId: AquariumThemeId,
  tankRows: Array<typeof schema.playerAquariumTanks.$inferSelect>,
): Promise<AquariumPickerCandidate[]> {
  const [catalog, trophyBestMap, invRows, variantRows, riftRows] = await Promise.all([
    loadAquariumCatalog(conn),
    loadPlayerTrophyBestMap(conn, playerId),
    conn
      .select({
        fishId: schema.playerInventoryFish.fishId,
        totalCaught: schema.playerInventoryFish.totalCaught,
      })
      .from(schema.playerInventoryFish)
      .where(and(eq(schema.playerInventoryFish.playerId, playerId), sql`${schema.playerInventoryFish.totalCaught} > 0`)),
    conn
      .select()
      .from(schema.playerVariantFish)
      .where(and(eq(schema.playerVariantFish.playerId, playerId), sql`${schema.playerVariantFish.totalCaught} > 0`)),
    conn
      .select()
      .from(schema.playerRiftFish)
      .where(and(eq(schema.playerRiftFish.playerId, playerId), sql`${schema.playerRiftFish.totalCaught} > 0`)),
  ]);

  const placedMap = new Map<string, number>();
  for (const tk of tankRows) {
    const list = Array.isArray(tk.entries) ? tk.entries : [];
    for (const e of list) {
      if (e && e.fishId) {
        placedMap.set(aquariumEntryKey(e), Number(tk.tankIndex));
      }
    }
  }

  const grandSlamFishIds = computeFourHueGrandSlamFishIds(variantRows);
  const out: AquariumPickerCandidate[] = [];

  for (const row of variantRows) {
    const meta = catalog.fishById.get(row.fishId);
    if (!meta || !isValidVariantType(row.variantType)) continue;
    const vDef = VARIANT_TYPE_MAP.get(row.variantType)!;
    const globalBest = trophyBestMap.get(row.fishId);
    const bestWeightGrams = Math.max(Number(row.bestWeightGrams ?? 0), globalBest?.weightGrams ?? 0);
    const bestTrophyTier = higherTrophyTier(normalizeTrophyTier(row.bestTrophyTier), globalBest?.tier ?? 'normal');
    const isFourHueGrandSlam = grandSlamFishIds.has(row.fishId);
    const themeMatch = doesFishMatchAquariumTheme(
      { biomeId: meta.biomeId, rarity: meta.rarity, name: meta.name, source: 'variant', variantType: vDef.id, trophyTier: bestTrophyTier, isFourHueGrandSlam },
      targetThemeId,
    );
    const key = aquariumEntryKey({ source: 'variant', fishId: row.fishId, variantType: vDef.id });
    const { weightMultiplier, ...estimatedBonuses } = computeAquariumFishBonuses({
      rarity: meta.rarity,
      weightGrams: bestWeightGrams,
      source: 'variant',
      trophyTier: bestTrophyTier,
      themeMatch,
      isFourHueGrandSlam,
    });
    out.push({
      key,
      source: 'variant',
      fishId: row.fishId,
      fishName: meta.name,
      biomeId: meta.biomeId,
      biomeName: meta.biomeName,
      rarity: meta.rarity,
      imagePath: meta.imagePath,
      variantType: vDef.id,
      variantName: vDef.shortName,
      variantAccentColor: vDef.accentColor,
      isFourHueGrandSlam,
      bestWeightGrams,
      bestTrophyTier,
      trophyTierLabel: TROPHY_TIER_LABELS[bestTrophyTier],
      themeMatch,
      weightMultiplier,
      estimatedBonuses,
      estimatedScore: computeAquariumFishScore({
        rarity: meta.rarity,
        source: 'variant',
        trophyTier: bestTrophyTier,
        themeMatch,
        weightGrams: bestWeightGrams,
        isFourHueGrandSlam,
      }),
      placedTankIndex: placedMap.get(key) ?? null,
    });
  }

  for (const row of riftRows) {
    const rDef = VOID_RIFT_FISH_MAP.get(row.fishId);
    if (!rDef) continue;
    const bestWeightGrams = Number(row.bestWeightGrams ?? 0);
    const bestTrophyTier = normalizeTrophyTier(row.bestTier);
    const themeMatch = doesFishMatchAquariumTheme(
      { biomeId: 'void_rift', rarity: rDef.rarity, name: rDef.name, source: 'rift', variantType: null, trophyTier: bestTrophyTier },
      targetThemeId,
    );
    const key = aquariumEntryKey({ source: 'rift', fishId: row.fishId });
    const { weightMultiplier, ...estimatedBonuses } = computeAquariumFishBonuses({
      rarity: rDef.rarity,
      weightGrams: bestWeightGrams,
      source: 'rift',
      trophyTier: bestTrophyTier,
      themeMatch,
    });
    out.push({
      key,
      source: 'rift',
      fishId: row.fishId,
      fishName: rDef.name,
      biomeId: 'void_rift',
      biomeName: '虚空潮汐裂隙',
      rarity: rDef.rarity,
      imagePath: rDef.imagePath,
      variantType: null,
      variantName: '虚空异兽',
      variantAccentColor: '#a855f7',
      isFourHueGrandSlam: false,
      bestWeightGrams,
      bestTrophyTier,
      trophyTierLabel: TROPHY_TIER_LABELS[bestTrophyTier],
      themeMatch,
      weightMultiplier,
      estimatedBonuses,
      estimatedScore: computeAquariumFishScore({ rarity: rDef.rarity, source: 'rift', trophyTier: bestTrophyTier, themeMatch, weightGrams: bestWeightGrams }),
      placedTankIndex: placedMap.get(key) ?? null,
    });
  }

  for (const row of invRows) {
    const meta = catalog.fishById.get(row.fishId);
    if (!meta) continue;
    const globalBest = trophyBestMap.get(row.fishId);
    const bestWeightGrams = globalBest?.weightGrams ?? 0;
    const bestTrophyTier = globalBest?.tier ?? 'normal';
    const themeMatch = doesFishMatchAquariumTheme(
      { biomeId: meta.biomeId, rarity: meta.rarity, name: meta.name, source: 'normal', variantType: null, trophyTier: bestTrophyTier },
      targetThemeId,
    );
    const key = aquariumEntryKey({ source: 'normal', fishId: row.fishId });
    const { weightMultiplier, ...estimatedBonuses } = computeAquariumFishBonuses({
      rarity: meta.rarity,
      weightGrams: bestWeightGrams,
      source: 'normal',
      trophyTier: bestTrophyTier,
      themeMatch,
    });
    out.push({
      key,
      source: 'normal',
      fishId: row.fishId,
      fishName: meta.name,
      biomeId: meta.biomeId,
      biomeName: meta.biomeName,
      rarity: meta.rarity,
      imagePath: meta.imagePath,
      variantType: null,
      variantName: null,
      variantAccentColor: null,
      isFourHueGrandSlam: false,
      bestWeightGrams,
      bestTrophyTier,
      trophyTierLabel: TROPHY_TIER_LABELS[bestTrophyTier],
      themeMatch,
      weightMultiplier,
      estimatedBonuses,
      estimatedScore: computeAquariumFishScore({ rarity: meta.rarity, source: 'normal', trophyTier: bestTrophyTier, themeMatch, weightGrams: bestWeightGrams }),
      placedTankIndex: placedMap.get(key) ?? null,
    });
  }

  return out;
}

export async function getAquariumPickerPool(
  playerId: string,
  params: {
    tankIndex?: number;
    source?: string;
    rarity?: string;
    onlyTrophy?: boolean;
    onlyUnplaced?: boolean;
    search?: string;
    page?: number;
    pageSize?: number;
  },
) {
  await ensureAquariumTables();
  const { tankRows } = await db.transaction(async (tx) => ensurePlayerAquariumRowsTx(tx, playerId));
  const targetTank = tankRows.find((t: any) => Number(t.tankIndex) === Number(params.tankIndex || 1)) ?? tankRows[0];
  const themeId: AquariumThemeId = isValidAquariumThemeId(targetTank?.themeId) ? targetTank.themeId : 'coral_sunlight';

  let list = await buildPlayerExhibitionCandidates(db, playerId, themeId, tankRows);

  if (params.source && ['normal', 'variant', 'rift'].includes(params.source)) {
    list = list.filter((c) => c.source === params.source);
  }
  if (params.rarity && params.rarity !== 'all') {
    list = list.filter((c) => c.rarity === params.rarity);
  }
  if (params.onlyTrophy) {
    list = list.filter((c) => c.bestTrophyTier === 'trophy' || c.bestTrophyTier === 'legendary_trophy');
  }
  if (params.onlyUnplaced) {
    list = list.filter((c) => c.placedTankIndex === null);
  }
  const q = (params.search || '').trim().toLowerCase();
  if (q) {
    list = list.filter(
      (c) =>
        c.fishName.toLowerCase().includes(q) ||
        c.biomeName.toLowerCase().includes(q) ||
        (c.variantName && c.variantName.toLowerCase().includes(q)),
    );
  }

  list.sort((a, b) =>
    (b.estimatedScore - a.estimatedScore)
    || (TROPHY_TIER_RANK[b.bestTrophyTier] - TROPHY_TIER_RANK[a.bestTrophyTier])
    || a.fishName.localeCompare(b.fishName, 'zh-CN'),
  );

  const pageSize = Math.max(12, Math.min(60, Math.floor(Number(params.pageSize || 24))));
  const total = list.length;
  const totalPages = Math.max(1, Math.ceil(total / pageSize));
  const page = Math.max(1, Math.min(totalPages, Math.floor(Number(params.page || 1))));
  const items = list.slice((page - 1) * pageSize, page * pageSize);

  return {
    themeId,
    page,
    pageSize,
    total,
    totalPages,
    items,
  };
}

export async function placeAquariumFish(
  playerId: string,
  params: {
    tankIndex: number;
    slot?: number;
    source: 'normal' | 'variant' | 'rift';
    fishId: string;
    variantType?: string | null;
  },
) {
  await withPlayerLock(playerId, async () => {
    await db.transaction(async (tx) => {
      const { stateRow, tankRows } = await ensurePlayerAquariumRowsTx(tx, playerId);
      const tankIndex = Math.floor(Number(params.tankIndex));
      if (tankIndex < 1 || tankIndex > Number(stateRow.unlockedTanks ?? 1)) {
        throw new AppError('TANK_LOCKED', '该展缸尚未解锁。', 400);
      }
      const tank = tankRows.find((t: any) => Number(t.tankIndex) === tankIndex);
      if (!tank) throw new AppError('TANK_NOT_FOUND', '未找到目标展缸。', 404);

      const source = params.source;
      const fishId = String(params.fishId || '').trim();
      const variantType = source === 'variant' ? String(params.variantType || '') : null;

      // Verify ownership (zero consumption!)
      if (source === 'variant') {
        if (!isValidVariantType(variantType)) {
          throw new AppError('INVALID_INPUT', '无效的生态异色系别。', 400);
        }
        const row = (await tx
          .select({ totalCaught: schema.playerVariantFish.totalCaught })
          .from(schema.playerVariantFish)
          .where(and(
            eq(schema.playerVariantFish.playerId, playerId),
            eq(schema.playerVariantFish.fishId, fishId),
            eq(schema.playerVariantFish.variantType, variantType),
          ))
          .limit(1))[0];
        if (!row || Number(row.totalCaught ?? 0) <= 0) {
          throw new AppError('FISH_NOT_OWNED', '你尚未点亮该生态变异标本。', 400);
        }
      } else if (source === 'rift') {
        const row = (await tx
          .select({ totalCaught: schema.playerRiftFish.totalCaught })
          .from(schema.playerRiftFish)
          .where(and(
            eq(schema.playerRiftFish.playerId, playerId),
            eq(schema.playerRiftFish.fishId, fishId),
          ))
          .limit(1))[0];
        if (!row || Number(row.totalCaught ?? 0) <= 0) {
          throw new AppError('FISH_NOT_OWNED', '你尚未捕获该虚空裂隙异兽。', 400);
        }
      } else {
        const row = (await tx
          .select({ totalCaught: schema.playerInventoryFish.totalCaught })
          .from(schema.playerInventoryFish)
          .where(and(
            eq(schema.playerInventoryFish.playerId, playerId),
            eq(schema.playerInventoryFish.fishId, fishId),
          ))
          .limit(1))[0];
        if (!row || Number(row.totalCaught ?? 0) <= 0) {
          throw new AppError('FISH_NOT_OWNED', '你尚未在图鉴中钓获过该鱼类。', 400);
        }
      }

      const targetKey = aquariumEntryKey({ source, fishId, variantType });
      for (const tk of tankRows) {
        const list = Array.isArray(tk.entries) ? tk.entries : [];
        if (list.some((e: any) => aquariumEntryKey(e) === targetKey)) {
          throw new AppError('ALREADY_EXHIBITED', `该标本已在 ${tk.tankIndex} 号展缸展示中，请先撤下或选择其他鱼种。`, 400);
        }
      }

      const capacity = Number(tank.capacity ?? 6);
      const currentEntries: schema.AquariumTankEntry[] = Array.isArray(tank.entries)
        ? tank.entries.map((e: any) => ({ ...e }))
        : [];
      const usedSlots = new Set(currentEntries.map((e) => Number(e.slot)));

      let chosenSlot: number;
      if (params.slot !== undefined && params.slot !== null) {
        chosenSlot = Math.floor(Number(params.slot));
        if (chosenSlot < 0 || chosenSlot >= capacity) {
          throw new AppError('INVALID_SLOT', '展位编号超出当前展缸容量。', 400);
        }
        // Replace existing entry in that slot if occupied
        const idx = currentEntries.findIndex((e) => Number(e.slot) === chosenSlot);
        if (idx >= 0) currentEntries.splice(idx, 1);
      } else {
        chosenSlot = -1;
        for (let s = 0; s < capacity; s += 1) {
          if (!usedSlots.has(s)) {
            chosenSlot = s;
            break;
          }
        }
        if (chosenSlot < 0) {
          throw new AppError('TANK_FULL', '当前展缸已满，请先撤下鱼类、指定替换席位或扩充展缸容量。', 400);
        }
      }

      currentEntries.push({
        slot: chosenSlot,
        source,
        fishId,
        variantType,
        addedAt: new Date().toISOString(),
      });
      currentEntries.sort((a, b) => a.slot - b.slot);

      await tx.update(schema.playerAquariumTanks)
        .set({ entries: currentEntries, updatedAt: new Date() })
        .where(and(
          eq(schema.playerAquariumTanks.playerId, playerId),
          eq(schema.playerAquariumTanks.tankIndex, tankIndex),
        ));
      tank.entries = currentEntries;
      await recalculateAndPersistScoreTx(tx, playerId, tankRows, Number(stateRow.unlockedTanks ?? 1));
    });
  });

  return getPlayerAquariumOverview(playerId);
}

export async function removeAquariumFish(playerId: string, tankIndex: number, slot: number) {
  await withPlayerLock(playerId, async () => {
    await db.transaction(async (tx) => {
      const { stateRow, tankRows } = await ensurePlayerAquariumRowsTx(tx, playerId);
      const tank = tankRows.find((t: any) => Number(t.tankIndex) === tankIndex);
      if (!tank) throw new AppError('TANK_NOT_FOUND', '未找到目标展缸。', 404);
      const currentEntries: schema.AquariumTankEntry[] = Array.isArray(tank.entries) ? tank.entries : [];
      const nextEntries = currentEntries.filter((e) => Number(e.slot) !== slot);
      await tx.update(schema.playerAquariumTanks)
        .set({ entries: nextEntries, updatedAt: new Date() })
        .where(and(
          eq(schema.playerAquariumTanks.playerId, playerId),
          eq(schema.playerAquariumTanks.tankIndex, tankIndex),
        ));
      tank.entries = nextEntries;
      await recalculateAndPersistScoreTx(tx, playerId, tankRows, Number(stateRow.unlockedTanks ?? 1));
    });
  });
  return getPlayerAquariumOverview(playerId);
}

export interface AutoArrangeFishInput {
  key: string;
  biomeId: string;
  rarity: string;
  source: 'normal' | 'variant' | 'rift';
  variantType: VariantTypeId | null;
  bestTrophyTier: TrophyTier;
  estimatedScore: number;
  isFourHueGrandSlam?: boolean;
}

export interface AutoArrangeGuardianInput {
  id: string;
  affinityVariant: VariantTypeId;
  score: number;
}

export interface OptimalAquariumArrangementResult<T extends AutoArrangeFishInput> {
  chosen: T[];
  guardianId: string | null;
  totalSynergyBonusPct: number;
  activeSynergyCount: number;
  baseScore: number;
  finalScore: number;
}

interface ArrangeEvalScore {
  totalSynergyBonusPct: number;
  activeSynergyCount: number;
  finalScore: number;
  baseScore: number;
}

function isApexRarity(rarity: string): boolean {
  return rarity === 'mythic' || rarity === 'exotic' || rarity === 'arcane';
}

function isGiantTier(tier: TrophyTier): boolean {
  return tier === 'trophy' || tier === 'legendary_trophy';
}

function isNormalBiomeId(biomeId: string): boolean {
  return Boolean(biomeId && biomeId !== 'void_rift');
}

function isGrandSlamVariantFish(fish: { source: string; isFourHueGrandSlam?: boolean }): boolean {
  return fish.source === 'variant' && Boolean(fish.isFourHueGrandSlam);
}

function compareArrangeScore(a: ArrangeEvalScore, b: ArrangeEvalScore): number {
  if (a.totalSynergyBonusPct !== b.totalSynergyBonusPct) {
    return a.totalSynergyBonusPct - b.totalSynergyBonusPct;
  }
  if (a.activeSynergyCount !== b.activeSynergyCount) {
    return a.activeSynergyCount - b.activeSynergyCount;
  }
  if (a.finalScore !== b.finalScore) {
    return a.finalScore - b.finalScore;
  }
  return a.baseScore - b.baseScore;
}

function evalArrangement<T extends AutoArrangeFishInput>(
  chosen: T[],
  guardianAffinityVariant: VariantTypeId | null,
  guardianScore: number,
): ArrangeEvalScore {
  const res = evaluateTankSynergies({
    entries: chosen.map((c) => ({
      biomeId: c.biomeId,
      rarity: c.rarity,
      source: c.source,
      variantType: c.variantType,
      trophyTier: c.bestTrophyTier,
      itemScore: c.estimatedScore,
      isFourHueGrandSlam: c.isFourHueGrandSlam,
    })),
    guardianAffinityVariant,
    guardianScore,
  });
  let activeSynergyCount = 0;
  for (const s of res.synergies) {
    if (s.active) activeSynergyCount += 1;
  }
  return {
    totalSynergyBonusPct: res.totalSynergyBonusPct,
    activeSynergyCount,
    finalScore: res.finalScore,
    baseScore: res.baseScore,
  };
}

interface SynergyGoalSpec {
  wantGiant: 0 | 1 | 2;
  wantFourHue: boolean;
  wantSpiritAffinity: boolean;
  wantVoidSanctuary: boolean;
  wantApex: boolean;
  wantNativeBiome: boolean;
  wantDiverseWaters: boolean;
  targetBonusPct: number;
  targetCount: number;
}

function minSlotsRequiredForRemaining(params: {
  remRift: number;
  remNative: number;
  remDiverse: number;
  hasNativeInChosen: boolean;
  remVariantsCount: number;
  remSpirit: number;
  spiritVariantStillMissingInFourHue: boolean;
  hasGrandSlamInPool: boolean;
  remGiant: number;
  remLegend: number;
  remApex: number;
}): number {
  const normalFromBiomes =
    params.remNative > 0 && params.remDiverse > 0
      ? (params.hasNativeInChosen
        ? params.remNative + params.remDiverse
        : params.remNative + Math.max(0, params.remDiverse - 1))
      : params.remNative + params.remDiverse;
  const normalFromVariants = params.hasGrandSlamInPool
    ? Math.max(params.remVariantsCount > 0 ? 1 : 0, params.remSpirit)
    : (params.remVariantsCount > 0 && params.remSpirit > 0
      ? (params.spiritVariantStillMissingInFourHue
        ? params.remVariantsCount + Math.max(0, params.remSpirit - 1)
        : params.remVariantsCount + params.remSpirit)
      : params.remVariantsCount + params.remSpirit);
  const normalMin = Math.max(normalFromBiomes, normalFromVariants);
  return Math.max(
    params.remRift + normalMin,
    params.remGiant,
    params.remLegend,
    params.remApex,
  );
}

/**
 * Synergy-first optimal tank auto-arrangement.
 * Priority: maximize totalSynergyBonusPct -> activeSynergyCount -> finalScore -> baseScore.
 */
export function selectOptimalAquariumArrangement<T extends AutoArrangeFishInput>(params: {
  available: T[];
  capacity: number;
  fixedGuardian: AutoArrangeGuardianInput | null;
  idleGuardians: AutoArrangeGuardianInput[];
}): OptimalAquariumArrangementResult<T> {
  const capacity = Math.max(0, Math.floor(params.capacity));
  const sortedAll = [...params.available].sort(
    (a, b) =>
      (b.estimatedScore - a.estimatedScore) ||
      (TROPHY_TIER_RANK[b.bestTrophyTier] - TROPHY_TIER_RANK[a.bestTrophyTier]) ||
      a.key.localeCompare(b.key),
  );

  if (sortedAll.length === 0 || capacity === 0) {
    const g = params.fixedGuardian ?? params.idleGuardians[0] ?? null;
    return {
      chosen: [],
      guardianId: g?.id ?? null,
      totalSynergyBonusPct: 0,
      activeSynergyCount: 0,
      baseScore: g?.score ?? 0,
      finalScore: g?.score ?? 0,
    };
  }

  // Keep current guardian when synergy is tied, but allow switching to an idle spirit if it unlocks strictly higher synergy
  const guardianOptions: Array<{ id: string | null; affinityVariant: VariantTypeId | null; score: number; isCurrent: boolean }> = [];
  if (params.fixedGuardian) {
    guardianOptions.push({ ...params.fixedGuardian, isCurrent: true });
  }
  if (params.idleGuardians.length > 0) {
    const bestByVariant = new Map<VariantTypeId, AutoArrangeGuardianInput>();
    for (const sp of params.idleGuardians) {
      if (params.fixedGuardian && sp.id === params.fixedGuardian.id) continue;
      if (params.fixedGuardian && sp.affinityVariant === params.fixedGuardian.affinityVariant) continue;
      const prev = bestByVariant.get(sp.affinityVariant);
      if (!prev || sp.score > prev.score) {
        bestByVariant.set(sp.affinityVariant, sp);
      }
    }
    const sortedOptions = [...bestByVariant.values()].sort((a, b) => b.score - a.score);
    for (const sp of sortedOptions) guardianOptions.push({ ...sp, isCurrent: false });
  }
  if (guardianOptions.length === 0) {
    guardianOptions.push({ id: null, affinityVariant: null, score: 0, isCurrent: true });
  }

  // Count pool capabilities to prune impossible synergies
  const biomeBuckets = new Map<string, T[]>();
  const variantCounts = new Map<VariantTypeId, number>();
  let totalGiants = 0;
  let totalLegendGiants = 0;
  let totalRifts = 0;
  let totalApex = 0;
  let hasGrandSlamInPool = false;
  const allFourVariants: VariantTypeId[] = ['starlight', 'glaze', 'gilded_tide', 'abyss_shade'];
  for (const c of sortedAll) {
    if (isNormalBiomeId(c.biomeId)) {
      let arr = biomeBuckets.get(c.biomeId);
      if (!arr) {
        arr = [];
        biomeBuckets.set(c.biomeId, arr);
      }
      arr.push(c);
    }
    if (isGrandSlamVariantFish(c)) {
      hasGrandSlamInPool = true;
      for (const v of allFourVariants) {
        variantCounts.set(v, (variantCounts.get(v) ?? 0) + 1);
      }
    } else if (c.variantType) {
      variantCounts.set(c.variantType, (variantCounts.get(c.variantType) ?? 0) + 1);
    }
    if (isGiantTier(c.bestTrophyTier)) totalGiants += 1;
    if (c.bestTrophyTier === 'legendary_trophy') totalLegendGiants += 1;
    if (c.source === 'rift') totalRifts += 1;
    if (isApexRarity(c.rarity)) totalApex += 1;
  }

  // Candidate biomes for native_biome (>=4 fish): pick top 8 by top-4 score sum + trait richness
  const nativeBiomeCandidates = [...biomeBuckets.entries()]
    .filter(([, list]) => list.length >= 4)
    .map(([biomeId, list]) => {
      let top4Score = 0;
      let traitBoost = 0;
      for (let i = 0; i < Math.min(4, list.length); i++) {
        const f = list[i]!;
        top4Score += f.estimatedScore;
        if (f.variantType) traitBoost += 150;
        if (isGiantTier(f.bestTrophyTier)) traitBoost += 120;
        if (isApexRarity(f.rarity)) traitBoost += 100;
      }
      return { biomeId, priority: top4Score + traitBoost };
    })
    .sort((a, b) => b.priority - a.priority)
    .slice(0, 8)
    .map((x) => x.biomeId);

  // Build lossless working pool for fast construction & 1-swap refinement
  const workingMap = new Map<string, T>();
  const addToPool = (item: T) => {
    if (!workingMap.has(item.key)) workingMap.set(item.key, item);
  };
  for (const c of sortedAll.slice(0, Math.max(capacity * 3, 36))) addToPool(c);
  const sigCount = new Map<string, number>();
  for (const c of sortedAll) {
    const sig = `${c.source}|${c.variantType ?? ''}|${isGrandSlamVariantFish(c) ? 1 : 0}|${c.bestTrophyTier}|${isApexRarity(c.rarity) ? 1 : 0}`;
    const cnt = sigCount.get(sig) ?? 0;
    if (cnt < Math.max(capacity, 6)) {
      addToPool(c);
      sigCount.set(sig, cnt + 1);
    }
  }
  for (const [biomeId, list] of biomeBuckets.entries()) {
    const limit = nativeBiomeCandidates.includes(biomeId) ? Math.max(6, capacity) : 2;
    for (const c of list.slice(0, limit)) addToPool(c);
    // Also ensure best variant/giant/apex fish in each biome are preserved for overlap
    const seenTrait = new Set<string>();
    for (const c of list) {
      if (!c.variantType && !isGiantTier(c.bestTrophyTier) && !isApexRarity(c.rarity)) continue;
      const tKey = `${c.variantType ?? ''}|${isGrandSlamVariantFish(c) ? 1 : 0}|${c.bestTrophyTier}|${isApexRarity(c.rarity) ? 1 : 0}`;
      if (!seenTrait.has(tKey)) {
        seenTrait.add(tKey);
        addToPool(c);
      }
    }
  }
  const workingPool = [...workingMap.values()].sort(
    (a, b) =>
      (b.estimatedScore - a.estimatedScore) ||
      (TROPHY_TIER_RANK[b.bestTrophyTier] - TROPHY_TIER_RANK[a.bestTrophyTier]) ||
      a.key.localeCompare(b.key),
  );
  const topSwapCandidates = workingPool.slice(0, Math.max(capacity * 4, 48));

  const refineWithSwaps = (
    initial: T[],
    guardianAffinity: VariantTypeId | null,
    guardianScore: number,
  ): { chosen: T[]; evalScore: ArrangeEvalScore } => {
    const chosen = [...initial];
    const used = new Set(chosen.map((c) => c.key));
    let bestScore = evalArrangement(chosen, guardianAffinity, guardianScore);

    for (let pass = 0; pass < 3; pass++) {
      let improved = false;
      for (let i = 0; i < chosen.length; i++) {
        const cur = chosen[i]!;
        let bestCandidate: T | null = null;
        let bestCandidateEval = bestScore;
        for (const cand of topSwapCandidates) {
          if (used.has(cand.key)) continue;
          // Only skip lower-score candidates when they cannot possibly improve synergy
          if (cand.estimatedScore <= cur.estimatedScore && bestScore.totalSynergyBonusPct >= 117) continue;
          chosen[i] = cand;
          const nextEval = evalArrangement(chosen, guardianAffinity, guardianScore);
          if (compareArrangeScore(nextEval, bestCandidateEval) > 0) {
            bestCandidateEval = nextEval;
            bestCandidate = cand;
          }
        }
        if (bestCandidate) {
          used.delete(cur.key);
          used.add(bestCandidate.key);
          chosen[i] = bestCandidate;
          bestScore = bestCandidateEval;
          improved = true;
        } else {
          chosen[i] = cur;
        }
      }
      if (!improved) break;
    }
    return { chosen, evalScore: bestScore };
  };

  const constructForGoal = (
    goal: SynergyGoalSpec,
    targetBiome: string | null,
    guardianAffinity: VariantTypeId | null,
    mode: 'overlap' | 'scarcity',
  ): T[] | null => {
    const chosen: T[] = [];
    const used = new Set<string>();
    const chosenVariants = new Set<VariantTypeId>();
    const chosenBiomes = new Set<string>();
    let giantCount = 0;
    let legendCount = 0;
    let spiritMatchCount = 0;
    let riftCount = 0;
    let apexCount = 0;
    let nativeCount = 0;

    const allFourVariants: VariantTypeId[] = ['starlight', 'glaze', 'gilded_tide', 'abyss_shade'];

    const getRemaining = () => {
      const remLegend = goal.wantGiant === 2 && legendCount < 1 ? 1 : 0;
      const remGiant = goal.wantGiant >= 1 ? Math.max(0, 3 - giantCount) : 0;
      let remVariantsCount = 0;
      if (goal.wantFourHue) {
        for (const v of allFourVariants) {
          if (!chosenVariants.has(v)) remVariantsCount += 1;
        }
      }
      const remSpirit = goal.wantSpiritAffinity && guardianAffinity ? Math.max(0, 2 - spiritMatchCount) : 0;
      const remRift = goal.wantVoidSanctuary ? Math.max(0, 2 - riftCount) : 0;
      const remApex = goal.wantApex ? Math.max(0, 3 - apexCount) : 0;
      const remNative = goal.wantNativeBiome && targetBiome ? Math.max(0, 4 - nativeCount) : 0;
      const remDiverse = goal.wantDiverseWaters ? Math.max(0, 5 - chosenBiomes.size) : 0;
      return {
        remLegend,
        remGiant,
        remVariantsCount,
        remSpirit,
        remRift,
        remApex,
        remNative,
        remDiverse,
      };
    };

    while (chosen.length < capacity) {
      const rem = getRemaining();
      const totalRem =
        rem.remLegend + rem.remGiant + rem.remVariantsCount + rem.remSpirit +
        rem.remRift + rem.remApex + rem.remNative + rem.remDiverse;
      if (totalRem === 0) break;

      const slotsLeftAfterPick = capacity - chosen.length - 1;
      let bestPick: T | null = null;
      let bestPickPriority = -1;

      for (const c of workingPool) {
        if (used.has(c.key)) continue;

        const cGrandSlam = isGrandSlamVariantFish(c);
        const addLegend = rem.remLegend > 0 && c.bestTrophyTier === 'legendary_trophy' ? 1 : 0;
        const addGiant = rem.remGiant > 0 && isGiantTier(c.bestTrophyTier) ? 1 : 0;
        const addVariant = goal.wantFourHue
          ? (cGrandSlam
            ? Math.max(0, 4 - chosenVariants.size)
            : (c.variantType !== null && !chosenVariants.has(c.variantType) ? 1 : 0))
          : 0;
        const addSpirit =
          rem.remSpirit > 0 && guardianAffinity !== null && (cGrandSlam || c.variantType === guardianAffinity) ? 1 : 0;
        const addRift = rem.remRift > 0 && c.source === 'rift' ? 1 : 0;
        const addApex = rem.remApex > 0 && isApexRarity(c.rarity) ? 1 : 0;
        const addNative = rem.remNative > 0 && targetBiome !== null && c.biomeId === targetBiome ? 1 : 0;
        const addDiverse =
          rem.remDiverse > 0 && isNormalBiomeId(c.biomeId) && !chosenBiomes.has(c.biomeId) ? 1 : 0;

        const covers = addLegend + addGiant + addVariant + addSpirit + addRift + addApex + addNative + addDiverse;
        if (covers === 0) continue;

        // Capacity lookahead guard: picking `c` must still leave enough slots for all remaining requirements
        const nextHasNative = Boolean(targetBiome && (chosenBiomes.has(targetBiome) || c.biomeId === targetBiome));
        const nextSpiritVariantMissing = Boolean(
          goal.wantFourHue &&
          guardianAffinity &&
          !chosenVariants.has(guardianAffinity) &&
          !cGrandSlam &&
          c.variantType !== guardianAffinity,
        );
        const nextMinSlots = minSlotsRequiredForRemaining({
          remRift: rem.remRift - addRift,
          remNative: rem.remNative - addNative,
          remDiverse: rem.remDiverse - addDiverse,
          hasNativeInChosen: nextHasNative,
          remVariantsCount: rem.remVariantsCount - addVariant,
          remSpirit: rem.remSpirit - addSpirit,
          spiritVariantStillMissingInFourHue: nextSpiritVariantMissing,
          hasGrandSlamInPool,
          remGiant: rem.remGiant - addGiant,
          remLegend: rem.remLegend - addLegend,
          remApex: rem.remApex - addApex,
        });
        if (nextMinSlots > slotsLeftAfterPick) continue;

        let priority: number;
        if (mode === 'overlap') {
          const scarcityTie =
            addLegend * 5 + addRift * 4 + addVariant * 4 + addSpirit * 3 + addNative * 3 + addDiverse * 2 + addGiant * 2 + addApex;
          priority = covers * 10_000_000 + scarcityTie * 100_000 + c.estimatedScore;
        } else {
          const scarcityWeight =
            addLegend * 9 + addRift * 8 + addVariant * 7 + addSpirit * 6 + addNative * 6 + addDiverse * 4 + addGiant * 3 + addApex * 2;
          priority = scarcityWeight * 1_000_000 + covers * 100_000 + c.estimatedScore;
        }

        if (priority > bestPickPriority) {
          bestPickPriority = priority;
          bestPick = c;
        }
      }

      if (!bestPick) return null;
      chosen.push(bestPick);
      used.add(bestPick.key);
      if (isGrandSlamVariantFish(bestPick)) {
        for (const v of allFourVariants) chosenVariants.add(v);
        if (guardianAffinity) spiritMatchCount += 1;
      } else if (bestPick.variantType) {
        chosenVariants.add(bestPick.variantType);
        if (guardianAffinity && bestPick.variantType === guardianAffinity) spiritMatchCount += 1;
      }
      if (isNormalBiomeId(bestPick.biomeId)) {
        chosenBiomes.add(bestPick.biomeId);
        if (targetBiome && bestPick.biomeId === targetBiome) nativeCount += 1;
      }
      if (isGiantTier(bestPick.bestTrophyTier)) giantCount += 1;
      if (bestPick.bestTrophyTier === 'legendary_trophy') legendCount += 1;
      if (bestPick.source === 'rift') riftCount += 1;
      if (isApexRarity(bestPick.rarity)) apexCount += 1;
    }

    const finalRem = getRemaining();
    if (
      finalRem.remLegend > 0 || finalRem.remGiant > 0 || finalRem.remVariantsCount > 0 ||
      finalRem.remSpirit > 0 || finalRem.remRift > 0 || finalRem.remApex > 0 ||
      finalRem.remNative > 0 || finalRem.remDiverse > 0
    ) {
      return null;
    }

    // Fill any remaining free slots with highest-score available fish
    for (const c of sortedAll) {
      if (chosen.length >= capacity) break;
      if (used.has(c.key)) continue;
      chosen.push(c);
      used.add(c.key);
    }
    return chosen;
  };

  const bestHolder: {
    value: {
      chosen: T[];
      guardianId: string | null;
      isCurrentGuardian: boolean;
      evalScore: ArrangeEvalScore;
    } | null;
  } = { value: null };

  const consider = (
    chosen: T[],
    guardian: { id: string | null; affinityVariant: VariantTypeId | null; score: number; isCurrent: boolean },
    skipRefine = false,
  ) => {
    const res = skipRefine
      ? { chosen, evalScore: evalArrangement(chosen, guardian.affinityVariant, guardian.score) }
      : refineWithSwaps(chosen, guardian.affinityVariant, guardian.score);
    const curBest = bestHolder.value;
    if (!curBest) {
      bestHolder.value = {
        chosen: res.chosen,
        guardianId: guardian.id,
        isCurrentGuardian: guardian.isCurrent,
        evalScore: res.evalScore,
      };
      return;
    }
    // If replacing an existing manually assigned guardian, only switch when the idle spirit unlocks strictly higher synergy
    if (curBest.isCurrentGuardian && !guardian.isCurrent) {
      const synergyDelta =
        (res.evalScore.totalSynergyBonusPct - curBest.evalScore.totalSynergyBonusPct) ||
        (res.evalScore.activeSynergyCount - curBest.evalScore.activeSynergyCount);
      if (synergyDelta <= 0) return;
    }
    if (compareArrangeScore(res.evalScore, curBest.evalScore) > 0) {
      bestHolder.value = {
        chosen: res.chosen,
        guardianId: guardian.id,
        isCurrentGuardian: guardian.isCurrent,
        evalScore: res.evalScore,
      };
    }
  };

  const canFourHue = variantCounts.size >= 4;
  const canVoidSanctuary = totalRifts >= 2;
  const canApex = totalApex >= 3;
  const canNative = nativeBiomeCandidates.length > 0;
  const canDiverse = biomeBuckets.size >= 5;
  const giantModes: Array<0 | 1 | 2> =
    totalGiants >= 3
      ? (totalLegendGiants >= 1 ? [2, 1, 0] : [1, 0])
      : [0];

  for (const guardian of guardianOptions) {
    // Seed 0: pure score-greedy baseline refined with swaps
    consider(sortedAll.slice(0, capacity), guardian);

    const canSpiritAffinity = Boolean(
      guardian.affinityVariant && (variantCounts.get(guardian.affinityVariant) ?? 0) >= 2,
    );

    const goals: SynergyGoalSpec[] = [];
    for (const wantGiant of giantModes) {
      for (const wantFourHue of canFourHue ? [true, false] : [false]) {
        for (const wantSpiritAffinity of canSpiritAffinity ? [true, false] : [false]) {
          for (const wantVoidSanctuary of canVoidSanctuary ? [true, false] : [false]) {
            for (const wantApex of canApex ? [true, false] : [false]) {
              for (const wantNativeBiome of canNative ? [true, false] : [false]) {
                for (const wantDiverseWaters of canDiverse ? [true, false] : [false]) {
                  const minSlots = minSlotsRequiredForRemaining({
                    remRift: wantVoidSanctuary ? 2 : 0,
                    remNative: wantNativeBiome ? 4 : 0,
                    remDiverse: wantDiverseWaters ? 5 : 0,
                    hasNativeInChosen: false,
                    remVariantsCount: wantFourHue ? 4 : 0,
                    remSpirit: wantSpiritAffinity ? 2 : 0,
                    spiritVariantStillMissingInFourHue: Boolean(wantFourHue && wantSpiritAffinity),
                    hasGrandSlamInPool,
                    remGiant: wantGiant >= 1 ? 3 : 0,
                    remLegend: wantGiant === 2 ? 1 : 0,
                    remApex: wantApex ? 3 : 0,
                  });
                  if (minSlots > capacity) continue;

                  const targetBonusPct =
                    (wantGiant === 2 ? 28 : wantGiant === 1 ? 18 : 0) +
                    (wantFourHue ? 22 : 0) +
                    (wantSpiritAffinity ? 16 : 0) +
                    (wantVoidSanctuary ? 15 : 0) +
                    (wantApex ? 14 : 0) +
                    (wantNativeBiome ? 12 : 0) +
                    (wantDiverseWaters ? 10 : 0);
                  if (targetBonusPct === 0) continue;

                  const targetCount =
                    (wantGiant > 0 ? 1 : 0) +
                    (wantFourHue ? 1 : 0) +
                    (wantSpiritAffinity ? 1 : 0) +
                    (wantVoidSanctuary ? 1 : 0) +
                    (wantApex ? 1 : 0) +
                    (wantNativeBiome ? 1 : 0) +
                    (wantDiverseWaters ? 1 : 0);

                  goals.push({
                    wantGiant,
                    wantFourHue,
                    wantSpiritAffinity,
                    wantVoidSanctuary,
                    wantApex,
                    wantNativeBiome,
                    wantDiverseWaters,
                    targetBonusPct,
                    targetCount,
                  });
                }
              }
            }
          }
        }
      }
    }

    goals.sort((a, b) => (b.targetBonusPct - a.targetBonusPct) || (b.targetCount - a.targetCount));

    let bestBonusForGuardian = bestHolder.value ? bestHolder.value.evalScore.totalSynergyBonusPct : 0;
    for (const goal of goals) {
      if (goal.targetBonusPct < bestBonusForGuardian) break;

      const biomesToTry: Array<string | null> = goal.wantNativeBiome ? nativeBiomeCandidates : [null];
      for (const targetBiome of biomesToTry) {
        for (const mode of ['overlap', 'scarcity'] as const) {
          const constructed = constructForGoal(goal, targetBiome, guardian.affinityVariant, mode);
          if (!constructed) continue;
          consider(constructed, guardian);
          const updatedBest = bestHolder.value;
          if (updatedBest && updatedBest.evalScore.totalSynergyBonusPct > bestBonusForGuardian) {
            bestBonusForGuardian = updatedBest.evalScore.totalSynergyBonusPct;
          }
        }
      }
    }
  }

  const bestSnapshot = bestHolder.value;
  const finalChosen: T[] = (bestSnapshot ? bestSnapshot.chosen : sortedAll.slice(0, capacity)).sort(
    (a, b) =>
      (b.estimatedScore - a.estimatedScore) ||
      (TROPHY_TIER_RANK[b.bestTrophyTier] - TROPHY_TIER_RANK[a.bestTrophyTier]),
  );
  const finalEval = bestSnapshot ? bestSnapshot.evalScore : evalArrangement(finalChosen, null, 0);

  return {
    chosen: finalChosen,
    guardianId: bestSnapshot ? bestSnapshot.guardianId : (guardianOptions[0]?.id ?? null),
    totalSynergyBonusPct: finalEval.totalSynergyBonusPct,
    activeSynergyCount: finalEval.activeSynergyCount,
    baseScore: finalEval.baseScore,
    finalScore: finalEval.finalScore,
  };
}

export async function autoArrangeAquariumTank(playerId: string, tankIndex: number) {
  await withPlayerLock(playerId, async () => {
    await db.transaction(async (tx) => {
      const { stateRow, tankRows } = await ensurePlayerAquariumRowsTx(tx, playerId);
      if (tankIndex < 1 || tankIndex > Number(stateRow.unlockedTanks ?? 1)) {
        throw new AppError('TANK_LOCKED', '该展缸尚未解锁。', 400);
      }
      const tank = tankRows.find((t: any) => Number(t.tankIndex) === tankIndex);
      if (!tank) throw new AppError('TANK_NOT_FOUND', '未找到目标展缸。', 404);
      const themeId: AquariumThemeId = isValidAquariumThemeId(tank.themeId) ? tank.themeId : 'coral_sunlight';
      const capacity = Number(tank.capacity ?? 6);

      // Clear target tank's entries temporarily in memory so its own fish are eligible for optimal re-selection
      const otherTanks = tankRows.filter((t: any) => Number(t.tankIndex) !== tankIndex);
      const [candidates, spirits] = await Promise.all([
        buildPlayerExhibitionCandidates(tx, playerId, themeId, otherTanks),
        tx.select().from(schema.playerSeaSpirits).where(eq(schema.playerSeaSpirits.playerId, playerId)),
      ]);
      const available = candidates.filter((c) => c.placedTankIndex === null);
      if (available.length === 0) {
        throw new AppError('NO_AVAILABLE_FISH', '暂无可放入的空闲收藏鱼，快去垂钓点亮更多图鉴或异色标本吧！', 400);
      }

      const usedSpiritIds = new Set(
        otherTanks.map((t: any) => t.guardianSpiritId).filter(Boolean),
      );
      const toGuardianInput = (sp: any): AutoArrangeGuardianInput | null => {
        const def = SEA_SPIRIT_SPECIES_MAP.get(sp.speciesId);
        if (!def) return null;
        return {
          id: sp.id,
          affinityVariant: def.affinityVariant,
          score: computeGuardianSpiritScore({
            tier: def.tier,
            level: sp.level,
            stars: sp.stars,
            isShiny: sp.isShiny,
          }),
        };
      };

      let fixedGuardian: AutoArrangeGuardianInput | null = null;
      if (tank.guardianSpiritId) {
        const currentSp = spirits.find((sp: any) => sp.id === tank.guardianSpiritId);
        if (currentSp) fixedGuardian = toGuardianInput(currentSp);
      }
      const idleGuardians: AutoArrangeGuardianInput[] = spirits
        .filter((sp: any) => !usedSpiritIds.has(sp.id) && sp.id !== tank.guardianSpiritId)
        .map(toGuardianInput)
        .filter((x: AutoArrangeGuardianInput | null): x is AutoArrangeGuardianInput => x !== null);

      const arranged = selectOptimalAquariumArrangement({
        available,
        capacity,
        fixedGuardian,
        idleGuardians,
      });

      const nowIso = new Date().toISOString();
      const nextEntries: schema.AquariumTankEntry[] = arranged.chosen.map((c, idx) => ({
        slot: idx,
        source: c.source,
        fishId: c.fishId,
        variantType: c.variantType,
        addedAt: nowIso,
      }));
      const nextGuardianId = arranged.guardianId ?? tank.guardianSpiritId ?? null;

      await tx.update(schema.playerAquariumTanks)
        .set({ entries: nextEntries, guardianSpiritId: nextGuardianId, updatedAt: new Date() })
        .where(and(
          eq(schema.playerAquariumTanks.playerId, playerId),
          eq(schema.playerAquariumTanks.tankIndex, tankIndex),
        ));
      tank.entries = nextEntries;
      tank.guardianSpiritId = nextGuardianId;
      await recalculateAndPersistScoreTx(tx, playerId, tankRows, Number(stateRow.unlockedTanks ?? 1));
    });
  });

  return getPlayerAquariumOverview(playerId);
}

export async function setTankGuardianSpirit(playerId: string, tankIndex: number, spiritId: string | null) {
  await withPlayerLock(playerId, async () => {
    await db.transaction(async (tx) => {
      const { stateRow, tankRows } = await ensurePlayerAquariumRowsTx(tx, playerId);
      if (tankIndex < 1 || tankIndex > Number(stateRow.unlockedTanks ?? 1)) {
        throw new AppError('TANK_LOCKED', '该展缸尚未解锁。', 400);
      }
      const tank = tankRows.find((t: any) => Number(t.tankIndex) === tankIndex);
      if (!tank) throw new AppError('TANK_NOT_FOUND', '未找到目标展缸。', 404);

      if (spiritId) {
        const sp = (await tx
          .select({ id: schema.playerSeaSpirits.id })
          .from(schema.playerSeaSpirits)
          .where(and(eq(schema.playerSeaSpirits.id, spiritId), eq(schema.playerSeaSpirits.playerId, playerId)))
          .limit(1))[0];
        if (!sp) throw new AppError('SPIRIT_NOT_FOUND', '未找到该海灵。', 404);

        // If assigned to another tank, seamlessly move it to this tank
        for (const other of tankRows) {
          if (Number(other.tankIndex) !== tankIndex && other.guardianSpiritId === spiritId) {
            await tx.update(schema.playerAquariumTanks)
              .set({ guardianSpiritId: null, updatedAt: new Date() })
              .where(and(
                eq(schema.playerAquariumTanks.playerId, playerId),
                eq(schema.playerAquariumTanks.tankIndex, other.tankIndex),
              ));
            other.guardianSpiritId = null;
          }
        }
      }

      await tx.update(schema.playerAquariumTanks)
        .set({ guardianSpiritId: spiritId, updatedAt: new Date() })
        .where(and(
          eq(schema.playerAquariumTanks.playerId, playerId),
          eq(schema.playerAquariumTanks.tankIndex, tankIndex),
        ));
      tank.guardianSpiritId = spiritId;
      await recalculateAndPersistScoreTx(tx, playerId, tankRows, Number(stateRow.unlockedTanks ?? 1));
    });
  });

  return getPlayerAquariumOverview(playerId);
}

export async function updateAquariumSettings(
  playerId: string,
  params: {
    hallName?: string;
    hallMotto?: string;
    isPublic?: boolean;
    tankIndex?: number;
    tankName?: string;
    themeId?: string;
  },
) {
  await withPlayerLock(playerId, async () => {
    await db.transaction(async (tx) => {
      const { stateRow, tankRows } = await ensurePlayerAquariumRowsTx(tx, playerId);
      const stateUpdates: Record<string, unknown> = {};
      if (typeof params.hallName === 'string') {
        const trimmed = params.hallName.trim().slice(0, 28);
        if (trimmed.length < 2) throw new AppError('INVALID_INPUT', '馆名至少需要 2 个字符。', 400);
        stateUpdates.hallName = trimmed;
      }
      if (typeof params.hallMotto === 'string') {
        stateUpdates.hallMotto = params.hallMotto.trim().slice(0, 72);
      }
      if (typeof params.isPublic === 'boolean') {
        stateUpdates.isPublic = params.isPublic;
      }
      if (Object.keys(stateUpdates).length > 0) {
        stateUpdates.updatedAt = new Date();
        await tx.update(schema.playerAquariumState)
          .set(stateUpdates)
          .where(eq(schema.playerAquariumState.playerId, playerId));
      }

      if (params.tankIndex !== undefined) {
        const tankIndex = Math.floor(Number(params.tankIndex));
        const tank = tankRows.find((t: any) => Number(t.tankIndex) === tankIndex);
        if (!tank) throw new AppError('TANK_NOT_FOUND', '未找到目标展缸。', 404);
        const tankUpdates: Record<string, unknown> = {};
        if (typeof params.tankName === 'string') {
          const trimmed = params.tankName.trim().slice(0, 20);
          if (trimmed.length < 1) throw new AppError('INVALID_INPUT', '展缸名称不能为空。', 400);
          tankUpdates.name = trimmed;
          tank.name = trimmed;
        }
        if (typeof params.themeId === 'string') {
          if (!isValidAquariumThemeId(params.themeId)) {
            throw new AppError('INVALID_THEME', '无效的水景生态主题。', 400);
          }
          const unlocked = new Set<string>(Array.isArray(stateRow.unlockedThemes) ? stateRow.unlockedThemes : ['coral_sunlight']);
          unlocked.add('coral_sunlight');
          if (!unlocked.has(params.themeId)) {
            throw new AppError('THEME_LOCKED', '尚未解锁该水景生态主题，请先在海韵商店解锁。', 400);
          }
          tankUpdates.themeId = params.themeId;
          tank.themeId = params.themeId;
        }
        if (Object.keys(tankUpdates).length > 0) {
          tankUpdates.updatedAt = new Date();
          await tx.update(schema.playerAquariumTanks)
            .set(tankUpdates)
            .where(and(
              eq(schema.playerAquariumTanks.playerId, playerId),
              eq(schema.playerAquariumTanks.tankIndex, tankIndex),
            ));
          await recalculateAndPersistScoreTx(tx, playerId, tankRows, Number(stateRow.unlockedTanks ?? 1));
        }
      }
    });
  });

  return getPlayerAquariumOverview(playerId);
}

export async function unlockAquariumTank(playerId: string) {
  await withPlayerLock(playerId, async () => {
    await db.transaction(async (tx) => {
      const { stateRow } = await ensurePlayerAquariumRowsTx(tx, playerId);
      const cur = Number(stateRow.unlockedTanks ?? 1);
      if (cur >= 3) throw new AppError('MAX_TANKS', '已解锁全部 3 座展缸。', 400);
      const nextIndex = cur + 1;
      const rule = AQUARIUM_TANK_UNLOCK_COSTS[nextIndex];
      if (!rule) throw new AppError('MAX_TANKS', '已达到展缸上限。', 400);
      if (Number(stateRow.totalEcologyScore ?? 0) < rule.requiredScore) {
        throw new AppError('SCORE_TOO_LOW', `需要全馆生态灵韵分达到 ${rule.requiredScore.toLocaleString('zh-CN')} 分方可扩建第 ${nextIndex} 号展缸。`, 400);
      }
      if (Number(stateRow.pearlEssence ?? 0) < rule.pearlCost) {
        throw new AppError('INSUFFICIENT_PEARL', `海韵珠华不足（需要 ${rule.pearlCost}）。`, 400);
      }

      await tx.update(schema.playerAquariumState)
        .set({
          unlockedTanks: nextIndex,
          pearlEssence: sql`${schema.playerAquariumState.pearlEssence} - ${rule.pearlCost}`,
          updatedAt: new Date(),
        })
        .where(eq(schema.playerAquariumState.playerId, playerId));

      await tx.insert(schema.playerAquariumTanks).values({
        playerId,
        tankIndex: nextIndex,
        name: rule.defaultName,
        themeId: 'coral_sunlight',
        capacity: 6,
        entries: [],
      }).onConflictDoNothing();
    });
  });

  return getPlayerAquariumOverview(playerId);
}

export async function expandAquariumTankCapacity(playerId: string, tankIndex: number) {
  await withPlayerLock(playerId, async () => {
    await db.transaction(async (tx) => {
      const { stateRow, tankRows } = await ensurePlayerAquariumRowsTx(tx, playerId);
      if (tankIndex < 1 || tankIndex > Number(stateRow.unlockedTanks ?? 1)) {
        throw new AppError('TANK_LOCKED', '该展缸尚未解锁。', 400);
      }
      const tank = tankRows.find((t: any) => Number(t.tankIndex) === tankIndex);
      if (!tank) throw new AppError('TANK_NOT_FOUND', '未找到目标展缸。', 404);
      const rule = AQUARIUM_CAPACITY_UPGRADES[Number(tank.capacity ?? 6)];
      if (!rule) throw new AppError('MAX_CAPACITY', '该展缸已达最大容量（12 席）。', 400);
      if (Number(stateRow.pearlEssence ?? 0) < rule.pearlCost) {
        throw new AppError('INSUFFICIENT_PEARL', `海韵珠华不足（需要 ${rule.pearlCost}）。`, 400);
      }

      await tx.update(schema.playerAquariumState)
        .set({
          pearlEssence: sql`${schema.playerAquariumState.pearlEssence} - ${rule.pearlCost}`,
          updatedAt: new Date(),
        })
        .where(eq(schema.playerAquariumState.playerId, playerId));

      await tx.update(schema.playerAquariumTanks)
        .set({ capacity: rule.nextCapacity, updatedAt: new Date() })
        .where(and(
          eq(schema.playerAquariumTanks.playerId, playerId),
          eq(schema.playerAquariumTanks.tankIndex, tankIndex),
        ));
    });
  });

  return getPlayerAquariumOverview(playerId);
}

export async function unlockAquariumTheme(playerId: string, themeId: string) {
  if (!isValidAquariumThemeId(themeId)) {
    throw new AppError('INVALID_THEME', '无效的水景生态主题。', 400);
  }
  const def = AQUARIUM_THEME_MAP.get(themeId)!;

  await withPlayerLock(playerId, async () => {
    await db.transaction(async (tx) => {
      const { stateRow } = await ensurePlayerAquariumRowsTx(tx, playerId);
      const unlocked = new Set<string>(Array.isArray(stateRow.unlockedThemes) ? stateRow.unlockedThemes : ['coral_sunlight']);
      unlocked.add('coral_sunlight');
      if (unlocked.has(themeId)) {
        throw new AppError('ALREADY_UNLOCKED', '已拥有该水景生态主题。', 400);
      }
      if (Number(stateRow.pearlEssence ?? 0) < def.pearlCost) {
        throw new AppError('INSUFFICIENT_PEARL', `海韵珠华不足（需要 ${def.pearlCost}）。`, 400);
      }
      unlocked.add(themeId);
      await tx.update(schema.playerAquariumState)
        .set({
          unlockedThemes: [...unlocked],
          pearlEssence: sql`${schema.playerAquariumState.pearlEssence} - ${def.pearlCost}`,
          updatedAt: new Date(),
        })
        .where(eq(schema.playerAquariumState.playerId, playerId));
    });
  });

  return getPlayerAquariumOverview(playerId);
}

export async function harvestAquariumIncome(playerId: string) {
  let harvested = { pearlEssence: 0, phantomGleam: 0, spiritDew: 0 };

  await withPlayerLock(playerId, async () => {
    await db.transaction(async (tx) => {
      const { stateRow, tankRows } = await ensurePlayerAquariumRowsTx(tx, playerId);
      const { totalScore } = await recalculateAndPersistScoreTx(tx, playerId, tankRows, Number(stateRow.unlockedTanks ?? 1));
      const now = new Date();
      const preview = computeAquariumHarvestPreview(totalScore, stateRow.lastHarvestAt, now);
      if (!preview.canHarvest) {
        throw new AppError('NOTHING_TO_HARVEST', '海馆灵气尚在凝聚中，请先放鱼入馆或稍后再来收取。', 400);
      }

      harvested = {
        pearlEssence: preview.pendingPearl,
        phantomGleam: preview.pendingGleam,
        spiritDew: preview.pendingDew,
      };

      await tx.update(schema.playerAquariumState)
        .set({
          pearlEssence: sql`${schema.playerAquariumState.pearlEssence} + ${harvested.pearlEssence}`,
          lastHarvestAt: now,
          updatedAt: now,
        })
        .where(eq(schema.playerAquariumState.playerId, playerId));

      if (harvested.phantomGleam > 0) {
        await tx.insert(schema.playerVariantState)
          .values({ playerId, phantomGleam: harvested.phantomGleam })
          .onConflictDoUpdate({
            target: schema.playerVariantState.playerId,
            set: {
              phantomGleam: sql`${schema.playerVariantState.phantomGleam} + ${harvested.phantomGleam}`,
              updatedAt: now,
            },
          });
      }

      if (harvested.spiritDew > 0) {
        await tx.insert(schema.playerSpiritState)
          .values({ playerId, spiritDew: harvested.spiritDew })
          .onConflictDoUpdate({
            target: schema.playerSpiritState.playerId,
            set: {
              spiritDew: sql`${schema.playerSpiritState.spiritDew} + ${harvested.spiritDew}`,
              updatedAt: now,
            },
          });
      }
    });
  });

  const overview = await getPlayerAquariumOverview(playerId);
  return { harvested, overview };
}

export async function buyAquariumShopItem(playerId: string, itemId: string) {
  const item = AQUARIUM_SHOP_ITEMS.find((i) => i.id === itemId);
  if (!item) throw new AppError('ITEM_NOT_FOUND', '未找到该海韵兑换商品。', 404);

  await withPlayerLock(playerId, async () => {
    await db.transaction(async (tx) => {
      const { stateRow } = await ensurePlayerAquariumRowsTx(tx, playerId);
      const now = new Date();
      const weekKey = currentChinaWeekKey(now);
      const shopMap: Record<string, number> =
        stateRow.shopPurchases && typeof stateRow.shopPurchases === 'object'
          ? { ...(stateRow.shopPurchases as Record<string, number>) }
          : {};
      const key = `${weekKey}:${item.id}`;
      const bought = Math.max(0, Number(shopMap[key] ?? 0));
      if (bought >= item.weeklyLimit) {
        throw new AppError('WEEKLY_LIMIT', `「${item.name}」本周已达限购上限（${item.weeklyLimit} 次）。`, 400);
      }
      if (Number(stateRow.pearlEssence ?? 0) < item.pearlCost) {
        throw new AppError('INSUFFICIENT_PEARL', `海韵珠华不足（需要 ${item.pearlCost}）。`, 400);
      }

      shopMap[key] = bought + 1;
      await tx.update(schema.playerAquariumState)
        .set({
          pearlEssence: sql`${schema.playerAquariumState.pearlEssence} - ${item.pearlCost}`,
          shopPurchases: shopMap,
          updatedAt: now,
        })
        .where(eq(schema.playerAquariumState.playerId, playerId));

      if (item.reward.phantomGleam) {
        await tx.insert(schema.playerVariantState)
          .values({ playerId, phantomGleam: item.reward.phantomGleam })
          .onConflictDoUpdate({
            target: schema.playerVariantState.playerId,
            set: {
              phantomGleam: sql`${schema.playerVariantState.phantomGleam} + ${item.reward.phantomGleam}`,
              updatedAt: now,
            },
          });
      }

      if (item.reward.spiritDew || item.reward.normalEggs || item.reward.rareEggs) {
        await tx.insert(schema.playerSpiritState)
          .values({
            playerId,
            spiritDew: item.reward.spiritDew ?? 0,
            normalEggs: item.reward.normalEggs ?? 0,
            rareEggs: item.reward.rareEggs ?? 0,
          })
          .onConflictDoUpdate({
            target: schema.playerSpiritState.playerId,
            set: {
              spiritDew: sql`${schema.playerSpiritState.spiritDew} + ${item.reward.spiritDew ?? 0}`,
              normalEggs: sql`${schema.playerSpiritState.normalEggs} + ${item.reward.normalEggs ?? 0}`,
              rareEggs: sql`${schema.playerSpiritState.rareEggs} + ${item.reward.rareEggs ?? 0}`,
              updatedAt: now,
            },
          });
      }

      if (item.reward.giantBait) {
        const baitState = await loadPlayerSpecialBaitState(playerId, tx);
        baitState.inventory.giant_bait = (baitState.inventory.giant_bait ?? 0) + item.reward.giantBait;
        await savePlayerSpecialBaitState(playerId, baitState, tx);
      }
    });
  });

  const overview = await getPlayerAquariumOverview(playerId);
  return { purchased: item, overview };
}

export async function claimAquariumMilestone(playerId: string, milestoneId: string) {
  const milestone = AQUARIUM_MILESTONES.find((m) => m.id === milestoneId);
  if (!milestone) throw new AppError('MILESTONE_NOT_FOUND', '未找到该馆藏里程碑。', 404);

  await withPlayerLock(playerId, async () => {
    await db.transaction(async (tx) => {
      const { stateRow, tankRows } = await ensurePlayerAquariumRowsTx(tx, playerId);
      const { totalScore } = await recalculateAndPersistScoreTx(tx, playerId, tankRows, Number(stateRow.unlockedTanks ?? 1));
      const claimed = new Set<string>(Array.isArray(stateRow.claimedMilestones) ? stateRow.claimedMilestones : []);
      if (claimed.has(milestone.id)) {
        throw new AppError('ALREADY_CLAIMED', '该里程碑奖励已领取。', 400);
      }
      if (totalScore < milestone.requiredScore) {
        throw new AppError('MILESTONE_NOT_REACHED', `需要全馆生态灵韵分达到 ${milestone.requiredScore.toLocaleString('zh-CN')} 分。`, 400);
      }
      claimed.add(milestone.id);
      const now = new Date();
      await tx.update(schema.playerAquariumState)
        .set({
          claimedMilestones: [...claimed],
          pearlEssence: sql`${schema.playerAquariumState.pearlEssence} + ${milestone.rewards.pearlEssence ?? 0}`,
          updatedAt: now,
        })
        .where(eq(schema.playerAquariumState.playerId, playerId));

      if (milestone.rewards.normalEggs || milestone.rewards.rareEggs) {
        await tx.insert(schema.playerSpiritState)
          .values({
            playerId,
            normalEggs: milestone.rewards.normalEggs ?? 0,
            rareEggs: milestone.rewards.rareEggs ?? 0,
          })
          .onConflictDoUpdate({
            target: schema.playerSpiritState.playerId,
            set: {
              normalEggs: sql`${schema.playerSpiritState.normalEggs} + ${milestone.rewards.normalEggs ?? 0}`,
              rareEggs: sql`${schema.playerSpiritState.rareEggs} + ${milestone.rewards.rareEggs ?? 0}`,
              updatedAt: now,
            },
          });
      }

      if (milestone.rewards.titleId) {
        await grantPlayerSpecialTitleTx(tx, playerId, milestone.rewards.titleId);
      }
      if (milestone.rewards.avatarFrameId) {
        await unlockPlayerAvatarFrameTx(tx, playerId, milestone.rewards.avatarFrameId);
      }
    });
  });

  const overview = await getPlayerAquariumOverview(playerId);
  return { claimed: milestone, overview };
}

export async function getAquariumShowcaseLeaderboard(
  viewerId: string,
  sortBy: 'score' | 'likes' = 'score',
  limit = 30,
) {
  await ensureAquariumTables();
  const safeLimit = Math.max(5, Math.min(50, Math.floor(Number(limit || 30))));
  const excludedIds = await loadLeaderboardExcluded();
  const orderCol = sortBy === 'likes'
    ? desc(schema.playerAquariumState.totalLikes)
    : desc(schema.playerAquariumState.totalEcologyScore);

  const rows = await db
    .select({
      playerId: schema.playerAquariumState.playerId,
      hallName: schema.playerAquariumState.hallName,
      hallMotto: schema.playerAquariumState.hallMotto,
      unlockedTanks: schema.playerAquariumState.unlockedTanks,
      totalEcologyScore: schema.playerAquariumState.totalEcologyScore,
      totalLikes: schema.playerAquariumState.totalLikes,
      nickname: schema.players.nickname,
      level: schema.players.level,
      avatarId: schema.players.avatarId,
    })
    .from(schema.playerAquariumState)
    .innerJoin(schema.players, eq(schema.players.id, schema.playerAquariumState.playerId))
    .where(and(
      eq(schema.playerAquariumState.isPublic, true),
      sql`${schema.playerAquariumState.totalEcologyScore} > 0`,
    ))
    .orderBy(orderCol, desc(schema.playerAquariumState.totalEcologyScore))
    .limit(safeLimit + excludedIds.size);

  const filtered = rows.filter((r) => !excludedIds.has(r.playerId)).slice(0, safeLimit);
  const playerIds = filtered.map((r) => r.playerId);
  const today = chinaDateString(new Date());

  const [titleMap, frameMap, reincMap, tankRows, likesToday, catalog] = await Promise.all([
    loadEquippedTitleMap(playerIds),
    loadEquippedAvatarFrameMap(playerIds),
    loadReincarnationRoundMap(playerIds),
    playerIds.length > 0
      ? db.select().from(schema.playerAquariumTanks).where(inArray(schema.playerAquariumTanks.playerId, playerIds))
      : Promise.resolve([]),
    playerIds.length > 0
      ? db.select({ hostId: schema.playerAquariumLikes.hostId })
          .from(schema.playerAquariumLikes)
          .where(and(
            eq(schema.playerAquariumLikes.visitorId, viewerId),
            eq(schema.playerAquariumLikes.likeDate, today),
            inArray(schema.playerAquariumLikes.hostId, playerIds),
          ))
      : Promise.resolve([]),
    loadAquariumCatalog(db),
  ]);

  const likedHostSet = new Set(likesToday.map((l) => l.hostId));
  const tanksByPlayer = new Map<string, Array<typeof schema.playerAquariumTanks.$inferSelect>>();
  for (const tk of tankRows) {
    const arr = tanksByPlayer.get(tk.playerId) ?? [];
    arr.push(tk);
    tanksByPlayer.set(tk.playerId, arr);
  }

  const items = filtered.map((r, idx) => {
    const frameId = frameMap.get(r.playerId) ?? null;
    const avatar = resolveAvatarInfo(r.avatarId, null, frameId);
    const pTanks = (tanksByPlayer.get(r.playerId) ?? []).sort((a, b) => a.tankIndex - b.tankIndex);
    const previews: Array<{ imagePath: string; name: string; variantType: string | null; source: string }> = [];
    let fishCount = 0;
    for (const tk of pTanks) {
      const entries = Array.isArray(tk.entries) ? tk.entries : [];
      fishCount += entries.length;
      for (const e of entries) {
        if (previews.length >= 4) break;
        if (e.source === 'rift') {
          const rf = VOID_RIFT_FISH_MAP.get(e.fishId);
          if (rf) previews.push({ imagePath: rf.imagePath, name: rf.name, variantType: null, source: 'rift' });
        } else {
          const cf = catalog.fishById.get(e.fishId);
          if (cf) previews.push({ imagePath: cf.imagePath, name: cf.name, variantType: e.variantType ?? null, source: e.source });
        }
      }
    }
    const tier = computeAquariumHallTier(Number(r.totalEcologyScore ?? 0));
    return {
      rank: idx + 1,
      playerId: r.playerId,
      nickname: r.nickname,
      level: r.level,
      reincarnationRound: reincMap.get(r.playerId) ?? 0,
      avatarUrl: avatar.imagePath,
      avatarFrame: frameId,
      title: titleMap.get(r.playerId) ?? null,
      hallName: r.hallName,
      hallMotto: r.hallMotto,
      hallTierName: tier.name,
      hallTierLevel: tier.level,
      unlockedTanks: r.unlockedTanks,
      fishCount,
      totalEcologyScore: Number(r.totalEcologyScore ?? 0),
      totalLikes: Number(r.totalLikes ?? 0),
      isSelf: r.playerId === viewerId,
      likedToday: likedHostSet.has(r.playerId),
      previews,
    };
  });

  return { sortBy, items };
}

export async function visitPlayerAquarium(viewerId: string, hostPlayerId: string) {
  await ensureAquariumTables();
  const hostState = (await db
    .select()
    .from(schema.playerAquariumState)
    .where(eq(schema.playerAquariumState.playerId, hostPlayerId))
    .limit(1))[0];
  if (!hostState) {
    throw new AppError('AQUARIUM_NOT_FOUND', '该玩家尚未开启奥术水族馆。', 404);
  }
  if (!hostState.isPublic && hostPlayerId !== viewerId) {
    throw new AppError('AQUARIUM_PRIVATE', '馆主已将此海馆设为私密参观状态。', 403);
  }

  const today = chinaDateString(new Date());
  const [hostPlayerRows, hostTanks, viewerStateRows, likeRows, titleMap, frameMap, reincMap] = await Promise.all([
    db.select({
      id: schema.players.id,
      nickname: schema.players.nickname,
      level: schema.players.level,
      avatarId: schema.players.avatarId,
    }).from(schema.players).where(eq(schema.players.id, hostPlayerId)).limit(1),
    db.select().from(schema.playerAquariumTanks).where(eq(schema.playerAquariumTanks.playerId, hostPlayerId)),
    db.select().from(schema.playerAquariumState).where(eq(schema.playerAquariumState.playerId, viewerId)).limit(1),
    db.select().from(schema.playerAquariumLikes).where(and(
      eq(schema.playerAquariumLikes.visitorId, viewerId),
      eq(schema.playerAquariumLikes.hostId, hostPlayerId),
      eq(schema.playerAquariumLikes.likeDate, today),
    )).limit(1),
    loadEquippedTitleMap([hostPlayerId]),
    loadEquippedAvatarFrameMap([hostPlayerId]),
    loadReincarnationRoundMap([hostPlayerId]),
  ]);

  const hostPlayer = hostPlayerRows[0];
  if (!hostPlayer) throw new AppError('PLAYER_NOT_FOUND', '未找到该馆主。', 404);
  hostTanks.sort((a, b) => Number(a.tankIndex) - Number(b.tankIndex));

  const { resolvedTanks, totalScore, activeBonuses } = await buildResolvedTanksAndTotalScore(
    db,
    hostPlayerId,
    hostTanks,
    Number(hostState.unlockedTanks ?? 1),
  );
  const hostFrameId = frameMap.get(hostPlayerId) ?? null;
  const avatar = resolveAvatarInfo(hostPlayer.avatarId, null, hostFrameId);
  const viewerState = viewerStateRows[0];
  const viewerLikesUsed = viewerState?.dailyVisitDate === today ? Number(viewerState.dailyVisitLikes ?? 0) : 0;

  return {
    host: {
      playerId: hostPlayerId,
      nickname: hostPlayer.nickname,
      level: hostPlayer.level,
      reincarnationRound: reincMap.get(hostPlayerId) ?? 0,
      avatarUrl: avatar.imagePath,
      avatarFrame: hostFrameId,
      title: titleMap.get(hostPlayerId) ?? null,
      hallName: hostState.hallName,
      hallMotto: hostState.hallMotto,
      totalEcologyScore: totalScore,
      totalLikes: Number(hostState.totalLikes ?? 0),
      hallTier: computeAquariumHallTier(totalScore),
      activeBonuses,
    },
    tanks: resolvedTanks,
    isSelf: hostPlayerId === viewerId,
    likedToday: likeRows.length > 0,
    visitorLikesRemaining: Math.max(0, AQUARIUM_DAILY_VISIT_LIKE_LIMIT - viewerLikesUsed),
  };
}

export async function likePlayerAquarium(visitorId: string, hostPlayerId: string) {
  if (visitorId === hostPlayerId) {
    throw new AppError('CANNOT_LIKE_SELF', '不能给自己的奥术水族馆赞赏哦，去串门拜访其他钓友吧！', 400);
  }
  await ensureAquariumTables();
  const today = chinaDateString(new Date());

  await withPlayerLock(visitorId, async () => {
    await db.transaction(async (tx) => {
      const { stateRow: visitorState } = await ensurePlayerAquariumRowsTx(tx, visitorId);
      const hostState = (await tx
        .select()
        .from(schema.playerAquariumState)
        .where(eq(schema.playerAquariumState.playerId, hostPlayerId))
        .limit(1))[0];
      if (!hostState || !hostState.isPublic) {
        throw new AppError('AQUARIUM_NOT_FOUND', '未找到公开参观的目标海馆。', 404);
      }

      const usedToday = visitorState.dailyVisitDate === today ? Number(visitorState.dailyVisitLikes ?? 0) : 0;
      if (usedToday >= AQUARIUM_DAILY_VISIT_LIKE_LIMIT) {
        throw new AppError('DAILY_LIKE_LIMIT', `今日串门赞赏次数已达上限（${AQUARIUM_DAILY_VISIT_LIKE_LIMIT} 次/日）。`, 400);
      }

      const existing = (await tx
        .select()
        .from(schema.playerAquariumLikes)
        .where(and(
          eq(schema.playerAquariumLikes.visitorId, visitorId),
          eq(schema.playerAquariumLikes.hostId, hostPlayerId),
          eq(schema.playerAquariumLikes.likeDate, today),
        ))
        .limit(1))[0];
      if (existing) {
        throw new AppError('ALREADY_LIKED', '今天已经赞赏过这座海馆啦，明天再来串门吧！', 400);
      }

      const now = new Date();
      await tx.insert(schema.playerAquariumLikes).values({
        visitorId,
        hostId: hostPlayerId,
        likeDate: today,
      });

      // Reward visitor
      await tx.update(schema.playerAquariumState)
        .set({
          pearlEssence: sql`${schema.playerAquariumState.pearlEssence} + ${AQUARIUM_LIKE_VISITOR_PEARL}`,
          dailyVisitDate: today,
          dailyVisitLikes: usedToday + 1,
          updatedAt: now,
        })
        .where(eq(schema.playerAquariumState.playerId, visitorId));

      await tx.insert(schema.playerVariantState)
        .values({ playerId: visitorId, phantomGleam: AQUARIUM_LIKE_VISITOR_GLEAM })
        .onConflictDoUpdate({
          target: schema.playerVariantState.playerId,
          set: {
            phantomGleam: sql`${schema.playerVariantState.phantomGleam} + ${AQUARIUM_LIKE_VISITOR_GLEAM}`,
            updatedAt: now,
          },
        });

      // Reward host
      await tx.update(schema.playerAquariumState)
        .set({
          totalLikes: sql`${schema.playerAquariumState.totalLikes} + 1`,
          pearlEssence: sql`${schema.playerAquariumState.pearlEssence} + ${AQUARIUM_LIKE_HOST_PEARL}`,
          updatedAt: now,
        })
        .where(eq(schema.playerAquariumState.playerId, hostPlayerId));
    });
  });

  const visit = await visitPlayerAquarium(visitorId, hostPlayerId);
  return {
    reward: {
      pearlEssence: AQUARIUM_LIKE_VISITOR_PEARL,
      phantomGleam: AQUARIUM_LIKE_VISITOR_GLEAM,
    },
    visit,
  };
}
