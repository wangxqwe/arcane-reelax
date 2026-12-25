import { and, asc, desc, eq, inArray, sql } from 'drizzle-orm';
import { db } from '../db/client.js';
import * as schema from '../db/schema.js';
import { AppError } from '../util/errors.js';
import { withPlayerLock } from './playerLock.js';
import { loadFishMasteryProtection } from '../routes/inventory.js';
import { ensureTrophyFishTables, rollSingleFishWeight, type TrophyTier } from './trophyFish.js';
import { fishRarityProbabilities } from '../config/fishingProbability.js';
import { RARITY_ORDER } from '../constants.js';
import { loadPlayerContext } from './playerState.js';
import { invalidatePlayerBondCache } from './fishpediaBonds.js';
import {
  computeEffectiveVariantHardPity,
  computeTrophyResonance,
  computeUnlockedDispatchSlots,
  computeVariantFishpediaBonuses,
  computeVariantPityReductionPct,
  computeVariantWeights,
  ensurePhantomTideTables,
  ensurePlayerVariantStateTx,
  loadPlayerGrandSlamFishIds,
  loadPlayerTrophySpeciesCount,
  loadPlayerVariantFishpediaBonuses,
  normalizeTrophyTier,
  persistVariantBatchTx,
  pickVariantType,
  VARIANT_GRAND_SLAM_MILESTONES,
  VARIANT_MILESTONES,
  VARIANT_TYPE_MAP,
  VARIANT_TYPES,
  type PendingVariantCatch,
  type TrophyResonanceSummary,
  type VariantFishpediaBonusSummary,
  type VariantTypeId,
} from './variantFish.js';

export type SpiritTier = 'fine' | 'legendary';
export type SpiritTraitId =
  | 'variant_scent'
  | 'swift_voyage'
  | 'mastery_hunter'
  | 'relic_nose'
  | 'giant_buddy'
  | 'light_rations';

export interface SeaSpiritSpeciesDef {
  id: string;
  name: string;
  title: string;
  tier: SpiritTier;
  affinityVariant: VariantTypeId;
  imagePath: string;
  description: string;
  preferredBiomes: readonly string[];
  /** Base variant rate multiplier bonus at Lv.1 0★ (grows with level & stars). */
  baseVariantBonus: number;
  /** Max variant rate bonus at Lv.60 5★. */
  maxVariantBonus: number;
  passiveLabel: string;
  passiveDesc: string;
}

export const SEA_SPIRIT_SPECIES: readonly SeaSpiritSpeciesDef[] = [
  {
    id: 'star_jelly',
    name: '星汐水母',
    title: '星海游灯',
    tier: 'fine',
    affinityVariant: 'starlight',
    imagePath: '/sea-spirits/star-jelly.webp?v=2',
    description: '体内闪烁微型星图的水母灵，擅长感知星辉系异色鱼的踪迹。',
    preferredBiomes: ['b_001', 'b_005', 'b_007', 'b_015'],
    baseVariantBonus: 0.08,
    maxVariantBonus: 0.18,
    passiveLabel: '星辉亲和',
    passiveDesc: '随行提升星辉变异权重与触发率；派遣星辉搜寻率 +20%。',
  },
  {
    id: 'glaze_otter',
    name: '琉璃海獭',
    title: '晶珠拾贝者',
    tier: 'fine',
    affinityVariant: 'glaze',
    imagePath: '/sea-spirits/glaze-otter.webp?v=2',
    description: '怀抱琉璃折射珠的俏皮海獭，最爱帮钓友搜罗各水域欠缺的专精鱼。',
    preferredBiomes: ['b_002', 'b_003', 'b_006', 'b_009'],
    baseVariantBonus: 0.08,
    maxVariantBonus: 0.18,
    passiveLabel: '专精拾遗',
    passiveDesc: '随行提升琉璃变异权重与触发率；派遣专精缺口鱼倾向额外 +25%。',
  },
  {
    id: 'gilded_crab',
    name: '衔金寄居蟹',
    title: '古潮藏壳客',
    tier: 'fine',
    affinityVariant: 'gilded_tide',
    imagePath: '/sea-spirits/gilded-crab.webp?v=2',
    description: '栖身鎏金古螺壳里的守财小蟹，巡游归来总能顺手捎回额外海灵露。',
    preferredBiomes: ['b_008', 'b_010', 'b_012', 'b_016'],
    baseVariantBonus: 0.08,
    maxVariantBonus: 0.18,
    passiveLabel: '古潮馈赠',
    passiveDesc: '随行提升古潮变异权重与触发率；派遣海灵露产出 +25%。',
  },
  {
    id: 'abyss_angler',
    name: '幽灯幼鱼',
    title: '暗渊微光',
    tier: 'fine',
    affinityVariant: 'abyss_shade',
    imagePath: '/sea-spirits/abyss-angler.webp?v=2',
    description: '顶着紫焰灵灯的深海小幼鱼，越是雷暴枯潮，它越精力充沛。',
    preferredBiomes: ['b_004', 'b_011', 'b_013', 'b_014'],
    baseVariantBonus: 0.08,
    maxVariantBonus: 0.18,
    passiveLabel: '逆风破雾',
    passiveDesc: '随行提升蚀影变异权重；强风/雷暴/枯潮下每杆 15% 概率多推进 1 格异色保底。',
  },
  {
    id: 'astral_whale',
    name: '天穹幼鲸',
    title: '星渊行者',
    tier: 'legendary',
    affinityVariant: 'starlight',
    imagePath: '/sea-spirits/astral-whale.webp?v=2',
    description: '背负星轨的袖珍天穹巨鲸，在晴朗与奥秘涌流中鸣唱即可引动星辉潮汐。',
    preferredBiomes: ['b_007', 'b_013', 'b_015', 'b_017'],
    baseVariantBonus: 0.14,
    maxVariantBonus: 0.30,
    passiveLabel: '星轨共鸣',
    passiveDesc: '随行大幅提升星辉变异率；晴朗/奥秘涌流下每杆 25% 概率多推进 1 格异色保底。',
  },
  {
    id: 'prism_seahorse',
    name: '幻棱海马',
    title: '折光秘使',
    tier: 'legendary',
    affinityVariant: 'glaze',
    imagePath: '/sea-spirits/prism-seahorse.webp?v=2',
    description: '由海晶雕琢而成的优雅海马灵，在雨幕与浓雾中常会捞起晶莹海灵露。',
    preferredBiomes: ['b_003', 'b_009', 'b_014', 'b_015'],
    baseVariantBonus: 0.14,
    maxVariantBonus: 0.30,
    passiveLabel: '雾雨凝露',
    passiveDesc: '随行大幅提升琉璃变异率；雨幕/浓雾下每杆 0.8% 概率额外拾得 1 份海灵露。',
  },
  {
    id: 'amber_turtle',
    name: '琥珀玄龟',
    title: '岁潮守望',
    tier: 'legendary',
    affinityVariant: 'gilded_tide',
    imagePath: '/sea-spirits/amber-turtle.webp?v=2',
    description: '背甲铭刻古潮铭文的袖珍玄龟，深谙洋流捷径，巡游极快且善寻沉宝。',
    preferredBiomes: ['b_010', 'b_012', 'b_016', 'b_017'],
    baseVariantBonus: 0.14,
    maxVariantBonus: 0.30,
    passiveLabel: '洋流捷径',
    passiveDesc: '随行大幅提升古潮变异率；自身派遣耗时 -15%，且炉岩碳带回概率翻倍。',
  },
  {
    id: 'void_wyrmling',
    name: '裂隙雏龙',
    title: '渊海秘嗣',
    tier: 'legendary',
    affinityVariant: 'abyss_shade',
    imagePath: '/sea-spirits/void-wyrmling.webp?v=2',
    description: '自深渊裂隙缝隙中游出的袖珍海龙，在高阶水域能嗅出最隐秘的蚀影生灵。',
    preferredBiomes: ['b_004', 'b_014', 'b_016', 'b_017'],
    baseVariantBonus: 0.14,
    maxVariantBonus: 0.30,
    passiveLabel: '深渊双探',
    passiveDesc: '随行大幅提升蚀影变异率；派遣至高阶水域（b_012~b_017）额外 +1 次异色搜寻判定。',
  },
] as const;

export const SEA_SPIRIT_SPECIES_MAP = new Map<string, SeaSpiritSpeciesDef>(
  SEA_SPIRIT_SPECIES.map((s) => [s.id, s]),
);

export const SPIRIT_EGG_ASSETS = {
  normal: {
    id: 'tide_egg',
    name: '潮汐灵蛋',
    imagePath: '/sea-spirits/egg-tide.webp?v=2',
    description: '任意水域钓鱼概率掉落（4,000 杆必得保底）。孵化 90% 得精良海灵、10% 得传说海灵，3% 概率诞生闪光海灵。',
  },
  rare: {
    id: 'astral_egg',
    name: '星渊圣蛋',
    imagePath: '/sea-spirits/egg-astral.webp?v=2',
    description: '高阶水域/裂隙稀有掉落、异色里程碑赠送或海灵印记兑换。必出传说海灵，5% 概率诞生闪光海灵（25 颗圣蛋硬保底）。',
  },
} as const;

export interface SpiritTraitDefinition {
  id: SpiritTraitId;
  name: string;
  unit: string;
  descriptionTemplate: string;
  values: { rare: number; epic: number; legendary: number };
}

export const SEA_SPIRIT_TRAITS: readonly SpiritTraitDefinition[] = [
  {
    id: 'variant_scent',
    name: '变异嗅觉',
    unit: '%',
    descriptionTemplate: '随行与派遣异色触发率 +{v}%',
    values: { rare: 10, epic: 20, legendary: 35 },
  },
  {
    id: 'swift_voyage',
    name: '巡游老手',
    unit: '%',
    descriptionTemplate: '副图巡游派遣耗时 -{v}%',
    values: { rare: 6, epic: 12, legendary: 18 },
  },
  {
    id: 'mastery_hunter',
    name: '专精猎手',
    unit: '%',
    descriptionTemplate: '派遣偏向未满专精与未点亮图鉴鱼权重 +{v}%',
    values: { rare: 20, epic: 35, legendary: 55 },
  },
  {
    id: 'relic_nose',
    name: '沉宝直觉',
    unit: '%',
    descriptionTemplate: '派遣额外带回海灵露与炉岩碳概率 +{v}%',
    values: { rare: 15, epic: 30, legendary: 50 },
  },
  {
    id: 'giant_buddy',
    name: '巨物同伴',
    unit: '%',
    descriptionTemplate: '随行时鱼体重 +{v}% · 巨物/传奇触发率 +{t}%',
    values: { rare: 2, epic: 3.5, legendary: 5 },
  },
  {
    id: 'light_rations',
    name: '节食达人',
    unit: '%',
    descriptionTemplate: '副图巡游所需口粮减少 {v}%',
    values: { rare: 15, epic: 25, legendary: 35 },
  },
] as const;

export const SEA_SPIRIT_TRAIT_MAP = new Map<string, SpiritTraitDefinition>(
  SEA_SPIRIT_TRAITS.map((t) => [t.id, t]),
);

// ---- Core constants ----
export const SPIRIT_MAX_LEVEL = 60;
export const SPIRIT_MAX_STARS = 5;
export const STAR_UPGRADE_SHARDS = [1, 2, 3, 4, 6] as const; // shards for 0->1, 1->2, 2->3, 3->4, 4->5
export const BREAKTHROUGH_DEW_COSTS: Record<number, number> = {
  10: 15,
  20: 35,
  30: 65,
  40: 110,
  50: 180,
};
export const NORMAL_EGG_BASE_RATE = 0.0003; // 0.03% per cast
export const NORMAL_EGG_HARD_PITY = 4000;
export const RARE_EGG_HIGH_BIOME_RATE = 0.00005; // 0.005% per cast in b_010..b_017 / rift
export const HIGH_BIOME_IDS = new Set(['b_010', 'b_011', 'b_012', 'b_013', 'b_014', 'b_015', 'b_016', 'b_017']);
export const DEEP_DISPATCH_BIOMES = new Set(['b_012', 'b_013', 'b_014', 'b_015', 'b_016', 'b_017']);
export const STARTER_EGG_REQUIRED_CASTS = 100;
export const NORMAL_EGG_SHINY_CHANCE = 0.03;
export const RARE_EGG_SHINY_CHANCE = 0.05;
export const RARE_EGG_SHINY_HARD_PITY = 25;
export const MARKS_PER_DUPLICATE_FINE = 10;
export const MARKS_PER_DUPLICATE_LEGENDARY = 40;
export const RARE_EGG_MARKS_COST = 120;
export const TRAIT_REROLL_GLEAM_COST = 80;
export const TRAIT_REROLL_LOCKED_GLEAM_COST = 180;
export const DAILY_DISPATCH_CLAIM_LIMIT = 6;
export const RATION_GOLD_PER_POINT = 2_000; // 4h=120k, 8h=220k, 12h=320k
export const DISPATCH_BASE_CAST_INTERVAL_SEC = 18; // 基础 18 秒/杆（每杆固定 1 条鱼，不吃力量）
export const DISPATCH_MIN_CAST_INTERVAL_SEC = 12;  // 满级满星 + 偏好海域最快 12 秒/杆
export const DISPATCH_BASE_LUCK_INHERIT_RATIO = 0.20; // 基础继承人物总运气 20%
export const DISPATCH_MAX_LUCK_INHERIT_RATIO = 0.65;  // 满级满星 + 偏好 + 闪光最高继承 65%
export const DISPATCH_TROPHY_EFFICIENCY = 0.5;        // 巡游巨物触发效率为亲钓的 50%（静默计入个人巨物最佳，助推生态羁绊二阶）

export const ALLOWED_FEED_RARITIES = ['common', 'uncommon', 'fine', 'rare', 'epic'] as const;
export const ALLOWED_FEED_RARITY_SET = new Set<string>(ALLOWED_FEED_RARITIES);
export const FEED_XP_BY_RARITY: Record<string, number> = {
  common: 8,
  uncommon: 15,
  fine: 28,
  rare: 55,
  epic: 110,
};

export interface DispatchDurationConfig {
  hours: 4 | 8 | 12;
  label: string;
  rationPoints: number;
  fishMin: number;
  fishMax: number;
  variantRolls: number;
  baseVariantChance: number;
  dewMin: number;
  dewMax: number;
  spiritExp: number;
  carbonChance: number;
  carbonMin: number;
  carbonMax: number;
  bonusEggChance: number;
}

export const DISPATCH_DURATIONS: readonly DispatchDurationConfig[] = [
  {
    hours: 4,
    label: '短途巡游 · 4 小时',
    rationPoints: 60,
    fishMin: 800,
    fishMax: 1200,
    variantRolls: 2,
    baseVariantChance: 0.18,
    dewMin: 3,
    dewMax: 6,
    spiritExp: 180,
    carbonChance: 0.05,
    carbonMin: 1,
    carbonMax: 1,
    bonusEggChance: 0.02,
  },
  {
    hours: 8,
    label: '深海远航 · 8 小时',
    rationPoints: 110,
    fishMin: 1600,
    fishMax: 2400,
    variantRolls: 4,
    baseVariantChance: 0.20,
    dewMin: 7,
    dewMax: 12,
    spiritExp: 380,
    carbonChance: 0.12,
    carbonMin: 1,
    carbonMax: 2,
    bonusEggChance: 0.04,
  },
  {
    hours: 12,
    label: '跨潮长航 · 12 小时',
    rationPoints: 160,
    fishMin: 2400,
    fishMax: 3600,
    variantRolls: 6,
    baseVariantChance: 0.22,
    dewMin: 12,
    dewMax: 18,
    spiritExp: 620,
    carbonChance: 0.22,
    carbonMin: 1,
    carbonMax: 3,
    bonusEggChance: 0.06,
  },
] as const;

export interface DispatchFishingProfile {
  castIntervalSec: number;
  totalCasts: number;
  luckInheritRatio: number;
  luckInheritPct: number;
  inheritedLuck: number;
}

/**
 * 计算海灵巡游的拟真垂钓参数：
 * - 不吃力量，每杆固定收获 1 条鱼，不吃主号保底/奥秘指引/鱼饵/经验/直接金币
 * - 单杆间隔：基础 18 秒/杆；每升 1 级 -0.05s、每星 -0.35s（合计最多 -4.5s），偏好海域额外 -1.5s，最低 12 秒/杆
 * - 运气继承：基础 20% + 等级最高 +18% + 星级最高 +12% + 偏好海域 +10% + 闪光 +5%（封顶 65%）
 */
export function computeDispatchFishingProfile(params: {
  durationHours: number;
  level: number;
  stars: number;
  isShiny: boolean;
  isPreferredBiome: boolean;
  playerTotalLuck: number;
}): DispatchFishingProfile {
  const safeHours = Math.max(1, Number(params.durationHours) || 4);
  const lv = Math.max(1, Math.min(SPIRIT_MAX_LEVEL, Math.floor(Number(params.level) || 1)));
  const stars = Math.max(0, Math.min(SPIRIT_MAX_STARS, Math.floor(Number(params.stars) || 0)));
  const lvStarReduction = Math.min(4.5, (lv - 1) * 0.05 + stars * 0.35);
  const preferredReduction = params.isPreferredBiome ? 1.5 : 0;
  const castIntervalSec = Math.max(
    DISPATCH_MIN_CAST_INTERVAL_SEC,
    Number((DISPATCH_BASE_CAST_INTERVAL_SEC - lvStarReduction - preferredReduction).toFixed(2)),
  );
  const totalCasts = Math.max(1, Math.floor((safeHours * 3600) / castIntervalSec));

  const lvLuckBonus = Math.min(0.18, ((lv - 1) / Math.max(1, SPIRIT_MAX_LEVEL - 1)) * 0.18);
  const starLuckBonus = Math.min(0.12, stars * 0.024);
  const prefLuckBonus = params.isPreferredBiome ? 0.10 : 0;
  const shinyLuckBonus = params.isShiny ? 0.05 : 0;
  const luckInheritRatio = Math.min(
    DISPATCH_MAX_LUCK_INHERIT_RATIO,
    Number((DISPATCH_BASE_LUCK_INHERIT_RATIO + lvLuckBonus + starLuckBonus + prefLuckBonus + shinyLuckBonus).toFixed(4)),
  );
  const inheritedLuck = Math.floor(Math.max(0, Number(params.playerTotalLuck) || 0) * luckInheritRatio);
  return {
    castIntervalSec,
    totalCasts,
    luckInheritRatio,
    luckInheritPct: Math.round(luckInheritRatio * 1000) / 10,
    inheritedLuck,
  };
}

const DISPATCH_RARITY_BASE_KG: Record<string, number> = {
  common: 0.8,
  uncommon: 1.8,
  fine: 3.5,
  rare: 7.5,
  epic: 18.0,
  legendary: 45.0,
  mythic: 110.0,
  exotic: 260.0,
  arcane: 600.0,
};

const DISPATCH_RARITY_RANK: Record<string, number> = Object.fromEntries(
  RARITY_ORDER.map((r, idx) => [r, idx]),
);

export interface DispatchSimulatedTrophy {
  fishId: string;
  fishName: string;
  rarity: string;
  weightGrams: number;
  tier: 'trophy' | 'legendary_trophy';
  count: number;
}

export interface DispatchFishingSimulationResult {
  totalCasts: number;
  fishAgg: Map<string, { fish: any; qty: number; isNewDiscovery: boolean; isMasteryNeed: boolean }>;
  rarityCounts: Record<string, number>;
  trophiesFound: DispatchSimulatedTrophy[];
}

export function simulateDispatchFishing(params: {
  totalCasts: number;
  inheritedLuck: number;
  biomeFish: Array<{ id: string; name: string; rarity: string; imagePath?: string | null }>;
  discoveredFishIds: Set<string>;
  neededMasteryFishIds: Set<string>;
  masteryHunterPct: number;
  biomeOrderIndex: number;
  weightMult: number;
  trophyRateMult: number;
  rng?: () => number;
}): DispatchFishingSimulationResult {
  const rng = params.rng ?? Math.random;
  const totalCasts = Math.max(0, Math.floor(params.totalCasts));
  const fishAgg = new Map<string, { fish: any; qty: number; isNewDiscovery: boolean; isMasteryNeed: boolean }>();
  const rarityCounts: Record<string, number> = {};
  const trophyMap = new Map<string, DispatchSimulatedTrophy>();

  if (totalCasts <= 0 || params.biomeFish.length === 0) {
    return { totalCasts, fishAgg, rarityCounts, trophiesFound: [] };
  }

  const catchupMult = 1 + 1.0 + Math.max(0, Number(params.masteryHunterPct) || 0) / 100;
  const fishByRarity = new Map<string, Array<{ fish: any; cumWeight: number }>>();
  const totalWeightByRarity = new Map<string, number>();

  for (const f of params.biomeFish) {
    const r = String(f.rarity);
    const w = (params.neededMasteryFishIds.has(f.id) || !params.discoveredFishIds.has(f.id)) ? catchupMult : 1;
    const prevTotal = totalWeightByRarity.get(r) ?? 0;
    const nextTotal = prevTotal + w;
    totalWeightByRarity.set(r, nextTotal);
    const bucket = fishByRarity.get(r) ?? [];
    bucket.push({ fish: f, cumWeight: nextTotal });
    fishByRarity.set(r, bucket);
  }

  const rawProbs = fishRarityProbabilities({
    minRarityIndex: 0,
    maxRarityIndex: RARITY_ORDER.length - 1,
    selectedLuck: Math.max(0, params.inheritedLuck),
    baitLuck: 0,
  }).filter((entry) => (fishByRarity.get(entry.rarity)?.length ?? 0) > 0);

  const probSum = rawProbs.reduce((sum, entry) => sum + entry.probability, 0);
  if (probSum <= 0) {
    return { totalCasts, fishAgg, rarityCounts, trophiesFound: [] };
  }

  const rarityCum: Array<{ rarity: string; cumProb: number }> = [];
  let accProb = 0;
  for (const entry of rawProbs) {
    accProb += entry.probability / probSum;
    rarityCum.push({ rarity: entry.rarity, cumProb: accProb });
  }
  rarityCum[rarityCum.length - 1]!.cumProb = 1;

  // 巡游巨物概率（按亲钓的 DISPATCH_TROPHY_EFFICIENCY = 0.5 折算）
  const effRateMult = Math.max(0.1, Math.min(10, Number(params.trophyRateMult || 1) * DISPATCH_TROPHY_EFFICIENCY));
  const legendaryProb = 0.00005 * effRateMult;
  const trophyProb = legendaryProb + 0.001 * effRateMult;
  const weightScale = (1 + Math.max(0, Number(params.biomeOrderIndex) || 0) * 0.28) * Math.max(0.5, Number(params.weightMult) || 1);

  for (let i = 0; i < totalCasts; i += 1) {
    const rr = rng();
    let rarity = rarityCum[rarityCum.length - 1]!.rarity;
    for (let k = 0; k < rarityCum.length; k += 1) {
      if (rr <= rarityCum[k]!.cumProb) {
        rarity = rarityCum[k]!.rarity;
        break;
      }
    }

    const bucket = fishByRarity.get(rarity)!;
    const bw = totalWeightByRarity.get(rarity)!;
    const fr = rng() * bw;
    let picked = bucket[bucket.length - 1]!.fish;
    for (let k = 0; k < bucket.length; k += 1) {
      if (fr <= bucket[k]!.cumWeight) {
        picked = bucket[k]!.fish;
        break;
      }
    }

    rarityCounts[rarity] = (rarityCounts[rarity] ?? 0) + 1;
    const prev = fishAgg.get(picked.id);
    if (prev) {
      prev.qty += 1;
    } else {
      fishAgg.set(picked.id, {
        fish: picked,
        qty: 1,
        isNewDiscovery: !params.discoveredFishIds.has(picked.id),
        isMasteryNeed: params.neededMasteryFishIds.has(picked.id),
      });
    }

    // 轻量化巨物判定：仅对命中的巨物/传奇巨物计算体重并汇总
    const tr = rng();
    if (tr < trophyProb) {
      const isLegend = tr < legendaryProb;
      const tier: 'trophy' | 'legendary_trophy' = isLegend ? 'legendary_trophy' : 'trophy';
      const u = rng();
      const mult = isLegend ? (1.8 + 0.4 * u * u) : (1.5 + 0.29 * u);
      const baseKg = DISPATCH_RARITY_BASE_KG[rarity] ?? 2.0;
      const weightGrams = Math.max(50, Math.round(baseKg * weightScale * mult * 1000));
      const prevTrophy = trophyMap.get(picked.id);
      if (!prevTrophy) {
        trophyMap.set(picked.id, {
          fishId: picked.id,
          fishName: picked.name,
          rarity,
          weightGrams,
          tier,
          count: 1,
        });
      } else {
        prevTrophy.count += 1;
        if (weightGrams > prevTrophy.weightGrams) prevTrophy.weightGrams = weightGrams;
        if (tier === 'legendary_trophy') prevTrophy.tier = 'legendary_trophy';
      }
    }
  }

  return {
    totalCasts,
    fishAgg,
    rarityCounts,
    trophiesFound: Array.from(trophyMap.values()).sort(
      (a, b) => (DISPATCH_RARITY_RANK[b.rarity] ?? 0) - (DISPATCH_RARITY_RANK[a.rarity] ?? 0) || b.weightGrams - a.weightGrams,
    ),
  };
}

export const DISPATCH_DURATION_MAP = new Map<number, DispatchDurationConfig>(
  DISPATCH_DURATIONS.map((d) => [d.hours, d]),
);

const CHINA_TZ_OFFSET_MS = 8 * 3600_000;
export function chinaDateString(now: Date = new Date()): string {
  const shifted = new Date(now.getTime() + CHINA_TZ_OFFSET_MS);
  const y = shifted.getUTCFullYear();
  const m = String(shifted.getUTCMonth() + 1).padStart(2, '0');
  const d = String(shifted.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function expRequiredForSpiritLevel(level: number): number {
  const safe = Math.max(1, Math.min(SPIRIT_MAX_LEVEL, Math.floor(level)));
  return Math.round(120 * Math.pow(safe, 1.38));
}

export function isSpiritBreakthroughGate(level: number): boolean {
  return Object.prototype.hasOwnProperty.call(BREAKTHROUGH_DEW_COSTS, level);
}

export function maxTraitSlotsForSpirit(tier: SpiritTier, stars: number, isShiny: boolean): number {
  let slots = tier === 'legendary' ? 2 : 1;
  if (tier === 'fine' && stars >= 3) slots += 1;
  if (tier === 'legendary' && stars >= 5) slots += 1;
  if (isShiny) slots += 1;
  return Math.min(3, slots);
}

export function rollSingleTrait(excludeIds: Set<string>, rng: () => number = Math.random): schema.SeaSpiritTrait {
  const pool = SEA_SPIRIT_TRAITS.filter((t) => !excludeIds.has(t.id));
  const candidates = pool.length > 0 ? pool : [...SEA_SPIRIT_TRAITS];
  const picked = candidates[Math.floor(rng() * candidates.length)]!;
  const tierRoll = rng();
  const tier: 'rare' | 'epic' | 'legendary' =
    tierRoll < 0.12 ? 'legendary' : tierRoll < 0.44 ? 'epic' : 'rare';
  return {
    id: picked.id,
    tier,
    value: picked.values[tier],
  };
}

export function ensureTraitSlotsFilled(
  existing: schema.SeaSpiritTrait[],
  targetSlots: number,
  rng: () => number = Math.random,
): schema.SeaSpiritTrait[] {
  const list = Array.isArray(existing) ? existing.slice(0, targetSlots) : [];
  const used = new Set(list.map((t) => t.id));
  while (list.length < targetSlots) {
    const rolled = rollSingleTrait(used, rng);
    used.add(rolled.id);
    list.push(rolled);
  }
  return list;
}

export function formatTraitText(trait: schema.SeaSpiritTrait): { name: string; text: string; tierLabel: string } {
  const def = SEA_SPIRIT_TRAIT_MAP.get(trait.id);
  const tierLabel = trait.tier === 'legendary' ? '传说' : trait.tier === 'epic' ? '史诗' : '稀有';
  if (!def) return { name: trait.id, text: `+${trait.value}`, tierLabel };
  const trophyPct = Math.round(Number(trait.value ?? 0) * 6);
  return {
    name: def.name,
    text: def.descriptionTemplate
      .replace('{v}', String(trait.value))
      .replace('{t}', String(trophyPct)),
    tierLabel,
  };
}

export function getTraitValue(traits: schema.SeaSpiritTrait[] | undefined | null, id: SpiritTraitId): number {
  if (!Array.isArray(traits)) return 0;
  let sum = 0;
  for (const t of traits) {
    if (t && t.id === id) sum += Number(t.value ?? 0);
  }
  return sum;
}

export interface CompanionRuntimeModifiers {
  spiritId: string | null;
  speciesId: string | null;
  spiritName: string | null;
  isShiny: boolean;
  affinityVariant: VariantTypeId | null;
  variantRateMult: number;
  weightMult: number;
  trophyRateMult: number;
  extraPityChanceByWeather: (weatherId: string | null | undefined) => number;
  bonusDewChanceByWeather: (weatherId: string | null | undefined) => number;
}

export const EMPTY_COMPANION_MODIFIERS: CompanionRuntimeModifiers = {
  spiritId: null,
  speciesId: null,
  spiritName: null,
  isShiny: false,
  affinityVariant: null,
  variantRateMult: 1,
  weightMult: 1,
  trophyRateMult: 1,
  extraPityChanceByWeather: () => 0,
  bonusDewChanceByWeather: () => 0,
};

export function computeCompanionModifiers(
  spirit: Pick<typeof schema.playerSeaSpirits.$inferSelect, 'id' | 'speciesId' | 'nickname' | 'isShiny' | 'level' | 'stars' | 'traits'> | null | undefined,
): CompanionRuntimeModifiers {
  if (!spirit) return EMPTY_COMPANION_MODIFIERS;
  const def = SEA_SPIRIT_SPECIES_MAP.get(spirit.speciesId);
  if (!def) return EMPTY_COMPANION_MODIFIERS;

  const lvProgress = Math.max(0, Math.min(1, (Number(spirit.level ?? 1) - 1) / (SPIRIT_MAX_LEVEL - 1)));
  const starProgress = Math.max(0, Math.min(1, Number(spirit.stars ?? 0) / SPIRIT_MAX_STARS));
  const growthRatio = lvProgress * 0.6 + starProgress * 0.4;
  const speciesBonus = def.baseVariantBonus + (def.maxVariantBonus - def.baseVariantBonus) * growthRatio;
  const shinyBonus = spirit.isShiny ? 0.08 : 0;
  const traitVariantPct = getTraitValue(spirit.traits, 'variant_scent');
  const variantRateMult = Math.min(1.85, 1 + speciesBonus + shinyBonus + traitVariantPct / 100);

  const giantBuddyPct = getTraitValue(spirit.traits, 'giant_buddy');
  const weightMult = 1 + Math.min(10, giantBuddyPct) / 100;

  // Base giant attraction grows with level/stars + shiny + giant_buddy trait
  const baseTrophyAttr = def.tier === 'legendary'
    ? 0.08 + 0.14 * growthRatio
    : 0.05 + 0.10 * growthRatio;
  const shinyTrophyAttr = spirit.isShiny ? 0.05 : 0;
  const traitTrophyAttr = (Math.min(10, giantBuddyPct) * 6) / 100;
  const trophyRateMult = Math.min(1.8, 1 + baseTrophyAttr + shinyTrophyAttr + traitTrophyAttr);

  return {
    spiritId: spirit.id,
    speciesId: def.id,
    spiritName: spirit.nickname || def.name,
    isShiny: Boolean(spirit.isShiny),
    affinityVariant: def.affinityVariant,
    variantRateMult,
    weightMult,
    trophyRateMult,
    extraPityChanceByWeather: (weatherId) => {
      if (!weatherId) return 0;
      if (def.id === 'abyss_angler' && (weatherId === 'gale' || weatherId === 'tempest' || weatherId === 'wither_tide')) {
        return 0.15;
      }
      if (def.id === 'astral_whale' && (weatherId === 'clear' || weatherId === 'arcane_surge')) {
        return 0.25;
      }
      return 0;
    },
    bonusDewChanceByWeather: (weatherId) => {
      if (def.id === 'prism_seahorse' && (weatherId === 'rain' || weatherId === 'mist')) {
        return 0.008;
      }
      return 0;
    },
  };
}

export interface EggDropRollOutput {
  normalEggDropped: boolean;
  rareEggDropped: boolean;
  nextEggDryCasts: number;
}

export interface TrophyCastSpiritBonus {
  spiritDewAdded: number;
  phantomGleamAdded: number;
  eggPityAdvance: number;
  normalEggDropped: boolean;
  rareEggDropped: boolean;
}

export function rollTrophyCastSpiritBonus(params: {
  trophyTier: TrophyTier;
  biomeId: string;
  inVoidRift?: boolean;
  rng?: () => number;
}): TrophyCastSpiritBonus {
  const rng = params.rng ?? Math.random;
  const tier = normalizeTrophyTier(params.trophyTier);
  if (tier === 'legendary_trophy') {
    const canRare = HIGH_BIOME_IDS.has(params.biomeId) || Boolean(params.inVoidRift);
    const rareEggDropped = canRare && rng() < 0.25;
    return {
      spiritDewAdded: 12,
      phantomGleamAdded: 120,
      eggPityAdvance: 0,
      normalEggDropped: !rareEggDropped,
      rareEggDropped,
    };
  }
  if (tier === 'trophy') {
    return {
      spiritDewAdded: 2,
      phantomGleamAdded: 0,
      eggPityAdvance: 15,
      normalEggDropped: rng() < 0.05,
      rareEggDropped: false,
    };
  }
  return {
    spiritDewAdded: 0,
    phantomGleamAdded: 0,
    eggPityAdvance: 0,
    normalEggDropped: false,
    rareEggDropped: false,
  };
}

export function rollSpiritEggDrop(params: {
  eggDryCasts: number;
  biomeId: string;
  inVoidRift?: boolean;
  extraPityAdvance?: number;
  rng?: () => number;
}): EggDropRollOutput {
  const rng = params.rng ?? Math.random;
  let normalEggDropped = false;
  let rareEggDropped = false;
  let nextEggDryCasts = params.eggDryCasts + 1 + Math.max(0, Math.floor(params.extraPityAdvance ?? 0));

  if (nextEggDryCasts >= NORMAL_EGG_HARD_PITY || rng() < NORMAL_EGG_BASE_RATE) {
    normalEggDropped = true;
    nextEggDryCasts = 0;
  }

  if ((HIGH_BIOME_IDS.has(params.biomeId) || params.inVoidRift) && rng() < RARE_EGG_HIGH_BIOME_RATE) {
    rareEggDropped = true;
  }

  return { normalEggDropped, rareEggDropped, nextEggDryCasts };
}

export function applyStarShardsProgress(
  currentStars: number,
  currentShards: number,
  addedShards: number,
  tier: SpiritTier,
): { stars: number; starShards: number; overflowMarks: number; starsGained: number } {
  let stars = Math.max(0, Math.min(SPIRIT_MAX_STARS, Math.floor(currentStars)));
  let shards = Math.max(0, Math.floor(currentShards));
  let overflowMarks = 0;
  let starsGained = 0;

  for (let i = 0; i < addedShards; i += 1) {
    if (stars >= SPIRIT_MAX_STARS) {
      overflowMarks += tier === 'legendary' ? MARKS_PER_DUPLICATE_LEGENDARY : MARKS_PER_DUPLICATE_FINE;
      continue;
    }
    shards += 1;
    const needed = STAR_UPGRADE_SHARDS[stars] ?? 999;
    if (shards >= needed) {
      shards -= needed;
      stars += 1;
      starsGained += 1;
    }
  }

  return { stars, starShards: stars >= SPIRIT_MAX_STARS ? 0 : shards, overflowMarks, starsGained };
}

export function applySpiritExpProgress(
  currentLevel: number,
  currentExp: number,
  addedExp: number,
): { level: number; exp: number; levelsGained: number; cappedAtBreakthrough: boolean } {
  let level = Math.max(1, Math.min(SPIRIT_MAX_LEVEL, Math.floor(currentLevel)));
  let exp = Math.max(0, Math.floor(currentExp) + Math.max(0, Math.floor(addedExp)));
  let levelsGained = 0;
  let cappedAtBreakthrough = false;

  while (level < SPIRIT_MAX_LEVEL) {
    const req = expRequiredForSpiritLevel(level);
    if (isSpiritBreakthroughGate(level)) {
      if (exp >= req) {
        exp = req;
        cappedAtBreakthrough = true;
      }
      break;
    }
    if (exp >= req) {
      exp -= req;
      level += 1;
      levelsGained += 1;
    } else {
      break;
    }
  }
  if (level >= SPIRIT_MAX_LEVEL) {
    exp = 0;
  }
  return { level, exp, levelsGained, cappedAtBreakthrough };
}

export async function ensurePlayerSpiritStateTx(tx: any, playerId: string) {
  await ensurePhantomTideTables();
  let row = (await tx.select().from(schema.playerSpiritState).where(eq(schema.playerSpiritState.playerId, playerId)))[0];
  if (!row) {
    [row] = await tx.insert(schema.playerSpiritState).values({ playerId }).onConflictDoNothing().returning();
    if (!row) {
      row = (await tx.select().from(schema.playerSpiritState).where(eq(schema.playerSpiritState.playerId, playerId)))[0];
    }
  }
  return row;
}

export async function loadPlayerPhantomRuntimeTx(tx: any, playerId: string) {
  await ensurePhantomTideTables();
  const [variantState, spiritState, trophySpeciesCount] = await Promise.all([
    ensurePlayerVariantStateTx(tx, playerId),
    ensurePlayerSpiritStateTx(tx, playerId),
    loadPlayerTrophySpeciesCount(playerId, tx),
  ]);
  let companion: typeof schema.playerSeaSpirits.$inferSelect | null = null;
  if (spiritState.activeSpiritId) {
    companion = (await tx.select().from(schema.playerSeaSpirits).where(and(
      eq(schema.playerSeaSpirits.id, spiritState.activeSpiritId),
      eq(schema.playerSeaSpirits.playerId, playerId),
      eq(schema.playerSeaSpirits.status, 'companion'),
    )))[0] ?? null;
  }
  const trophyResonance: TrophyResonanceSummary = computeTrophyResonance(trophySpeciesCount);
  const discoveredCombos = Number(variantState.totalDiscoveredCombos ?? 0);
  const variantFishpediaBonuses: VariantFishpediaBonusSummary = await loadPlayerVariantFishpediaBonuses(
    playerId,
    tx,
    discoveredCombos,
  );
  return {
    variantState,
    spiritState,
    companion,
    companionModifiers: computeCompanionModifiers(companion),
    trophyResonance,
    variantFishpediaBonuses,
    hardPity: computeEffectiveVariantHardPity(discoveredCombos),
  };
}

export async function persistSpiritDropsTx(
  tx: any,
  params: {
    playerId: string;
    nextEggDryCasts: number;
    normalEggsAdded: number;
    rareEggsAdded: number;
    spiritDewAdded: number;
    now: Date;
  },
) {
  await ensurePlayerSpiritStateTx(tx, params.playerId);
  await tx.update(schema.playerSpiritState)
    .set({
      eggDryCasts: Math.max(0, Math.floor(params.nextEggDryCasts)),
      normalEggs: sql`${schema.playerSpiritState.normalEggs} + ${Math.max(0, Math.floor(params.normalEggsAdded))}`,
      rareEggs: sql`${schema.playerSpiritState.rareEggs} + ${Math.max(0, Math.floor(params.rareEggsAdded))}`,
      spiritDew: sql`${schema.playerSpiritState.spiritDew} + ${Math.max(0, Math.floor(params.spiritDewAdded))}`,
      updatedAt: params.now,
    })
    .where(eq(schema.playerSpiritState.playerId, params.playerId));
}

export async function claimStarterSpiritEgg(playerId: string) {
  await ensurePhantomTideTables();
  return withPlayerLock(playerId, async (tx) => {
    const [player] = await tx.select({ totalCasts: schema.players.totalCasts }).from(schema.players).where(eq(schema.players.id, playerId));
    if (!player) throw new AppError('NOT_FOUND', '玩家不存在。', 404);
    const totalCasts = Number(player.totalCasts ?? 0);
    if (totalCasts < STARTER_EGG_REQUIRED_CASTS) {
      throw new AppError('NOT_ELIGIBLE', `累计抛竿达到 ${STARTER_EGG_REQUIRED_CASTS} 杆即可领取新手引导灵蛋（当前 ${totalCasts} 杆）。`, 400);
    }
    const st = await ensurePlayerSpiritStateTx(tx, playerId);
    if (st.starterEggClaimed) {
      throw new AppError('ALREADY_CLAIMED', '新手引导「潮汐灵蛋」已领取。', 400);
    }
    const [updated] = await tx.update(schema.playerSpiritState)
      .set({
        starterEggClaimed: true,
        normalEggs: sql`${schema.playerSpiritState.normalEggs} + 1`,
        updatedAt: new Date(),
      })
      .where(eq(schema.playerSpiritState.playerId, playerId))
      .returning();
    return {
      normalEggs: Number(updated?.normalEggs ?? 1),
      starterEggClaimed: true,
    };
  });
}

export async function hatchSpiritEggs(
  playerId: string,
  eggType: 'normal' | 'rare',
  count = 1,
) {
  await ensurePhantomTideTables();
  const safeCount = Math.max(1, Math.min(10, Math.floor(Number(count) || 1)));
  const finePool = SEA_SPIRIT_SPECIES.filter((s) => s.tier === 'fine');
  const legendaryPool = SEA_SPIRIT_SPECIES.filter((s) => s.tier === 'legendary');

  return withPlayerLock(playerId, async (tx) => {
    const st = await ensurePlayerSpiritStateTx(tx, playerId);
    const available = eggType === 'rare' ? Number(st.rareEggs ?? 0) : Number(st.normalEggs ?? 0);
    if (available < safeCount) {
      throw new AppError('INSUFFICIENT_RESOURCES', `${eggType === 'rare' ? '星渊圣蛋' : '潮汐灵蛋'}数量不足（当前 ${available} 颗）。`, 400);
    }

    const existingRows = await tx.select().from(schema.playerSeaSpirits).where(eq(schema.playerSeaSpirits.playerId, playerId));
    const ownedMap = new Map<string, typeof schema.playerSeaSpirits.$inferSelect>(
      existingRows.map((r: any) => [r.speciesId, r]),
    );

    let shinyEggPity = Number(st.shinyEggPity ?? 0);
    let totalMarksGained = 0;
    const now = new Date();
    const outcomes: Array<{
      speciesId: string;
      name: string;
      tier: SpiritTier;
      imagePath: string;
      isShiny: boolean;
      outcome: 'new' | 'shiny_upgrade' | 'star_up' | 'shards' | 'marks';
      starsAfter: number;
      marksGained: number;
    }> = [];
    let broadcastShinySpecies: SeaSpiritSpeciesDef | null = null;

    for (let i = 0; i < safeCount; i += 1) {
      const pickLegendary = eggType === 'rare' || Math.random() < 0.1;
      const pool = pickLegendary ? legendaryPool : finePool;
      const species = pool[Math.floor(Math.random() * pool.length)]!;

      let isShiny = false;
      if (eggType === 'rare') {
        shinyEggPity += 1;
        if (shinyEggPity >= RARE_EGG_SHINY_HARD_PITY || Math.random() < RARE_EGG_SHINY_CHANCE) {
          isShiny = true;
          shinyEggPity = 0;
        }
      } else if (Math.random() < NORMAL_EGG_SHINY_CHANCE) {
        isShiny = true;
      }

      const existing = ownedMap.get(species.id);
      if (!existing) {
        const slots = maxTraitSlotsForSpirit(species.tier, 0, isShiny);
        const traits = ensureTraitSlotsFilled([], slots);
        const [inserted] = await tx.insert(schema.playerSeaSpirits).values({
          playerId,
          speciesId: species.id,
          isShiny,
          level: 1,
          exp: 0,
          stars: 0,
          starShards: 0,
          traits,
          status: 'idle',
          acquiredAt: now,
          updatedAt: now,
        }).returning();
        ownedMap.set(species.id, inserted);
        if (isShiny) broadcastShinySpecies = species;
        outcomes.push({
          speciesId: species.id,
          name: species.name,
          tier: species.tier,
          imagePath: species.imagePath,
          isShiny,
          outcome: 'new',
          starsAfter: 0,
          marksGained: 0,
        });
      } else {
        const upgradedToShiny = !existing.isShiny && isShiny;
        const nextShiny = Boolean(existing.isShiny || isShiny);
        const starRes = applyStarShardsProgress(existing.stars, existing.starShards, 1, species.tier);
        totalMarksGained += starRes.overflowMarks;

        const targetSlots = maxTraitSlotsForSpirit(species.tier, starRes.stars, nextShiny);
        const nextTraits = ensureTraitSlotsFilled(existing.traits ?? [], targetSlots);

        const [updated] = await tx.update(schema.playerSeaSpirits)
          .set({
            isShiny: nextShiny,
            stars: starRes.stars,
            starShards: starRes.starShards,
            traits: nextTraits,
            updatedAt: now,
          })
          .where(eq(schema.playerSeaSpirits.id, existing.id))
          .returning();
        ownedMap.set(species.id, updated);
        if (upgradedToShiny) broadcastShinySpecies = species;

        outcomes.push({
          speciesId: species.id,
          name: species.name,
          tier: species.tier,
          imagePath: species.imagePath,
          isShiny,
          outcome: upgradedToShiny
            ? 'shiny_upgrade'
            : starRes.overflowMarks > 0
              ? 'marks'
              : starRes.starsGained > 0
                ? 'star_up'
                : 'shards',
          starsAfter: starRes.stars,
          marksGained: starRes.overflowMarks,
        });
      }
    }

    await tx.update(schema.playerSpiritState)
      .set({
        normalEggs: eggType === 'normal' ? available - safeCount : Number(st.normalEggs ?? 0),
        rareEggs: eggType === 'rare' ? available - safeCount : Number(st.rareEggs ?? 0),
        shinyEggPity,
        spiritMarks: sql`${schema.playerSpiritState.spiritMarks} + ${totalMarksGained}`,
        updatedAt: now,
      })
      .where(eq(schema.playerSpiritState.playerId, playerId));

    if (broadcastShinySpecies) {
      await tx.insert(schema.globalNotifications).values({
        kind: 'phantom_shiny_spirit',
        playerId,
        fishId: broadcastShinySpecies.id,
        quantity: 1,
        startsAt: now,
        endsAt: new Date(now.getTime() + 60_000),
      });
    }

    return {
      eggType,
      hatchedCount: safeCount,
      totalMarksGained,
      outcomes,
    };
  });
}

export async function exchangeSpiritMarksForRareEgg(playerId: string, quantity = 1) {
  await ensurePhantomTideTables();
  const qty = Math.max(1, Math.min(10, Math.floor(Number(quantity) || 1)));
  const cost = qty * RARE_EGG_MARKS_COST;
  return withPlayerLock(playerId, async (tx) => {
    const st = await ensurePlayerSpiritStateTx(tx, playerId);
    const marks = Number(st.spiritMarks ?? 0);
    if (marks < cost) {
      throw new AppError('INSUFFICIENT_RESOURCES', `海灵印记不足，需要 ${cost} 枚（当前 ${marks} 枚）。`, 400);
    }
    const [updated] = await tx.update(schema.playerSpiritState)
      .set({
        spiritMarks: marks - cost,
        rareEggs: sql`${schema.playerSpiritState.rareEggs} + ${qty}`,
        updatedAt: new Date(),
      })
      .where(eq(schema.playerSpiritState.playerId, playerId))
      .returning();
    return {
      exchangedEggs: qty,
      marksSpent: cost,
      spiritMarks: Number(updated?.spiritMarks ?? 0),
      rareEggs: Number(updated?.rareEggs ?? 0),
    };
  });
}

export async function setActiveCompanionSpirit(playerId: string, spiritId: string | null) {
  await ensurePhantomTideTables();
  return withPlayerLock(playerId, async (tx) => {
    await ensurePlayerSpiritStateTx(tx, playerId);
    const now = new Date();
    if (!spiritId) {
      await tx.update(schema.playerSeaSpirits)
        .set({ status: 'idle', updatedAt: now })
        .where(and(eq(schema.playerSeaSpirits.playerId, playerId), eq(schema.playerSeaSpirits.status, 'companion')));
      await tx.update(schema.playerSpiritState)
        .set({ activeSpiritId: null, updatedAt: now })
        .where(eq(schema.playerSpiritState.playerId, playerId));
      return { activeSpiritId: null };
    }

    const target = (await tx.select().from(schema.playerSeaSpirits).where(and(
      eq(schema.playerSeaSpirits.id, spiritId),
      eq(schema.playerSeaSpirits.playerId, playerId),
    )))[0];
    if (!target) throw new AppError('NOT_FOUND', '未找到该海灵。', 404);
    if (target.status === 'dispatched') {
      throw new AppError('SPIRIT_BUSY', '该海灵正在执行副图巡游派遣，请等待归来后再设为随行。', 400);
    }

    await tx.update(schema.playerSeaSpirits)
      .set({ status: 'idle', updatedAt: now })
      .where(and(eq(schema.playerSeaSpirits.playerId, playerId), eq(schema.playerSeaSpirits.status, 'companion')));

    await tx.update(schema.playerSeaSpirits)
      .set({ status: 'companion', updatedAt: now })
      .where(eq(schema.playerSeaSpirits.id, target.id));

    await tx.update(schema.playerSpiritState)
      .set({ activeSpiritId: target.id, updatedAt: now })
      .where(eq(schema.playerSpiritState.playerId, playerId));

    return { activeSpiritId: target.id };
  });
}

async function computeFeedCandidatesTx(
  tx: any,
  playerId: string,
  species: SeaSpiritSpeciesDef,
  rarities: string[],
  preferBiomeOnly: boolean,
) {
  const allowed = rarities.filter((r) => ALLOWED_FEED_RARITY_SET.has(r));
  if (allowed.length === 0) return { items: [] as Array<{ fishId: string; quantity: number; xpEach: number; isPreferred: boolean }>, totalFish: 0, totalXp: 0 };

  const [invRows, fishRows, protection] = await Promise.all([
    tx.select().from(schema.playerInventoryFish).where(eq(schema.playerInventoryFish.playerId, playerId)),
    tx.select({ id: schema.fish.id, rarity: schema.fish.rarity, biomeId: schema.fish.biomeId }).from(schema.fish),
    loadFishMasteryProtection(playerId, tx),
  ]);

  const fishMap = new Map<string, { id: string; rarity: string; biomeId: string }>(
    fishRows.map((f: any) => [f.id, f]),
  );
  const preferredSet = new Set(species.preferredBiomes);
  const allowedSet = new Set(allowed);

  const items: Array<{ fishId: string; quantity: number; xpEach: number; isPreferred: boolean }> = [];
  let totalFish = 0;
  let totalXp = 0;

  for (const row of invRows) {
    const qty = Number(row.quantity ?? 0);
    if (qty <= 0 || row.isLocked) continue;
    if (protection.isMasteryLocked(row.fishId)) continue;
    const f = fishMap.get(row.fishId);
    if (!f || !allowedSet.has(f.rarity)) continue;
    const isPreferred = preferredSet.has(f.biomeId);
    if (preferBiomeOnly && !isPreferred) continue;
    const baseXp = FEED_XP_BY_RARITY[f.rarity] ?? 8;
    const xpEach = isPreferred ? Math.round(baseXp * 1.5) : baseXp;
    items.push({ fishId: row.fishId, quantity: qty, xpEach, isPreferred });
    totalFish += qty;
    totalXp += qty * xpEach;
  }

  // Prefer lower rarity & preferred biome fish first when trimming to exact cap
  items.sort((a, b) => (a.isPreferred === b.isPreferred ? a.xpEach - b.xpEach : a.isPreferred ? -1 : 1));
  return { items, totalFish, totalXp };
}

export async function feedSeaSpirit(
  playerId: string,
  spiritId: string,
  options: { rarities?: string[]; preferBiomeOnly?: boolean; maxFishCount?: number },
) {
  await ensurePhantomTideTables();
  const rarities = Array.isArray(options.rarities) && options.rarities.length > 0
    ? options.rarities.filter((r) => ALLOWED_FEED_RARITY_SET.has(r))
    : ['common', 'uncommon', 'fine'];
  if (rarities.length === 0) {
    throw new AppError('INVALID_INPUT', '只能投喂普通至史诗品质的未锁定鱼获。', 400);
  }

  return withPlayerLock(playerId, async (tx) => {
    const spirit = (await tx.select().from(schema.playerSeaSpirits).where(and(
      eq(schema.playerSeaSpirits.id, spiritId),
      eq(schema.playerSeaSpirits.playerId, playerId),
    )))[0];
    if (!spirit) throw new AppError('NOT_FOUND', '未找到该海灵。', 404);
    const species = SEA_SPIRIT_SPECIES_MAP.get(spirit.speciesId);
    if (!species) throw new AppError('NOT_FOUND', '无效的海灵种类。', 404);

    if (spirit.level >= SPIRIT_MAX_LEVEL) {
      throw new AppError('MAX_LEVEL', '该海灵已达到最高等级 Lv.60。', 400);
    }
    const reqAtCurrent = expRequiredForSpiritLevel(spirit.level);
    if (isSpiritBreakthroughGate(spirit.level) && Number(spirit.exp ?? 0) >= reqAtCurrent) {
      throw new AppError('BREAKTHROUGH_REQUIRED', `海灵已达 Lv.${spirit.level} 突破瓶颈，请先消耗海灵露完成突破。`, 400);
    }

    // Calculate exact XP room up to the next breakthrough gate or max level so we never waste player's fish!
    let xpNeededToCap = 0;
    let simLv = spirit.level;
    let simExp = Number(spirit.exp ?? 0);
    while (simLv < SPIRIT_MAX_LEVEL) {
      const req = expRequiredForSpiritLevel(simLv);
      xpNeededToCap += Math.max(0, req - simExp);
      simExp = 0;
      if (isSpiritBreakthroughGate(simLv)) break;
      simLv += 1;
    }

    const { items } = await computeFeedCandidatesTx(tx, playerId, species, rarities, Boolean(options.preferBiomeOnly));
    if (items.length === 0) {
      throw new AppError('INSUFFICIENT_RESOURCES', '背包中没有符合条件的未锁定、非专精保护鱼获可供投喂。', 400);
    }

    const maxFishLimit = options.maxFishCount && options.maxFishCount > 0
      ? Math.min(500_000, Math.floor(options.maxFishCount))
      : 500_000;

    let remainingFishBudget = maxFishLimit;
    let gainedXp = 0;
    let consumedFish = 0;
    const deductions: Array<{ fishId: string; take: number }> = [];

    for (const item of items) {
      if (remainingFishBudget <= 0 || gainedXp >= xpNeededToCap) break;
      const xpLeft = Math.max(0, xpNeededToCap - gainedXp);
      const maxNeededForXp = Math.ceil(xpLeft / item.xpEach);
      const take = Math.min(item.quantity, remainingFishBudget, maxNeededForXp);
      if (take <= 0) continue;
      deductions.push({ fishId: item.fishId, take });
      consumedFish += take;
      gainedXp += take * item.xpEach;
      remainingFishBudget -= take;
    }

    if (consumedFish <= 0) {
      throw new AppError('INVALID_ACTION', '当前无需投喂更多鱼获。', 400);
    }

    for (const d of deductions) {
      await tx.update(schema.playerInventoryFish)
        .set({ quantity: sql`GREATEST(0, ${schema.playerInventoryFish.quantity} - ${d.take})` })
        .where(and(
          eq(schema.playerInventoryFish.playerId, playerId),
          eq(schema.playerInventoryFish.fishId, d.fishId),
        ));
    }

    const progress = applySpiritExpProgress(spirit.level, Number(spirit.exp ?? 0), gainedXp);
    const [updated] = await tx.update(schema.playerSeaSpirits)
      .set({
        level: progress.level,
        exp: progress.exp,
        updatedAt: new Date(),
      })
      .where(eq(schema.playerSeaSpirits.id, spirit.id))
      .returning();

    return {
      spiritId: spirit.id,
      consumedFish,
      gainedXp,
      level: updated?.level ?? progress.level,
      exp: Number(updated?.exp ?? progress.exp),
      levelsGained: progress.levelsGained,
      cappedAtBreakthrough: progress.cappedAtBreakthrough,
    };
  });
}

export async function breakthroughSeaSpirit(playerId: string, spiritId: string) {
  await ensurePhantomTideTables();
  return withPlayerLock(playerId, async (tx) => {
    const st = await ensurePlayerSpiritStateTx(tx, playerId);
    const spirit = (await tx.select().from(schema.playerSeaSpirits).where(and(
      eq(schema.playerSeaSpirits.id, spiritId),
      eq(schema.playerSeaSpirits.playerId, playerId),
    )))[0];
    if (!spirit) throw new AppError('NOT_FOUND', '未找到该海灵。', 404);
    if (!isSpiritBreakthroughGate(spirit.level)) {
      throw new AppError('NOT_ELIGIBLE', '海灵当前未处于 10/20/30/40/50 级突破档位。', 400);
    }
    const reqExp = expRequiredForSpiritLevel(spirit.level);
    if (Number(spirit.exp ?? 0) < reqExp) {
      throw new AppError('NOT_ELIGIBLE', `请先将海灵喂至当前等级经验满格（${spirit.exp}/${reqExp}）。`, 400);
    }
    const dewCost = BREAKTHROUGH_DEW_COSTS[spirit.level] ?? 50;
    const currentDew = Number(st.spiritDew ?? 0);
    if (currentDew < dewCost) {
      throw new AppError('INSUFFICIENT_RESOURCES', `海灵露不足，本次突破需要 ${dewCost} 份（当前 ${currentDew} 份）。`, 400);
    }

    const now = new Date();
    const nextLevel = Math.min(SPIRIT_MAX_LEVEL, spirit.level + 1);
    await tx.update(schema.playerSpiritState)
      .set({ spiritDew: currentDew - dewCost, updatedAt: now })
      .where(eq(schema.playerSpiritState.playerId, playerId));

    await tx.update(schema.playerSeaSpirits)
      .set({ level: nextLevel, exp: 0, updatedAt: now })
      .where(eq(schema.playerSeaSpirits.id, spirit.id));

    return {
      spiritId: spirit.id,
      newLevel: nextLevel,
      dewSpent: dewCost,
      remainingDew: currentDew - dewCost,
    };
  });
}

export async function rerollSpiritTraits(playerId: string, spiritId: string, lockSlotIndex?: number | null) {
  await ensurePhantomTideTables();
  return withPlayerLock(playerId, async (tx) => {
    const vState = await ensurePlayerVariantStateTx(tx, playerId);
    const spirit = (await tx.select().from(schema.playerSeaSpirits).where(and(
      eq(schema.playerSeaSpirits.id, spiritId),
      eq(schema.playerSeaSpirits.playerId, playerId),
    )))[0];
    if (!spirit) throw new AppError('NOT_FOUND', '未找到该海灵。', 404);
    const species = SEA_SPIRIT_SPECIES_MAP.get(spirit.speciesId);
    if (!species) throw new AppError('NOT_FOUND', '无效的海灵种类。', 404);

    const totalSlots = maxTraitSlotsForSpirit(species.tier, spirit.stars, spirit.isShiny);
    const currentTraits = ensureTraitSlotsFilled(spirit.traits ?? [], totalSlots);

    const hasValidLock =
      typeof lockSlotIndex === 'number' &&
      Number.isInteger(lockSlotIndex) &&
      lockSlotIndex >= 0 &&
      lockSlotIndex < totalSlots &&
      totalSlots > 1;

    const cost = hasValidLock ? TRAIT_REROLL_LOCKED_GLEAM_COST : TRAIT_REROLL_GLEAM_COST;
    const gleam = Number(vState.phantomGleam ?? 0);
    if (gleam < cost) {
      throw new AppError('INSUFFICIENT_RESOURCES', `幻潮微光不足，洗练词条需要 ${cost} 份（当前 ${gleam} 份）。`, 400);
    }

    const usedIds = new Set<string>();
    const nextTraits: schema.SeaSpiritTrait[] = new Array(totalSlots);
    if (hasValidLock) {
      const kept = currentTraits[lockSlotIndex!]!;
      nextTraits[lockSlotIndex!] = kept;
      usedIds.add(kept.id);
    }
    for (let i = 0; i < totalSlots; i += 1) {
      if (hasValidLock && i === lockSlotIndex) continue;
      const rolled = rollSingleTrait(usedIds);
      usedIds.add(rolled.id);
      nextTraits[i] = rolled;
    }

    const now = new Date();
    await tx.update(schema.playerVariantState)
      .set({ phantomGleam: gleam - cost, updatedAt: now })
      .where(eq(schema.playerVariantState.playerId, playerId));

    await tx.update(schema.playerSeaSpirits)
      .set({ traits: nextTraits, updatedAt: now })
      .where(eq(schema.playerSeaSpirits.id, spirit.id));

    return {
      spiritId: spirit.id,
      traits: nextTraits.map((t) => ({ ...t, ...formatTraitText(t) })),
      gleamSpent: cost,
      phantomGleam: gleam - cost,
    };
  });
}

export function computeEffectiveDispatchRations(basePoints: number, traits: schema.SeaSpiritTrait[] | null | undefined): number {
  const discountPct = Math.min(50, getTraitValue(traits, 'light_rations'));
  return Math.max(20, Math.round(basePoints * (1 - discountPct / 100)));
}

export function computeEffectiveDispatchDurationMs(
  hours: number,
  speciesId: string,
  traits: schema.SeaSpiritTrait[] | null | undefined,
): number {
  const traitPct = Math.min(35, getTraitValue(traits, 'swift_voyage'));
  const speciesPct = speciesId === 'amber_turtle' ? 15 : 0;
  const totalReduction = Math.min(45, traitPct + speciesPct);
  return Math.max(30 * 60_000, Math.round(hours * 3600_000 * (1 - totalReduction / 100)));
}

export async function startSpiritDispatch(
  playerId: string,
  params: {
    spiritId: string;
    biomeId: string;
    durationHours: number;
    paymentMode?: 'fish' | 'gold';
  },
) {
  await ensurePhantomTideTables();
  const durCfg = DISPATCH_DURATION_MAP.get(Number(params.durationHours));
  if (!durCfg) {
    throw new AppError('INVALID_INPUT', '巡游时长仅支持 4 / 8 / 12 小时。', 400);
  }
  const paymentMode = params.paymentMode === 'gold' ? 'gold' : 'fish';

  return withPlayerLock(playerId, async (tx) => {
    const [vState, spiritState, spiritRows, activeDispatches, biomeRow, playerBiomeRow, playerRow] = await Promise.all([
      ensurePlayerVariantStateTx(tx, playerId),
      ensurePlayerSpiritStateTx(tx, playerId),
      tx.select().from(schema.playerSeaSpirits).where(and(
        eq(schema.playerSeaSpirits.id, params.spiritId),
        eq(schema.playerSeaSpirits.playerId, playerId),
      )),
      tx.select().from(schema.playerSpiritDispatches).where(and(
        eq(schema.playerSpiritDispatches.playerId, playerId),
        eq(schema.playerSpiritDispatches.status, 'active'),
      )),
      tx.select().from(schema.biomes).where(eq(schema.biomes.id, params.biomeId)),
      tx.select().from(schema.playerBiomes).where(and(
        eq(schema.playerBiomes.playerId, playerId),
        eq(schema.playerBiomes.biomeId, params.biomeId),
      )),
      tx.select({ gold: schema.players.gold }).from(schema.players).where(eq(schema.players.id, playerId)),
    ]);

    const spirit = spiritRows[0];
    if (!spirit) throw new AppError('NOT_FOUND', '未找到该海灵。', 404);
    const species = SEA_SPIRIT_SPECIES_MAP.get(spirit.speciesId);
    if (!species) throw new AppError('NOT_FOUND', '无效的海灵种类。', 404);
    if (spirit.status === 'companion') {
      throw new AppError('SPIRIT_BUSY', '该海灵正在随行出战中，请先切换随行海灵再派遣。', 400);
    }
    if (spirit.status === 'dispatched') {
      throw new AppError('SPIRIT_BUSY', '该海灵已在巡游途中。', 400);
    }

    const biome = biomeRow[0];
    if (!biome) throw new AppError('NOT_FOUND', '目标水域不存在。', 404);
    const isUnlocked = biome.id === 'b_001' || Boolean(playerBiomeRow[0]?.isUnlocked);
    if (!isUnlocked) {
      throw new AppError('BIOME_LOCKED', `尚未解锁「${biome.name}」，无法派遣海灵前往。`, 400);
    }

    const unlockedSlots = computeUnlockedDispatchSlots(Number(vState.totalDiscoveredCombos ?? 0));
    const usedSlots = new Set(activeDispatches.map((d: any) => Number(d.slotIndex)));
    let freeSlot = 0;
    for (let s = 1; s <= unlockedSlots; s += 1) {
      if (!usedSlots.has(s)) {
        freeSlot = s;
        break;
      }
    }
    if (freeSlot <= 0) {
      throw new AppError('NO_DISPATCH_SLOT', `当前 ${unlockedSlots} 个巡游队列已满（点亮 15 / 60 条异色图鉴可解锁第 2 / 第 3 队列）。`, 400);
    }

    // Deduct rations (fish preferred; gold fallback)
    const rationPoints = computeEffectiveDispatchRations(durCfg.rationPoints, spirit.traits);
    let fishConsumed = 0;
    let goldSpent = 0;

    if (paymentMode === 'fish') {
      const { items, totalXp } = await computeFeedCandidatesTx(tx, playerId, species, ['common', 'uncommon', 'fine', 'rare'], false);
      if (totalXp < rationPoints) {
        throw new AppError(
          'INSUFFICIENT_RATIONS',
          `背包中未锁定的普通~稀有鱼口粮不足（需要 ${rationPoints} 点，当前 ${totalXp} 点），可改用金币补给（${(rationPoints * RATION_GOLD_PER_POINT).toLocaleString('zh-CN')} 金币）。`,
          400,
        );
      }
      let gathered = 0;
      for (const item of items) {
        if (gathered >= rationPoints) break;
        const unitPts = Math.max(1, Math.round(item.xpEach / (item.isPreferred ? 1.5 : 1)));
        const need = Math.ceil((rationPoints - gathered) / unitPts);
        const take = Math.min(item.quantity, need);
        if (take <= 0) continue;
        await tx.update(schema.playerInventoryFish)
          .set({ quantity: sql`GREATEST(0, ${schema.playerInventoryFish.quantity} - ${take})` })
          .where(and(
            eq(schema.playerInventoryFish.playerId, playerId),
            eq(schema.playerInventoryFish.fishId, item.fishId),
          ));
        gathered += take * unitPts;
        fishConsumed += take;
      }
    } else {
      goldSpent = rationPoints * RATION_GOLD_PER_POINT;
      const playerGold = Number(playerRow[0]?.gold ?? 0);
      if (playerGold < goldSpent) {
        throw new AppError('INSUFFICIENT_GOLD', `金币不足，需要 ${goldSpent.toLocaleString('zh-CN')} 金币准备巡游补给。`, 400);
      }
      await tx.update(schema.players)
        .set({ gold: sql`GREATEST(0, ${schema.players.gold} - ${goldSpent})` })
        .where(eq(schema.players.id, playerId));
    }

    const now = new Date();
    const durationMs = computeEffectiveDispatchDurationMs(durCfg.hours, species.id, spirit.traits);
    const endsAt = new Date(now.getTime() + durationMs);

    const [dispatch] = await tx.insert(schema.playerSpiritDispatches).values({
      playerId,
      spiritId: spirit.id,
      slotIndex: freeSlot,
      biomeId: biome.id,
      durationHours: durCfg.hours,
      status: 'active',
      startedAt: now,
      endsAt,
    }).returning();

    await tx.update(schema.playerSeaSpirits)
      .set({ status: 'dispatched', updatedAt: now })
      .where(eq(schema.playerSeaSpirits.id, spirit.id));

    return {
      dispatchId: dispatch.id,
      slotIndex: freeSlot,
      biomeId: biome.id,
      biomeName: biome.name,
      durationHours: durCfg.hours,
      startedAt: now.toISOString(),
      endsAt: endsAt.toISOString(),
      fishConsumed,
      goldSpent,
      dailyClaimsUsed: spiritState.dailyDispatchDate === chinaDateString(now) ? Number(spiritState.dailyDispatchClaims ?? 0) : 0,
      dailyClaimsLimit: DAILY_DISPATCH_CLAIM_LIMIT,
    };
  });
}

export async function claimSpiritDispatch(playerId: string, dispatchId: string) {
  await ensurePhantomTideTables();
  await ensureTrophyFishTables();
  const playerCtx = await loadPlayerContext(playerId);
  const playerTotalLuck = Math.max(0, Number(playerCtx.stats.total.luck ?? 0));

  const rewardSummary = await withPlayerLock(playerId, async (tx) => {
    const now = new Date();
    const today = chinaDateString(now);

    const [vState, st, dispatchRows] = await Promise.all([
      ensurePlayerVariantStateTx(tx, playerId),
      ensurePlayerSpiritStateTx(tx, playerId),
      tx.select().from(schema.playerSpiritDispatches).where(and(
        eq(schema.playerSpiritDispatches.id, dispatchId),
        eq(schema.playerSpiritDispatches.playerId, playerId),
      )),
    ]);

    const dispatch = dispatchRows[0];
    if (!dispatch) throw new AppError('NOT_FOUND', '未找到该巡游记录。', 404);
    if (dispatch.status !== 'active') {
      throw new AppError('ALREADY_CLAIMED', '该巡游奖励已领取。', 400);
    }
    if (now.getTime() < new Date(dispatch.endsAt).getTime()) {
      throw new AppError('NOT_READY', '海灵尚未巡游归来，请稍候领取。', 400);
    }

    const usedToday = st.dailyDispatchDate === today ? Number(st.dailyDispatchClaims ?? 0) : 0;
    if (usedToday >= DAILY_DISPATCH_CLAIM_LIMIT) {
      throw new AppError('DAILY_LIMIT_REACHED', `今日巡游结算次数已达上限（${DAILY_DISPATCH_CLAIM_LIMIT}/${DAILY_DISPATCH_CLAIM_LIMIT}），明日 00:00 重置。`, 400);
    }

    const [spiritRows, biomeRows, biomeFish, invRows, masteryTargets, masteryProgress, existingVariants] = await Promise.all([
      tx.select().from(schema.playerSeaSpirits).where(eq(schema.playerSeaSpirits.id, dispatch.spiritId)),
      tx.select().from(schema.biomes).where(eq(schema.biomes.id, dispatch.biomeId)),
      tx.select().from(schema.fish).where(eq(schema.fish.biomeId, dispatch.biomeId)),
      tx.select({ fishId: schema.playerInventoryFish.fishId, totalCaught: schema.playerInventoryFish.totalCaught })
        .from(schema.playerInventoryFish)
        .where(eq(schema.playerInventoryFish.playerId, playerId)),
      tx.select().from(schema.masteryTargets).where(eq(schema.masteryTargets.biomeId, dispatch.biomeId)),
      tx.select().from(schema.playerMasteryProgress).where(eq(schema.playerMasteryProgress.playerId, playerId)),
      tx.select({ fishId: schema.playerVariantFish.fishId, variantType: schema.playerVariantFish.variantType })
        .from(schema.playerVariantFish)
        .where(eq(schema.playerVariantFish.playerId, playerId)),
    ]);

    const spirit = spiritRows[0];
    if (!spirit) throw new AppError('NOT_FOUND', '关联海灵记录缺失。', 404);
    const species = SEA_SPIRIT_SPECIES_MAP.get(spirit.speciesId)!;
    const biome = biomeRows[0];
    const durCfg = DISPATCH_DURATION_MAP.get(dispatch.durationHours) ?? DISPATCH_DURATIONS[0]!;

    const isPreferredBiome = species.preferredBiomes.includes(dispatch.biomeId);
    const lvScale = 1 + (Math.max(1, spirit.level) - 1) * 0.008 + spirit.stars * 0.06;

    // 1. 拟真时间垂钓：不吃力量（每杆固定 1 条鱼）、继承人物部分运气、无主号保底/奥秘指引、不产经验/直接金币/宝箱/装备
    const discoveredFishIds = new Set<string>(invRows.filter((r: any) => Number(r.totalCaught ?? 0) > 0).map((r: any) => String(r.fishId)));
    const completedTargetIds = new Set<string>(masteryProgress.filter((p: any) => Number(p.completedLevel ?? 0) >= 1).map((p: any) => String(p.targetId)));
    const neededMasteryFishIds = new Set<string>(
      masteryTargets.filter((t: any) => !completedTargetIds.has(String(t.id))).map((t: any) => String(t.fishId)),
    );

    const masteryHunterPct = getTraitValue(spirit.traits, 'mastery_hunter') + (species.id === 'glaze_otter' ? 25 : 0);
    const trophySpeciesCount = await loadPlayerTrophySpeciesCount(playerId, tx);
    const trophyResonance = computeTrophyResonance(trophySpeciesCount);
    const spiritMods = computeCompanionModifiers(spirit);
    const biomeOrderIndex = Number(biome?.orderIndex ?? 1);

    const fishingProfile = computeDispatchFishingProfile({
      durationHours: dispatch.durationHours,
      level: spirit.level,
      stars: spirit.stars,
      isShiny: Boolean(spirit.isShiny),
      isPreferredBiome,
      playerTotalLuck,
    });

    const sim = simulateDispatchFishing({
      totalCasts: fishingProfile.totalCasts,
      inheritedLuck: fishingProfile.inheritedLuck,
      biomeFish,
      discoveredFishIds,
      neededMasteryFishIds,
      masteryHunterPct,
      biomeOrderIndex,
      weightMult: spiritMods.weightMult,
      trophyRateMult: spiritMods.trophyRateMult * trophyResonance.trophyRateMult,
    });
    const fishAgg = sim.fishAgg;

    if (fishAgg.size > 0) {
      const insertRows = Array.from(fishAgg.values()).map((entry) => ({
        playerId,
        fishId: entry.fish.id,
        quantity: entry.qty,
        totalCaught: entry.qty,
        firstCaughtAt: now,
        lastCaughtAt: now,
      }));
      await tx.insert(schema.playerInventoryFish).values(insertRows).onConflictDoUpdate({
        target: [schema.playerInventoryFish.playerId, schema.playerInventoryFish.fishId],
        set: {
          quantity: sql`${schema.playerInventoryFish.quantity} + excluded.quantity`,
          totalCaught: sql`${schema.playerInventoryFish.totalCaught} + excluded.total_caught`,
          lastCaughtAt: sql`GREATEST(${schema.playerInventoryFish.lastCaughtAt}, excluded.last_caught_at)`,
        },
      });
    }

    // 静默更新个人巨物最佳记录（仅助推生态图鉴羁绊二阶，不占世界纪录、不发全服通告）
    if (sim.trophiesFound.length > 0) {
      for (const tr of sim.trophiesFound) {
        await tx.execute(sql`
          INSERT INTO trophy_fish_player_bests (player_id, fish_id, biome_id, weight_grams, tier, trophy_count, caught_at)
          VALUES (${playerId}::uuid, ${tr.fishId}, ${dispatch.biomeId}, ${tr.weightGrams}, ${tr.tier}, ${tr.count}, NOW())
          ON CONFLICT (player_id, fish_id) DO UPDATE SET
            weight_grams = GREATEST(trophy_fish_player_bests.weight_grams, EXCLUDED.weight_grams),
            tier = CASE
              WHEN EXCLUDED.tier = 'legendary_trophy' OR trophy_fish_player_bests.tier = 'legendary_trophy' THEN 'legendary_trophy'
              WHEN EXCLUDED.tier = 'trophy' OR trophy_fish_player_bests.tier = 'trophy' THEN 'trophy'
              WHEN EXCLUDED.tier = 'plump' OR trophy_fish_player_bests.tier = 'plump' THEN 'plump'
              ELSE trophy_fish_player_bests.tier
            END,
            caught_at = CASE WHEN EXCLUDED.weight_grams > trophy_fish_player_bests.weight_grams THEN NOW() ELSE trophy_fish_player_bests.caught_at END,
            trophy_count = trophy_fish_player_bests.trophy_count + EXCLUDED.trophy_count
        `);
      }
    }

    // 2. Variant fish discovery rolls (core 5+3 + Trophy bridge!)
    const extraVariantRolls =
      species.id === 'void_wyrmling' && DEEP_DISPATCH_BIOMES.has(dispatch.biomeId) ? 1 : 0;
    const totalVariantRolls = durCfg.variantRolls + extraVariantRolls;
    const variantScentPct = getTraitValue(spirit.traits, 'variant_scent') + (species.id === 'star_jelly' ? 20 : 0);
    const variantRollChance = Math.min(
      0.8,
      durCfg.baseVariantChance *
      (isPreferredBiome ? 1.25 : 1) *
      (spirit.isShiny ? 1.15 : 1) *
      (1 + variantScentPct / 100) *
      trophyResonance.dispatchVariantMult *
      Math.min(1.35, lvScale),
    );

    const existingVariantSet = new Set(existingVariants.map((v: any) => `${v.fishId}:${v.variantType}`));
    const variantWeights = computeVariantWeights({
      companionAffinity: species.affinityVariant,
    });
    // Slightly boost species affinity even more during patrol
    variantWeights[species.affinityVariant] += 50;

    const variantFound: PendingVariantCatch[] = [];
    const variantPool = biomeFish.filter((f: any) => f.rarity !== 'arcane' || Math.random() < 0.08);
    if (variantPool.length > 0) {
      for (let r = 0; r < totalVariantRolls; r += 1) {
        if (Math.random() >= variantRollChance) continue;
        const vType = pickVariantType(variantWeights);
        // Favor undiscovered variant combos in target biome
        const poolWithBias = variantPool.map((f: any) => {
          const rWeight =
            f.rarity === 'arcane' ? 0.25 :
            f.rarity === 'exotic' ? 0.6 :
            f.rarity === 'mythic' ? 1.4 :
            f.rarity === 'legendary' ? 3.5 :
            f.rarity === 'epic' ? 8 :
            f.rarity === 'rare' ? 14 : 20;
          const undiscoveredBonus = existingVariantSet.has(`${f.id}:${vType}`) ? 1 : 2.8;
          return { fish: f, w: rWeight * undiscoveredBonus };
        });
        const tw = poolWithBias.reduce((s: number, x: any) => s + x.w, 0);
        let roll = Math.random() * tw;
        let picked = poolWithBias[poolWithBias.length - 1]!.fish;
        for (const item of poolWithBias) {
          roll -= item.w;
          if (roll <= 0) {
            picked = item.fish;
            break;
          }
        }
        existingVariantSet.add(`${picked.id}:${vType}`);
        const wRoll = rollSingleFishWeight(
          picked.rarity,
          biomeOrderIndex,
          spiritMods.weightMult,
          spiritMods.trophyRateMult * trophyResonance.trophyRateMult * 3,
        );
        variantFound.push({
          fishId: picked.id,
          fishName: picked.name,
          rarity: picked.rarity,
          biomeId: dispatch.biomeId,
          variantType: vType,
          weightGrams: wRoll.weightGrams,
          trophyTier: wRoll.tier,
          caughtAt: now,
        });
      }
    }

    if (variantFound.length > 0) {
      await persistVariantBatchTx(tx, {
        playerId,
        catches: variantFound,
        nextDryCasts: Number(vState.dryCasts ?? 0),
        nextElixirCharges: Number(vState.elixirCharges ?? 0),
        nextElixirVariantType: (vState.elixirVariantType as VariantTypeId | null) ?? null,
        now,
      });
      const { refreshAquariumBonusesIfFishDisplayedTx } = await import('./aquarium.js');
      await refreshAquariumBonusesIfFishDisplayedTx(tx, playerId, variantFound.map((v) => v.fishId));
      // 巡游发现的异色鱼若对应鱼种尚未在普通图鉴点亮，同步记录 1 条 total_caught 助推图鉴与羁绊一阶
      const variantDiscoveryIds = Array.from(new Set(
        variantFound.map((v) => v.fishId).filter((fid) => !discoveredFishIds.has(fid) && !fishAgg.has(fid)),
      ));
      if (variantDiscoveryIds.length > 0) {
        await tx.insert(schema.playerInventoryFish).values(
          variantDiscoveryIds.map((fishId) => ({
            playerId,
            fishId,
            quantity: 0,
            totalCaught: 1,
            firstCaughtAt: now,
            lastCaughtAt: now,
          })),
        ).onConflictDoUpdate({
          target: [schema.playerInventoryFish.playerId, schema.playerInventoryFish.fishId],
          set: {
            totalCaught: sql`GREATEST(${schema.playerInventoryFish.totalCaught}, 1)`,
            lastCaughtAt: sql`GREATEST(${schema.playerInventoryFish.lastCaughtAt}, excluded.last_caught_at)`,
          },
        });
      }
    }

    // 3. Spirit growth materials & rare extras
    const relicNosePct = getTraitValue(spirit.traits, 'relic_nose');
    const dewMult = (species.id === 'gilded_crab' ? 1.25 : 1) * (isPreferredBiome ? 1.15 : 1) * (1 + relicNosePct / 100);
    const dewGained = Math.max(1, Math.round((durCfg.dewMin + Math.random() * (durCfg.dewMax - durCfg.dewMin)) * dewMult));
    const spiritExpGained = Math.round(durCfg.spiritExp * (isPreferredBiome ? 1.25 : 1));

    const carbonChance = Math.min(
      0.75,
      durCfg.carbonChance * (species.id === 'amber_turtle' ? 2 : 1) * (1 + relicNosePct / 100),
    );
    const furnaceCarbonGained = Math.random() < carbonChance
      ? durCfg.carbonMin + Math.floor(Math.random() * (durCfg.carbonMax - durCfg.carbonMin + 1))
      : 0;

    const bonusNormalEgg = Math.random() < durCfg.bonusEggChance ? 1 : 0;

    if (furnaceCarbonGained > 0) {
      const itemKey = `player-items:${playerId}`;
      const itemRow = (await tx.select().from(schema.globalSettings).where(eq(schema.globalSettings.key, itemKey)))[0];
      const prevItems = itemRow?.value && typeof itemRow.value === 'object' ? { ...(itemRow.value as Record<string, number>) } : {};
      prevItems.furnace_carbon = Number(prevItems.furnace_carbon ?? 0) + furnaceCarbonGained;
      await tx.insert(schema.globalSettings).values({ key: itemKey, value: prevItems })
        .onConflictDoUpdate({ target: schema.globalSettings.key, set: { value: prevItems, updatedAt: now } });
    }

    const expRes = applySpiritExpProgress(spirit.level, Number(spirit.exp ?? 0), spiritExpGained);
    await tx.update(schema.playerSeaSpirits)
      .set({
        status: 'idle',
        level: expRes.level,
        exp: expRes.exp,
        updatedAt: now,
      })
      .where(eq(schema.playerSeaSpirits.id, spirit.id));

    await tx.update(schema.playerSpiritState)
      .set({
        spiritDew: sql`${schema.playerSpiritState.spiritDew} + ${dewGained}`,
        normalEggs: sql`${schema.playerSpiritState.normalEggs} + ${bonusNormalEgg}`,
        dailyDispatchDate: today,
        dailyDispatchClaims: usedToday + 1,
        updatedAt: now,
      })
      .where(eq(schema.playerSpiritState.playerId, playerId));

    const rewardSummary = {
      biomeId: dispatch.biomeId,
      biomeName: biome?.name ?? dispatch.biomeId,
      spiritName: spirit.nickname || species.name,
      isPreferredBiome,
      totalCasts: fishingProfile.totalCasts,
      castIntervalSec: fishingProfile.castIntervalSec,
      inheritedLuck: fishingProfile.inheritedLuck,
      luckInheritPct: fishingProfile.luckInheritPct,
      rarityCounts: sim.rarityCounts,
      totalFishCount: Array.from(fishAgg.values()).reduce((s, x) => s + x.qty, 0),
      fishCaught: Array.from(fishAgg.values())
        .sort((a, b) => (DISPATCH_RARITY_RANK[b.fish.rarity] ?? 0) - (DISPATCH_RARITY_RANK[a.fish.rarity] ?? 0) || b.qty - a.qty)
        .map((x) => ({
          fishId: x.fish.id,
          name: x.fish.name,
          rarity: x.fish.rarity,
          imagePath: x.fish.imagePath,
          quantity: x.qty,
          isNewDiscovery: x.isNewDiscovery,
          isMasteryNeed: x.isMasteryNeed,
        })),
      trophiesFound: sim.trophiesFound,
      variantFishFound: variantFound.map((v) => ({
        fishId: v.fishId,
        name: v.fishName,
        rarity: v.rarity,
        variantType: v.variantType,
        variantName: VARIANT_TYPE_MAP.get(v.variantType)?.shortName ?? v.variantType,
        weightGrams: v.weightGrams,
        trophyTier: v.trophyTier ?? 'normal',
      })),
      spiritDewGained: dewGained,
      spiritExpGained,
      spiritLevelAfter: expRes.level,
      spiritLevelsGained: expRes.levelsGained,
      furnaceCarbonGained,
      bonusNormalEgg,
      dailyClaimsUsed: usedToday + 1,
      dailyClaimsLimit: DAILY_DISPATCH_CLAIM_LIMIT,
    };

    await tx.update(schema.playerSpiritDispatches)
      .set({
        status: 'claimed',
        rewardResult: rewardSummary,
        claimedAt: now,
      })
      .where(eq(schema.playerSpiritDispatches.id, dispatch.id));

    return rewardSummary;
  });

  invalidatePlayerBondCache(playerId);
  return rewardSummary;
}

export async function getPhantomTideOverview(playerId: string) {
  await ensurePhantomTideTables();
  const now = new Date();
  const today = chinaDateString(now);

  const [
    playerRow,
    vState,
    sState,
    spirits,
    dispatches,
    allBiomes,
    playerBiomes,
    allMasteryTargets,
    playerMasteryRows,
    variantBiomeCounts,
    totalFishCountRow,
    trophySpeciesCount,
    trophyBiomeCounts,
    grandSlamFishIds,
    playerCtx,
  ] = await Promise.all([
    db.select({ totalCasts: schema.players.totalCasts, currentBiomeId: schema.players.currentBiomeId })
      .from(schema.players).where(eq(schema.players.id, playerId)),
    ensurePlayerVariantStateTx(db, playerId),
    ensurePlayerSpiritStateTx(db, playerId),
    db.select().from(schema.playerSeaSpirits).where(eq(schema.playerSeaSpirits.playerId, playerId)),
    db.select().from(schema.playerSpiritDispatches)
      .where(and(eq(schema.playerSpiritDispatches.playerId, playerId), eq(schema.playerSpiritDispatches.status, 'active')))
      .orderBy(asc(schema.playerSpiritDispatches.slotIndex)),
    db.select().from(schema.biomes).orderBy(asc(schema.biomes.orderIndex)),
    db.select().from(schema.playerBiomes).where(eq(schema.playerBiomes.playerId, playerId)),
    db.select().from(schema.masteryTargets),
    db.select().from(schema.playerMasteryProgress).where(eq(schema.playerMasteryProgress.playerId, playerId)),
    db.execute(sql`
      SELECT f.biome_id AS biome_id, COUNT(*)::int AS discovered
      FROM player_variant_fish pvf
      JOIN fish f ON f.id = pvf.fish_id
      WHERE pvf.player_id = ${playerId} AND pvf.total_caught > 0
      GROUP BY f.biome_id
    `),
    db.execute(sql`SELECT COUNT(*)::int AS cnt FROM fish`),
    loadPlayerTrophySpeciesCount(playerId, db),
    db.execute(sql`
      SELECT biome_id, COUNT(*)::int AS cnt
      FROM trophy_fish_player_bests
      WHERE player_id = ${playerId}::uuid AND tier IN ('trophy', 'legendary_trophy')
      GROUP BY biome_id
    `).catch(() => ({ rows: [] })),
    loadPlayerGrandSlamFishIds(playerId, db),
    loadPlayerContext(playerId).catch(() => null),
  ]);
  const playerTotalLuck = Math.max(0, Number(playerCtx?.stats?.total?.luck ?? 0));

  const discoveredCombos = Number(vState.totalDiscoveredCombos ?? 0);
  const grandSlamCount = grandSlamFishIds.size;
  const totalFishSpecies = Number((totalFishCountRow as any)?.rows?.[0]?.cnt ?? 1122);
  const hardPity = computeEffectiveVariantHardPity(discoveredCombos);
  const unlockedDispatchSlots = computeUnlockedDispatchSlots(discoveredCombos);
  const claimedSet = new Set<string>(Array.isArray(vState.claimedMilestones) ? vState.claimedMilestones : []);
  const claimableComboMilestones = VARIANT_MILESTONES.filter(
    (m) => discoveredCombos >= m.requiredCombos && !claimedSet.has(m.id),
  ).length;
  const claimableGrandSlamMilestones = VARIANT_GRAND_SLAM_MILESTONES.filter(
    (m) => grandSlamCount >= m.requiredGrandSlams && !claimedSet.has(m.id),
  ).length;
  const claimableMilestones = claimableComboMilestones + claimableGrandSlamMilestones;

  const spiritBySpecies = new Map(spirits.map((s) => [s.speciesId, s]));
  const spiritById = new Map(spirits.map((s) => [s.id, s]));
  const biomeMap = new Map(allBiomes.map((b) => [b.id, b]));
  const unlockedBiomeSet = new Set<string>(['b_001']);
  for (const pb of playerBiomes) {
    if (pb.isUnlocked) unlockedBiomeSet.add(pb.biomeId);
  }

  const completedMasteryIds = new Set(playerMasteryRows.filter((r) => Number(r.completedLevel ?? 0) >= 1).map((r) => r.targetId));
  const incompleteMasteryByBiome = new Map<string, number>();
  for (const t of allMasteryTargets) {
    if (!completedMasteryIds.has(t.id)) {
      incompleteMasteryByBiome.set(t.biomeId, (incompleteMasteryByBiome.get(t.biomeId) ?? 0) + 1);
    }
  }
  const variantDiscoveredByBiome = new Map<string, number>();
  for (const r of ((variantBiomeCounts as any)?.rows ?? [])) {
    variantDiscoveredByBiome.set(String(r.biome_id), Number(r.discovered ?? 0));
  }
  const trophyCountByBiome = new Map<string, number>();
  for (const r of ((trophyBiomeCounts as any)?.rows ?? [])) {
    trophyCountByBiome.set(String(r.biome_id), Number(r.cnt ?? 0));
  }
  const trophyResonance = computeTrophyResonance(trophySpeciesCount);

  const formattedSpirits = SEA_SPIRIT_SPECIES.map((def) => {
    const owned = spiritBySpecies.get(def.id) ?? null;
    if (!owned) {
      return {
        species: {
          ...def,
          affinityVariantName: VARIANT_TYPE_MAP.get(def.affinityVariant)?.shortName ?? def.affinityVariant,
          affinityColor: VARIANT_TYPE_MAP.get(def.affinityVariant)?.accentColor ?? '#38bdf8',
          preferredBiomeNames: def.preferredBiomes.map((bid) => biomeMap.get(bid)?.name ?? bid),
        },
        owned: false,
        instance: null,
      };
    }
    const maxSlots = maxTraitSlotsForSpirit(def.tier, owned.stars, owned.isShiny);
    const reqExp = owned.level >= SPIRIT_MAX_LEVEL ? 0 : expRequiredForSpiritLevel(owned.level);
    const nextStarShards = owned.stars < SPIRIT_MAX_STARS ? (STAR_UPGRADE_SHARDS[owned.stars] ?? 0) : 0;
    const mods = computeCompanionModifiers(owned);
    const needsBreakthrough = isSpiritBreakthroughGate(owned.level) && Number(owned.exp ?? 0) >= reqExp;
    return {
      species: {
        ...def,
        affinityVariantName: VARIANT_TYPE_MAP.get(def.affinityVariant)?.shortName ?? def.affinityVariant,
        affinityColor: VARIANT_TYPE_MAP.get(def.affinityVariant)?.accentColor ?? '#38bdf8',
        preferredBiomeNames: def.preferredBiomes.map((bid) => biomeMap.get(bid)?.name ?? bid),
      },
      owned: true,
      instance: {
        id: owned.id,
        speciesId: owned.speciesId,
        nickname: owned.nickname,
        isShiny: owned.isShiny,
        level: owned.level,
        exp: Number(owned.exp ?? 0),
        expRequired: reqExp,
        stars: owned.stars,
        starShards: owned.starShards,
        nextStarShards,
        status: owned.status,
        maxTraitSlots: maxSlots,
        traits: (owned.traits ?? []).map((t) => ({ ...t, ...formatTraitText(t) })),
        needsBreakthrough,
        breakthroughDewCost: needsBreakthrough ? (BREAKTHROUGH_DEW_COSTS[owned.level] ?? 0) : 0,
        companionVariantBonusPct: Math.round((mods.variantRateMult - 1) * 100),
        companionWeightBonusPct: Math.round((mods.weightMult - 1) * 1000) / 10,
        companionTrophyRateBonusPct: Math.round((mods.trophyRateMult - 1) * 100),
      },
    };
  });

  const activeCompanionRow = sState.activeSpiritId ? spiritById.get(sState.activeSpiritId) ?? null : null;
  const activeCompanionDef = activeCompanionRow ? SEA_SPIRIT_SPECIES_MAP.get(activeCompanionRow.speciesId) ?? null : null;
  const activeCompanionMods = computeCompanionModifiers(activeCompanionRow);

  const formattedDispatches = dispatches.map((d) => {
    const sp = spiritById.get(d.spiritId);
    const def = sp ? SEA_SPIRIT_SPECIES_MAP.get(sp.speciesId) : null;
    const ready = now.getTime() >= new Date(d.endsAt).getTime();
    return {
      id: d.id,
      slotIndex: d.slotIndex,
      spiritId: d.spiritId,
      speciesId: sp?.speciesId ?? '',
      spiritName: sp?.nickname || def?.name || '海灵',
      spiritImagePath: def?.imagePath ?? '',
      spiritIsShiny: Boolean(sp?.isShiny),
      biomeId: d.biomeId,
      biomeName: biomeMap.get(d.biomeId)?.name ?? d.biomeId,
      durationHours: d.durationHours,
      startedAt: d.startedAt.toISOString(),
      endsAt: d.endsAt.toISOString(),
      ready,
    };
  });

  const readyDispatchesCount = formattedDispatches.filter((d) => d.ready).length;
  const totalCasts = Number(playerRow[0]?.totalCasts ?? 0);
  const canClaimStarterEgg = !sState.starterEggClaimed && totalCasts >= STARTER_EGG_REQUIRED_CASTS;
  const dailyClaimsUsed = sState.dailyDispatchDate === today ? Number(sState.dailyDispatchClaims ?? 0) : 0;

  return {
    serverTime: now.toISOString(),
    variant: {
      discoveredCombos,
      totalPossibleCombos: totalFishSpecies * VARIANT_TYPES.length,
      discoveredSpecies: Number(vState.totalDiscoveredSpecies ?? 0),
      totalSpecies: totalFishSpecies,
      grandSlamCount,
      bonuses: computeVariantFishpediaBonuses(discoveredCombos, grandSlamCount),
      dryCasts: Number(vState.dryCasts ?? 0),
      hardPity,
      pityReductionPct: computeVariantPityReductionPct(discoveredCombos),
      phantomGleam: Number(vState.phantomGleam ?? 0),
      elixirCharges: Number(vState.elixirCharges ?? 0),
      elixirVariantType: (vState.elixirVariantType as VariantTypeId | null) ?? null,
      elixirVariantName: vState.elixirVariantType
        ? (VARIANT_TYPE_MAP.get(vState.elixirVariantType as VariantTypeId)?.shortName ?? vState.elixirVariantType)
        : null,
      claimableMilestones,
      claimableGrandSlamMilestones,
      types: VARIANT_TYPES,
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
    },
    spirits: {
      ownedCount: spirits.length,
      totalSpeciesCount: SEA_SPIRIT_SPECIES.length,
      eggDryCasts: Number(sState.eggDryCasts ?? 0),
      eggHardPity: NORMAL_EGG_HARD_PITY,
      shinyEggPity: Number(sState.shinyEggPity ?? 0),
      shinyEggHardPity: RARE_EGG_SHINY_HARD_PITY,
      starterEggClaimed: Boolean(sState.starterEggClaimed),
      canClaimStarterEgg,
      starterEggRequiredCasts: STARTER_EGG_REQUIRED_CASTS,
      playerTotalCasts: totalCasts,
      normalEggs: Number(sState.normalEggs ?? 0),
      rareEggs: Number(sState.rareEggs ?? 0),
      spiritDew: Number(sState.spiritDew ?? 0),
      spiritMarks: Number(sState.spiritMarks ?? 0),
      rareEggMarksCost: RARE_EGG_MARKS_COST,
      traitRerollCost: TRAIT_REROLL_GLEAM_COST,
      traitRerollLockedCost: TRAIT_REROLL_LOCKED_GLEAM_COST,
      eggAssets: SPIRIT_EGG_ASSETS,
      activeCompanion: activeCompanionRow && activeCompanionDef ? {
        id: activeCompanionRow.id,
        speciesId: activeCompanionDef.id,
        name: activeCompanionRow.nickname || activeCompanionDef.name,
        imagePath: activeCompanionDef.imagePath,
        isShiny: activeCompanionRow.isShiny,
        level: activeCompanionRow.level,
        stars: activeCompanionRow.stars,
        affinityVariant: activeCompanionDef.affinityVariant,
        affinityName: VARIANT_TYPE_MAP.get(activeCompanionDef.affinityVariant)?.shortName ?? activeCompanionDef.affinityVariant,
        affinityColor: VARIANT_TYPE_MAP.get(activeCompanionDef.affinityVariant)?.accentColor ?? '#38bdf8',
        variantBonusPct: Math.round((activeCompanionMods.variantRateMult - 1) * 100),
        weightBonusPct: Math.round((activeCompanionMods.weightMult - 1) * 1000) / 10,
        trophyRateBonusPct: Math.round((activeCompanionMods.trophyRateMult - 1) * 100),
      } : null,
      catalog: formattedSpirits,
    },
    dispatches: {
      unlockedSlots: unlockedDispatchSlots,
      maxSlots: 3,
      dailyClaimsUsed,
      dailyClaimsLimit: DAILY_DISPATCH_CLAIM_LIMIT,
      readyCount: readyDispatchesCount,
      durations: DISPATCH_DURATIONS,
      rationGoldPerPoint: RATION_GOLD_PER_POINT,
      playerTotalLuck,
      active: formattedDispatches,
      unlockedBiomes: allBiomes
        .filter((b) => unlockedBiomeSet.has(b.id))
        .map((b) => ({
          id: b.id,
          name: b.name,
          incompleteMasteryCount: incompleteMasteryByBiome.get(b.id) ?? 0,
          variantDiscoveredCount: variantDiscoveredByBiome.get(b.id) ?? 0,
          trophySpeciesCount: trophyCountByBiome.get(b.id) ?? 0,
        })),
    },
    trophyResonance,
    redDotCount: claimableMilestones + readyDispatchesCount + (canClaimStarterEgg ? 1 : 0),
  };
}
