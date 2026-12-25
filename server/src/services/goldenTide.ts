import { randomUUID } from 'node:crypto';
import { and, eq, sql } from 'drizzle-orm';
import { db } from '../db/client.js';
import * as schema from '../db/schema.js';
import { AppError } from '../util/errors.js';
import { withPlayerLock } from './playerLock.js';
import {
  ARCANE_GUIDANCE_ITEM_ID,
  ARCANE_GUIDANCE_NOTIFICATION_KIND,
} from './arcaneGuidance.js';
import { addPlayerLighthouseFreeDrawsTx } from '../routes/lighthouse.js';
import {
  grantGoldenTidePointsTx,
  loadGoldenTideShopConfig,
  pointsForGoldenTideRank,
} from './goldenTideShop.js';

export const GOLDEN_TIDE_CONFIG_KEY = 'golden-tide:config';
export const GOLDEN_TIDE_STATE_KEY = 'golden-tide:state';
export const GOLDEN_TIDE_ELIGIBILITY_GOLD = 1_000_000;
export const GOLDEN_TIDE_SECONDARY_SPOT_GOLD = 3_000_000;
export const GOLDEN_TIDE_PRIME_SPOT_RANK = 5;
export const GOLDEN_TIDE_MAX_TOTAL_GOLD = 1_000_000_000;
export const GOLDEN_TIDE_SCHEDULE_HOURS = [12, 19] as const;

export type GoldenTideSpotTier = 'prime' | 'secondary' | 'normal' | 'none';

export function resolveGoldenTideSpotTier(rank: number, gold: number): GoldenTideSpotTier {
  if (gold < GOLDEN_TIDE_ELIGIBILITY_GOLD) return 'none';
  if (rank >= 1 && rank <= GOLDEN_TIDE_PRIME_SPOT_RANK) return 'prime';
  if (gold >= GOLDEN_TIDE_SECONDARY_SPOT_GOLD) return 'secondary';
  return 'normal';
}

export function spotTierLabel(tier: GoldenTideSpotTier): string {
  if (tier === 'prime') return '优势钓位';
  if (tier === 'secondary') return '次级钓位';
  if (tier === 'normal') return '普通钓位';
  return '未入场';
}

export const GOLDEN_TIDE_SECONDARY_UNLOCK_MS = 5 * 60_000;
export const GOLDEN_TIDE_NORMAL_UNLOCK_MS = 10 * 60_000;
export const GOLDEN_TIDE_PRIME_ARCANE_WEIGHT_MULT = 5;
export const GOLDEN_TIDE_SECONDARY_ARCANE_WEIGHT_MULT = 2;
export const GOLDEN_TIDE_PLAYER_CLAIM_COOLDOWN_MS = 10_000;

/**
 * Priority weight multiplier for arcaneFish & arcaneGuidance during staggered windows:
 * - 0~5 min (prime exclusive): 5x weight (strong Top 5 edge without clearing the entire pool)
 * - 5~10 min (prime + secondary exclusive): 2x weight
 * - >= 10 min (open to all): 1x natural remaining-count weight
 */
export function resolveArcanePriorityWeightMultiplier(
  spotTier: GoldenTideSpotTier,
  elapsedMs: number,
): number {
  if (elapsedMs < GOLDEN_TIDE_SECONDARY_UNLOCK_MS) {
    return spotTier === 'prime' ? GOLDEN_TIDE_PRIME_ARCANE_WEIGHT_MULT : 1;
  }
  if (elapsedMs < GOLDEN_TIDE_NORMAL_UNLOCK_MS) {
    return spotTier === 'prime' || spotTier === 'secondary' ? GOLDEN_TIDE_SECONDARY_ARCANE_WEIGHT_MULT : 1;
  }
  return 1;
}

/**
 * Filters the remaining limited pool according to spot tier & elapsed time since eruption:
 * - 0~5 min (< 300s): arcaneFish & arcaneGuidance open ONLY to 'prime' (Top 5)
 * - 5~10 min (300s..600s): arcaneFish & arcaneGuidance open to 'prime' + 'secondary' (>= 3M)
 * - >= 10 min (>= 600s): arcaneFish & arcaneGuidance open to all eligible spots ('prime' + 'secondary' + 'normal')
 * Other pool rewards (exoticFish, arcaneChest, giftBox, mythicFish, furnaceCarbon, relicPack) are open from 0s.
 */
export function filterPoolForSpotAtTime(
  remaining: GoldenTidePoolCounts,
  spotTier: GoldenTideSpotTier,
  elapsedMs: number,
): GoldenTidePoolCounts {
  if (spotTier === 'none') {
    return { arcaneFish: 0, exoticFish: 0, arcaneGuidance: 0, arcaneChest: 0, giftBox: 0, mythicFish: 0, furnaceCarbon: 0, relicPack: 0 };
  }
  const canClaimTop =
    spotTier === 'prime'
    || (spotTier === 'secondary' && elapsedMs >= GOLDEN_TIDE_SECONDARY_UNLOCK_MS)
    || (spotTier === 'normal' && elapsedMs >= GOLDEN_TIDE_NORMAL_UNLOCK_MS);
  if (canClaimTop) {
    return { ...remaining };
  }
  return {
    ...remaining,
    arcaneFish: 0,
    arcaneGuidance: 0,
  };
}

const CHINA_TZ_OFFSET_MS = 8 * 3600 * 1000;

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

function chinaParts(d: Date) {
  const shifted = new Date(d.getTime() + CHINA_TZ_OFFSET_MS);
  return {
    year: shifted.getUTCFullYear(),
    month: shifted.getUTCMonth() + 1,
    day: shifted.getUTCDate(),
    hour: shifted.getUTCHours(),
    minute: shifted.getUTCMinutes(),
    second: shifted.getUTCSeconds(),
  };
}

function makeChinaDate(year: number, month: number, day: number, hour: number, minute = 0): Date {
  return new Date(Date.UTC(year, month - 1, day, hour, minute, 0, 0) - CHINA_TZ_OFFSET_MS);
}

/**
 * Returns the most recent scheduled slot (12:00 or 19:00 Beijing time) that is <= `now`,
 * plus the next upcoming scheduled slot strictly > `now`.
 */
export function getGoldenTideScheduleInfo(now: Date = new Date()): {
  scheduleTimes: string[];
  currentSlotKey: string;
  currentSlotAt: Date;
  nextSlotKey: string;
  nextEruptAt: Date;
  nextSlotLabel: string;
} {
  const c = chinaParts(now);
  const todayStr = `${c.year}-${pad2(c.month)}-${pad2(c.day)}`;
  const slot12 = makeChinaDate(c.year, c.month, c.day, 12, 0);
  const slot19 = makeChinaDate(c.year, c.month, c.day, 19, 0);

  const prevDayDate = new Date(Date.UTC(c.year, c.month - 1, c.day - 1, 19, 0, 0, 0) - CHINA_TZ_OFFSET_MS);
  const prevC = chinaParts(prevDayDate);
  const prevDayStr = `${prevC.year}-${pad2(prevC.month)}-${pad2(prevC.day)}`;

  const nextDaySlot12 = new Date(Date.UTC(c.year, c.month - 1, c.day + 1, 12, 0, 0, 0) - CHINA_TZ_OFFSET_MS);
  const nextC = chinaParts(nextDaySlot12);
  const nextDayStr = `${nextC.year}-${pad2(nextC.month)}-${pad2(nextC.day)}`;

  const nowMs = now.getTime();
  let currentSlotKey: string;
  let currentSlotAt: Date;
  let nextSlotKey: string;
  let nextEruptAt: Date;
  let nextSlotLabel: string;

  if (nowMs < slot12.getTime()) {
    currentSlotKey = `${prevDayStr}#19:00`;
    currentSlotAt = prevDayDate;
    nextSlotKey = `${todayStr}#12:00`;
    nextEruptAt = slot12;
    nextSlotLabel = '今日 12:00';
  } else if (nowMs < slot19.getTime()) {
    currentSlotKey = `${todayStr}#12:00`;
    currentSlotAt = slot12;
    nextSlotKey = `${todayStr}#19:00`;
    nextEruptAt = slot19;
    nextSlotLabel = '今日 19:00';
  } else {
    currentSlotKey = `${todayStr}#19:00`;
    currentSlotAt = slot19;
    nextSlotKey = `${nextDayStr}#12:00`;
    nextEruptAt = nextDaySlot12;
    nextSlotLabel = '次日 12:00';
  }

  return {
    scheduleTimes: ['12:00', '19:00'],
    currentSlotKey,
    currentSlotAt,
    nextSlotKey,
    nextEruptAt,
    nextSlotLabel,
  };
}

export interface GoldenTidePoolTier {
  level: number;
  name: string;
  minGold: number;
  durationMinutes: number;
  pool: GoldenTidePoolCounts;
}

export interface GoldenTidePersonalTier {
  level: number;
  name: string;
  minGold: number;
  relics: number;
  fragments: number;
  furnaceCarbon: number;
  arcaneChest: number;
  lighthouseFreeDraws: number;
  arcaneGuidance: number;
}

export interface GoldenTideRankReward {
  lighthouseFreeDraws: number;
  furnaceCarbon: number;
  arcaneGuidance: number;
  arcaneChest: number;
  giftBox: number;
}

export const GOLDEN_TIDE_PERSONAL_TIERS: GoldenTidePersonalTier[] = [
  { level: 1, name: '入门保底', minGold: 3_000_000, relics: 300, fragments: 50, furnaceCarbon: 0, arcaneChest: 0, lighthouseFreeDraws: 0, arcaneGuidance: 0 },
  { level: 2, name: '进阶保底', minGold: 10_000_000, relics: 900, fragments: 150, furnaceCarbon: 10, arcaneChest: 0, lighthouseFreeDraws: 0, arcaneGuidance: 0 },
  { level: 3, name: '豪掷保底', minGold: 30_000_000, relics: 2200, fragments: 360, furnaceCarbon: 25, arcaneChest: 1, lighthouseFreeDraws: 1, arcaneGuidance: 0 },
  { level: 4, name: '巨鲸保底', minGold: 80_000_000, relics: 4800, fragments: 800, furnaceCarbon: 50, arcaneChest: 2, lighthouseFreeDraws: 3, arcaneGuidance: 0 },
  { level: 5, name: '潮主保底', minGold: 200_000_000, relics: 9000, fragments: 1500, furnaceCarbon: 90, arcaneChest: 4, lighthouseFreeDraws: 6, arcaneGuidance: 1 },
];

export function getGoldenTidePoolTiers(config: GoldenTideConfig = DEFAULT_GOLDEN_TIDE_CONFIG): GoldenTidePoolTier[] {
  const t1Min = Math.min(GOLDEN_TIDE_MAX_TOTAL_GOLD, Math.max(1_000_000, config.targetGold));
  const t1Dur = Math.max(3, config.durationMinutes);
  return [
    {
      level: 1,
      name: '金潮初涌',
      minGold: t1Min,
      durationMinutes: t1Dur,
      pool: { ...config.pool },
    },
    {
      level: 2,
      name: '千金巨浪',
      minGold: Math.max(t1Min + 20_000_000, 150_000_000),
      durationMinutes: Math.max(t1Dur, 35),
      pool: { arcaneFish: 4, exoticFish: 15, arcaneGuidance: 2, arcaneChest: 5, giftBox: 8, mythicFish: 30, furnaceCarbon: 20, relicPack: 30 },
    },
    {
      level: 3,
      name: '万金狂潮',
      minGold: 350_000_000,
      durationMinutes: Math.max(t1Dur, 45),
      pool: { arcaneFish: 6, exoticFish: 24, arcaneGuidance: 3, arcaneChest: 9, giftBox: 14, mythicFish: 48, furnaceCarbon: 32, relicPack: 48 },
    },
    {
      level: 4,
      name: '鎏金渊涌',
      minGold: 650_000_000,
      durationMinutes: Math.max(t1Dur, 50),
      pool: { arcaneFish: 9, exoticFish: 34, arcaneGuidance: 5, arcaneChest: 14, giftBox: 20, mythicFish: 70, furnaceCarbon: 48, relicPack: 70 },
    },
    {
      level: 5,
      name: '十亿圣潮',
      minGold: GOLDEN_TIDE_MAX_TOTAL_GOLD,
      durationMinutes: Math.max(t1Dur, 60),
      pool: { arcaneFish: 12, exoticFish: 45, arcaneGuidance: 8, arcaneChest: 20, giftBox: 28, mythicFish: 95, furnaceCarbon: 65, relicPack: 95 },
    },
  ];
}

export function resolveGoldenTidePoolTier(totalGold: number, config: GoldenTideConfig = DEFAULT_GOLDEN_TIDE_CONFIG): GoldenTidePoolTier {
  const tiers = getGoldenTidePoolTiers(config);
  let matched = tiers[0]!;
  for (const tier of tiers) {
    if (totalGold >= tier.minGold) matched = tier;
  }
  return matched;
}

export function getRankTierReward(rank: number, tierLevel: number): GoldenTideRankReward {
  const lvl = Math.max(1, Math.min(5, Math.floor(tierLevel || 1)));
  if (rank === 1) {
    const table: GoldenTideRankReward[] = [
      { lighthouseFreeDraws: 3, furnaceCarbon: 20, arcaneGuidance: 0, arcaneChest: 0, giftBox: 0 },
      { lighthouseFreeDraws: 5, furnaceCarbon: 35, arcaneGuidance: 1, arcaneChest: 0, giftBox: 0 },
      { lighthouseFreeDraws: 8, furnaceCarbon: 50, arcaneGuidance: 1, arcaneChest: 2, giftBox: 0 },
      { lighthouseFreeDraws: 12, furnaceCarbon: 75, arcaneGuidance: 2, arcaneChest: 3, giftBox: 0 },
      { lighthouseFreeDraws: 18, furnaceCarbon: 100, arcaneGuidance: 3, arcaneChest: 5, giftBox: 0 },
    ];
    return table[lvl - 1]!;
  }
  if (rank === 2 || rank === 3) {
    const table: GoldenTideRankReward[] = [
      { lighthouseFreeDraws: 0, furnaceCarbon: 15, arcaneGuidance: 0, arcaneChest: 1, giftBox: 0 },
      { lighthouseFreeDraws: 2, furnaceCarbon: 20, arcaneGuidance: 0, arcaneChest: 2, giftBox: 0 },
      { lighthouseFreeDraws: 4, furnaceCarbon: 30, arcaneGuidance: 0, arcaneChest: 3, giftBox: 0 },
      { lighthouseFreeDraws: 6, furnaceCarbon: 45, arcaneGuidance: 1, arcaneChest: 5, giftBox: 0 },
      { lighthouseFreeDraws: 10, furnaceCarbon: 65, arcaneGuidance: 1, arcaneChest: 7, giftBox: 0 },
    ];
    return table[lvl - 1]!;
  }
  if (rank === 4 || rank === 5) {
    const table: GoldenTideRankReward[] = [
      { lighthouseFreeDraws: 1, furnaceCarbon: 5, arcaneGuidance: 0, arcaneChest: 0, giftBox: 0 },
      { lighthouseFreeDraws: 1, furnaceCarbon: 12, arcaneGuidance: 0, arcaneChest: 1, giftBox: 0 },
      { lighthouseFreeDraws: 2, furnaceCarbon: 18, arcaneGuidance: 0, arcaneChest: 2, giftBox: 0 },
      { lighthouseFreeDraws: 3, furnaceCarbon: 25, arcaneGuidance: 0, arcaneChest: 3, giftBox: 0 },
      { lighthouseFreeDraws: 5, furnaceCarbon: 40, arcaneGuidance: 0, arcaneChest: 4, giftBox: 0 },
    ];
    return table[lvl - 1]!;
  }
  return { lighthouseFreeDraws: 0, furnaceCarbon: 0, arcaneGuidance: 0, arcaneChest: 0, giftBox: 0 };
}

export function resolvePersonalTier(gold: number): GoldenTidePersonalTier | null {
  let matched: GoldenTidePersonalTier | null = null;
  for (const tier of GOLDEN_TIDE_PERSONAL_TIERS) {
    if (gold >= tier.minGold) matched = tier;
  }
  return matched;
}

export interface GoldenTidePoolCounts {
  arcaneFish: number;
  exoticFish: number;
  arcaneGuidance: number;
  arcaneChest: number;
  giftBox: number;
  /** 普通奖励：当前地图神话鱼 ×1 */
  mythicFish: number;
  /** 普通奖励：炉岩碳 ×5 */
  furnaceCarbon: number;
  /** 普通奖励：遗物补给 ×100 */
  relicPack: number;
}

export interface GoldenTideConfig {
  enabled: boolean;
  targetGold: number;
  durationMinutes: number;
  minContributionGold: number;
  /** Probability per completed cast (0..1) for an eligible contributor fishing in an active tide biome to snag 1 item from the remaining pool */
  triggerChancePerCast: number;
  pool: GoldenTidePoolCounts;
}

export const DEFAULT_GOLDEN_TIDE_CONFIG: GoldenTideConfig = {
  enabled: true,
  targetGold: 50_000_000,
  durationMinutes: 30,
  minContributionGold: 1,
  triggerChancePerCast: 0.08,
  pool: {
    arcaneFish: 2,
    exoticFish: 8,
    arcaneGuidance: 1,
    arcaneChest: 2,
    giftBox: 4,
    mythicFish: 15,
    furnaceCarbon: 10,
    relicPack: 15,
  },
};

export interface GoldenTideContributor {
  playerId: string;
  publicId: number;
  nickname: string;
  gold: number;
  lastAt: string;
}

export interface GoldenTideClaim {
  id: string;
  playerId: string;
  publicId: number;
  nickname: string;
  rewardKind: keyof GoldenTidePoolCounts;
  rewardLabel: string;
  fishId?: string | null;
  claimedAt: string;
}

export interface GoldenTideGuaranteedPayout {
  playerId: string;
  publicId: number;
  nickname: string;
  rank: number;
  gold: number;
  summary: string;
}

export interface GoldenTideContributionRecord {
  id: string;
  playerId: string;
  publicId: number;
  nickname: string;
  amount: number;
  createdAt: string;
}

export interface GoldenTideRound {
  id: string;
  biomeId: string;
  biomeName: string;
  status: 'charging' | 'overcharging' | 'active';
  targetGold: number;
  maxTotalGold?: number;
  progressGold: number;
  tierLevel?: number;
  tierName?: string;
  createdAt: string;
  overchargeEndsAt?: string | null;
  startedAt: string | null;
  endsAt: string | null;
  initialPool: GoldenTidePoolCounts;
  remainingPool: GoldenTidePoolCounts;
  contributors: Record<string, GoldenTideContributor>;
  contributionLogs?: GoldenTideContributionRecord[];
  claims: GoldenTideClaim[];
  guaranteedPayouts: GoldenTideGuaranteedPayout[];
}

export interface GoldenTideHistoryEntry {
  id: string;
  biomeId: string;
  biomeName: string;
  targetGold: number;
  totalGold: number;
  tierLevel?: number;
  tierName?: string;
  startedAt: string;
  endedAt: string;
  endReason: 'depleted' | 'expired' | 'admin_reset';
  topContributor: { publicId: number; nickname: string; gold: number } | null;
  contributorCount: number;
  claimedCount: number;
  totalPoolCount: number;
  claims?: GoldenTideClaim[];
  guaranteedPayouts?: GoldenTideGuaranteedPayout[];
  contributors?: Array<{ publicId: number; nickname: string; gold: number; lastAt: string }>;
  contributionLogs?: GoldenTideContributionRecord[];
}

export interface GoldenTideState {
  roundsByBiome: Record<string, GoldenTideRound>;
  history: GoldenTideHistoryEntry[];
  lastScheduledSlotKey?: string | null;
}

export function sumPool(pool: GoldenTidePoolCounts): number {
  return Math.max(0, Number(pool.arcaneFish || 0))
    + Math.max(0, Number(pool.exoticFish || 0))
    + Math.max(0, Number(pool.arcaneGuidance || 0))
    + Math.max(0, Number(pool.arcaneChest || 0))
    + Math.max(0, Number(pool.giftBox || 0))
    + Math.max(0, Number(pool.mythicFish || 0))
    + Math.max(0, Number(pool.furnaceCarbon || 0))
    + Math.max(0, Number(pool.relicPack || 0));
}

export function normalizeGoldenTideConfig(raw: any): GoldenTideConfig {
  const enabled = raw && typeof raw === 'object' && typeof raw.enabled === 'boolean'
    ? raw.enabled
    : DEFAULT_GOLDEN_TIDE_CONFIG.enabled;
  const clampInt = (v: any, min: number, max: number, def: number) => {
    const n = Number(v);
    return Number.isFinite(n) ? Math.max(min, Math.min(max, Math.round(n))) : def;
  };
  const rawChance = Number(raw?.triggerChancePerCast);
  const triggerChancePerCast = Number.isFinite(rawChance) && rawChance > 0 && rawChance <= 1
    ? rawChance
    : DEFAULT_GOLDEN_TIDE_CONFIG.triggerChancePerCast;
  const p = raw?.pool && typeof raw.pool === 'object' ? raw.pool : {};
  return {
    enabled,
    targetGold: clampInt(raw?.targetGold, 1_000_000, 10_000_000_000, DEFAULT_GOLDEN_TIDE_CONFIG.targetGold),
    durationMinutes: clampInt(raw?.durationMinutes, 3, 180, DEFAULT_GOLDEN_TIDE_CONFIG.durationMinutes),
    minContributionGold: clampInt(raw?.minContributionGold, 1, 100_000_000, DEFAULT_GOLDEN_TIDE_CONFIG.minContributionGold),
    triggerChancePerCast,
    pool: {
      arcaneFish: clampInt(p.arcaneFish, 0, 50, DEFAULT_GOLDEN_TIDE_CONFIG.pool.arcaneFish),
      exoticFish: clampInt(p.exoticFish, 0, 200, DEFAULT_GOLDEN_TIDE_CONFIG.pool.exoticFish),
      arcaneGuidance: clampInt(p.arcaneGuidance, 0, 20, DEFAULT_GOLDEN_TIDE_CONFIG.pool.arcaneGuidance),
      arcaneChest: clampInt(p.arcaneChest, 0, 50, DEFAULT_GOLDEN_TIDE_CONFIG.pool.arcaneChest),
      giftBox: clampInt(p.giftBox, 0, 100, DEFAULT_GOLDEN_TIDE_CONFIG.pool.giftBox),
      mythicFish: clampInt(p.mythicFish, 0, 300, DEFAULT_GOLDEN_TIDE_CONFIG.pool.mythicFish),
      furnaceCarbon: clampInt(p.furnaceCarbon, 0, 300, DEFAULT_GOLDEN_TIDE_CONFIG.pool.furnaceCarbon),
      relicPack: clampInt(p.relicPack, 0, 300, DEFAULT_GOLDEN_TIDE_CONFIG.pool.relicPack),
    },
  };
}

/**
 * Weighted random pick of 1 remaining slot from the limited Golden Tide pool.
 */
export function pickWeightedPoolSlot(
  remaining: GoldenTidePoolCounts,
  rng: () => number = Math.random,
  arcaneWeightMultiplier = 1,
): keyof GoldenTidePoolCounts | null {
  const mult = Number.isFinite(arcaneWeightMultiplier) && arcaneWeightMultiplier > 1 ? arcaneWeightMultiplier : 1;
  const entries: Array<[keyof GoldenTidePoolCounts, number]> = [
    ['arcaneFish', Math.max(0, Math.floor(remaining.arcaneFish || 0)) * mult],
    ['exoticFish', Math.max(0, Math.floor(remaining.exoticFish || 0))],
    ['arcaneGuidance', Math.max(0, Math.floor(remaining.arcaneGuidance || 0)) * mult],
    ['arcaneChest', Math.max(0, Math.floor(remaining.arcaneChest || 0))],
    ['giftBox', Math.max(0, Math.floor(remaining.giftBox || 0))],
    ['mythicFish', Math.max(0, Math.floor(remaining.mythicFish || 0))],
    ['furnaceCarbon', Math.max(0, Math.floor(remaining.furnaceCarbon || 0))],
    ['relicPack', Math.max(0, Math.floor(remaining.relicPack || 0))],
  ];
  const total = entries.reduce((sum, [, c]) => sum + c, 0);
  if (total <= 0) return null;
  let roll = rng() * total;
  for (const [kind, count] of entries) {
    if (count <= 0) continue;
    roll -= count;
    if (roll < 0) return kind;
  }
  return entries.filter(([, c]) => c > 0).at(-1)?.[0] ?? null;
}

function formatRewardSummaryParts(r: {
  lighthouseFreeDraws?: number;
  arcaneGuidance?: number;
  arcaneChest?: number;
  giftBox?: number;
  furnaceCarbon?: number;
  relics?: number;
  fragments?: number;
}): string[] {
  const list: string[] = [];
  if (r.lighthouseFreeDraws) list.push(`灯塔免费抽奖×${r.lighthouseFreeDraws}`);
  if (r.arcaneGuidance) list.push(`奥秘指引×${r.arcaneGuidance}`);
  if (r.arcaneChest) list.push(`奥术宝箱×${r.arcaneChest}`);
  if (r.giftBox) list.push(`遗物碎片礼盒×${r.giftBox}`);
  if (r.furnaceCarbon) list.push(`炉岩碳×${r.furnaceCarbon}`);
  if (r.relics) list.push(`遗物×${r.relics}`);
  if (r.fragments) list.push(`奥秘碎片×${r.fragments}`);
  return list;
}

/**
 * Pure helper computing tiered guaranteed contributor rewards when a Golden Tide erupts:
 * - Rank #1 / #2-#3 / #4-#5 scale with the unlocked pool tier (T1..T5)
 * - Personal contribution milestones (300万基础入门保底不变 + 1500万 / 5000万 / 1.5亿 / 3亿) stack with rank rewards
 */
export function computeGuaranteedContributorRewards(
  contributors: GoldenTideContributor[],
  tierLevel: number = 1,
): Array<{
  playerId: string;
  publicId: number;
  nickname: string;
  rank: number;
  gold: number;
  lighthouseFreeDraws: number;
  arcaneGuidance: number;
  furnaceCarbon: number;
  arcaneChest: number;
  giftBox: number;
  relics: number;
  fragments: number;
  summary: string;
}> {
  const sorted = [...contributors].sort((a, b) => b.gold - a.gold || a.lastAt.localeCompare(b.lastAt));
  return sorted.map((c, idx) => {
    const rank = idx + 1;
    const rankReward = getRankTierReward(rank, tierLevel);
    const personalTier = resolvePersonalTier(c.gold);

    const lighthouseFreeDraws = rankReward.lighthouseFreeDraws + (personalTier?.lighthouseFreeDraws ?? 0);
    const arcaneGuidance = rankReward.arcaneGuidance + (personalTier?.arcaneGuidance ?? 0);
    const furnaceCarbon = rankReward.furnaceCarbon + (personalTier?.furnaceCarbon ?? 0);
    const arcaneChest = rankReward.arcaneChest + (personalTier?.arcaneChest ?? 0);
    const giftBox = rankReward.giftBox;
    const relics = personalTier?.relics ?? 0;
    const fragments = personalTier?.fragments ?? 0;

    const parts: string[] = [];
    const rankParts = formatRewardSummaryParts(rankReward);
    if (rankParts.length > 0) {
      parts.push(`第${rank}名(T${Math.max(1, Math.min(5, tierLevel))})：${rankParts.join('、')}`);
    }
    if (personalTier) {
      const pParts = formatRewardSummaryParts(personalTier);
      const label = personalTier.minGold >= 100_000_000
        ? `满${personalTier.minGold / 100_000_000}亿`
        : `满${Math.round(personalTier.minGold / 10_000)}万`;
      parts.push(`${label}${personalTier.name}：${pParts.join('、')}`);
    }
    return {
      playerId: c.playerId,
      publicId: c.publicId,
      nickname: c.nickname,
      rank,
      gold: c.gold,
      lighthouseFreeDraws,
      arcaneGuidance,
      furnaceCarbon,
      arcaneChest,
      giftBox,
      relics,
      fragments,
      summary: parts.join('；') || (c.gold >= GOLDEN_TIDE_ELIGIBILITY_GOLD ? '已获本场鱼潮限量池抢钓资格' : '累计撒金满100万可获抢钓资格'),
    };
  });
}

// Lightweight 2s cache for active Golden Tide biomes to keep fishing hot-path zero-overhead
let activeCache: {
  loadedAt: number;
  config: GoldenTideConfig;
  activeByBiome: Map<string, { endsAtMs: number; eligibleIds: Set<string>; remainingTotal: number }>;
} | null = null;

type GoldenTideBiome = Pick<typeof schema.biomes.$inferSelect, 'id' | 'name' | 'requiredLevel' | 'requiredReincarnationRound' | 'orderIndex'>;

let overviewCache: {
  loadedAt: number;
  config: GoldenTideConfig;
  state: GoldenTideState;
  biomes: GoldenTideBiome[];
} | null = null;

export function invalidateGoldenTideCache() {
  activeCache = null;
  overviewCache = null;
}

export async function loadGoldenTideConfig(conn: any = db): Promise<GoldenTideConfig> {
  const rows = await conn
    .select({ value: schema.globalSettings.value })
    .from(schema.globalSettings)
    .where(eq(schema.globalSettings.key, GOLDEN_TIDE_CONFIG_KEY))
    .limit(1);
  return normalizeGoldenTideConfig(rows[0]?.value);
}

export async function saveGoldenTideConfig(input: any, conn: any = db): Promise<GoldenTideConfig> {
  const normalized = normalizeGoldenTideConfig(input);
  await conn.insert(schema.globalSettings).values({
    key: GOLDEN_TIDE_CONFIG_KEY,
    value: normalized,
    updatedAt: new Date(),
  }).onConflictDoUpdate({
    target: schema.globalSettings.key,
    set: { value: normalized, updatedAt: new Date() },
  });
  invalidateGoldenTideCache();
  return normalized;
}

function emptyState(): GoldenTideState {
  return { roundsByBiome: {}, history: [], lastScheduledSlotKey: null };
}

export function findActiveGoldenTideRound(state: GoldenTideState): GoldenTideRound | null {
  for (const round of Object.values(state.roundsByBiome)) {
    if (round.status === 'active') return round;
  }
  return null;
}

export function findOverchargingGoldenTideRound(state: GoldenTideState): GoldenTideRound | null {
  for (const round of Object.values(state.roundsByBiome)) {
    if (round.status === 'overcharging') return round;
  }
  return null;
}

export function buildHistoryEntry(
  round: GoldenTideRound,
  now: Date,
  endReason: GoldenTideHistoryEntry['endReason'],
): GoldenTideHistoryEntry {
  const sorted = Object.values(round.contributors).sort((a, b) => b.gold - a.gold || a.lastAt.localeCompare(b.lastAt));
  const top = sorted[0] ?? null;
  const totalPoolCount = sumPool(round.initialPool);
  const remainingCount = sumPool(round.remainingPool);
  return {
    id: round.id,
    biomeId: round.biomeId,
    biomeName: round.biomeName,
    targetGold: round.targetGold,
    totalGold: round.progressGold,
    tierLevel: round.tierLevel ?? 1,
    tierName: round.tierName ?? '金潮初涌',
    startedAt: round.startedAt ?? round.createdAt,
    endedAt: now.toISOString(),
    endReason,
    topContributor: top ? { publicId: top.publicId, nickname: top.nickname, gold: top.gold } : null,
    contributorCount: sorted.length,
    claimedCount: Math.max(0, totalPoolCount - remainingCount),
    totalPoolCount,
    claims: [...(round.claims ?? [])],
    guaranteedPayouts: [...(round.guaranteedPayouts ?? [])],
    contributors: sorted.map((c) => ({
      publicId: c.publicId,
      nickname: c.nickname,
      gold: c.gold,
      lastAt: c.lastAt,
    })),
    contributionLogs: [...(round.contributionLogs ?? [])].slice(0, 50),
  };
}

function archiveRound(state: GoldenTideState, round: GoldenTideRound, now: Date, endReason: GoldenTideHistoryEntry['endReason']) {
  state.history.unshift(buildHistoryEntry(round, now, endReason));
  if (state.history.length > 15) state.history = state.history.slice(0, 15);
  delete state.roundsByBiome[round.biomeId];
}

function pruneExpiredRounds(state: GoldenTideState, now: Date): boolean {
  let changed = false;
  for (const round of Object.values(state.roundsByBiome)) {
    if (round.status === 'active') {
      const endsMs = round.endsAt ? Date.parse(round.endsAt) : 0;
      const rem = sumPool(round.remainingPool);
      if (rem <= 0) {
        archiveRound(state, round, now, 'depleted');
        changed = true;
      } else if (Number.isFinite(endsMs) && endsMs <= now.getTime()) {
        archiveRound(state, round, now, 'expired');
        changed = true;
      }
    }
  }
  return changed;
}

async function loadStateRaw(conn: any = db): Promise<GoldenTideState> {
  const rows = await conn
    .select({ value: schema.globalSettings.value })
    .from(schema.globalSettings)
    .where(eq(schema.globalSettings.key, GOLDEN_TIDE_STATE_KEY))
    .limit(1);
  const raw = rows[0]?.value as Partial<GoldenTideState> | undefined;
  if (!raw || typeof raw !== 'object') return emptyState();
  return {
    roundsByBiome: raw.roundsByBiome && typeof raw.roundsByBiome === 'object' ? { ...raw.roundsByBiome } : {},
    history: Array.isArray(raw.history) ? [...raw.history] : [],
    lastScheduledSlotKey: typeof raw.lastScheduledSlotKey === 'string' ? raw.lastScheduledSlotKey : null,
  };
}

async function saveStateRaw(state: GoldenTideState, conn: any = db): Promise<void> {
  await conn.insert(schema.globalSettings).values({
    key: GOLDEN_TIDE_STATE_KEY,
    value: state,
    updatedAt: new Date(),
  }).onConflictDoUpdate({
    target: schema.globalSettings.key,
    set: { value: state, updatedAt: new Date() },
  });
  invalidateGoldenTideCache();
}

async function eruptRoundTx(tx: any, round: GoldenTideRound, config: GoldenTideConfig, now: Date) {
  const tier = resolveGoldenTidePoolTier(round.progressGold, config);
  round.status = 'active';
  round.tierLevel = tier.level;
  round.tierName = tier.name;
  round.overchargeEndsAt = null;
  round.startedAt = now.toISOString();
  round.endsAt = new Date(now.getTime() + tier.durationMinutes * 60_000).toISOString();
  round.initialPool = { ...tier.pool };
  round.remainingPool = { ...tier.pool };

  const payouts = computeGuaranteedContributorRewards(Object.values(round.contributors), tier.level);
  const shopConfig = await loadGoldenTideShopConfig(tx);
  const sortedContribs = Object.values(round.contributors)
    .sort((a, b) => b.gold - a.gold || a.lastAt.localeCompare(b.lastAt));
  const pointsByPlayerId = new Map<string, number>();
  for (let idx = 0; idx < sortedContribs.length; idx += 1) {
    const c = sortedContribs[idx]!;
    if (c.gold < GOLDEN_TIDE_ELIGIBILITY_GOLD) continue;
    const rank = idx + 1;
    const pts = pointsForGoldenTideRank(rank, shopConfig.rankPoints);
    if (pts > 0) {
      await grantGoldenTidePointsTx(tx, c.playerId, pts, `${round.biomeName} 第 ${rank} 名排名积分`, now);
      pointsByPlayerId.set(c.playerId, pts);
    }
  }
  const payoutMap = new Map(payouts.map((p) => [p.playerId, p]));
  round.guaranteedPayouts = sortedContribs
    .map((c, idx) => {
      const rank = idx + 1;
      const p = payoutMap.get(c.playerId);
      const pts = pointsByPlayerId.get(c.playerId) ?? 0;
      if (!p && pts <= 0) return null;
      const parts: string[] = [];
      if (p?.summary) parts.push(p.summary);
      if (pts > 0) parts.push(`千金积分 ×${pts}`);
      return {
        playerId: c.playerId,
        publicId: c.publicId,
        nickname: c.nickname,
        rank,
        gold: c.gold,
        summary: parts.join(' + '),
      };
    })
    .filter((entry): entry is NonNullable<typeof entry> => entry !== null);
  for (const p of payouts) {
    if (p.relics > 0 || p.fragments > 0) {
      await tx.update(schema.players).set({
        relics: sql`${schema.players.relics} + ${p.relics}`,
        fragments: sql`${schema.players.fragments} + ${p.fragments}`,
      }).where(eq(schema.players.id, p.playerId));
    }
    if (p.lighthouseFreeDraws > 0) {
      await addPlayerLighthouseFreeDrawsTx(tx, p.playerId, p.lighthouseFreeDraws);
    }
    if (p.arcaneGuidance > 0) {
      await addPlayerItemTx(tx, p.playerId, ARCANE_GUIDANCE_ITEM_ID, p.arcaneGuidance);
    }
    if (p.furnaceCarbon > 0) {
      await addPlayerItemTx(tx, p.playerId, 'furnace_carbon', p.furnaceCarbon);
    }
    if (p.giftBox > 0) {
      await addPlayerItemTx(tx, p.playerId, 'relic_fragment_gift_box', p.giftBox);
    }
    if (p.arcaneChest > 0) {
      await tx.insert(schema.playerChests)
        .values({ playerId: p.playerId, chestId: 'arcane_gear_chest', quantity: p.arcaneChest })
        .onConflictDoUpdate({
          target: [schema.playerChests.playerId, schema.playerChests.chestId],
          set: { quantity: sql`${schema.playerChests.quantity} + ${p.arcaneChest}` },
        });
    }
  }
}

/**
 * Pure decision helper for scheduled 12:00 / 19:00 slot evaluation:
 * - If not in trigger window or slot already processed -> 'noop'
 * - If one or more charging rounds meet T1 minimum (config.targetGold) -> 'erupt' ALL eligible biomes simultaneously
 * - If no round meets T1 minimum -> 'postpone' (mark slot skipped, keep all contributed gold intact for next slot)
 */
export function evaluateScheduledGoldenTideSlot(
  state: GoldenTideState,
  config: GoldenTideConfig,
  now: Date,
): { action: 'noop' } | { action: 'postpone'; slotKey: string } | { action: 'erupt'; slotKey: string; winner: GoldenTideRound; winners: GoldenTideRound[] } {
  if (!config.enabled) return { action: 'noop' };

  const sched = getGoldenTideScheduleInfo(now);
  const elapsedSinceSlotMs = now.getTime() - sched.currentSlotAt.getTime();
  if (elapsedSinceSlotMs < 0 || elapsedSinceSlotMs > 5 * 60_000) return { action: 'noop' };
  if (state.lastScheduledSlotKey === sched.currentSlotKey) return { action: 'noop' };

  const t1Min = getGoldenTidePoolTiers(config)[0]!.minGold;
  const eligible = Object.values(state.roundsByBiome)
    .filter((r) => (r.status === 'charging' || r.status === 'overcharging') && r.progressGold >= t1Min)
    .sort((a, b) => b.progressGold - a.progressGold || a.createdAt.localeCompare(b.createdAt));

  if (eligible.length === 0) {
    return { action: 'postpone', slotKey: sched.currentSlotKey };
  }
  return { action: 'erupt', slotKey: sched.currentSlotKey, winner: eligible[0]!, winners: eligible };
}

/**
 * At fixed daily 12:00 and 19:00 (Beijing time):
 * - Erupts ALL charging rounds that meet T1 minimum simultaneously and marks slot processed.
 * - If no round meets T1 minimum, marks this slot as skipped/postponed and preserves all contributed gold for the next slot.
 */
async function eruptScheduledRoundIfDueTx(tx: any, state: GoldenTideState, config: GoldenTideConfig, now: Date): Promise<boolean> {
  const decision = evaluateScheduledGoldenTideSlot(state, config, now);
  if (decision.action === 'noop') return false;
  state.lastScheduledSlotKey = decision.slotKey;
  if (decision.action === 'postpone') {
    return true;
  }
  for (const round of decision.winners) {
    await eruptRoundTx(tx, round, config, now);
  }
  return true;
}

export async function tickGoldenTideRounds(): Promise<boolean> {
  const now = new Date();
  const [configPreview, statePreview] = await Promise.all([loadGoldenTideConfig(), loadStateRaw()]);

  const hasExpiredActive = Object.values(statePreview.roundsByBiome).some((r) => {
    if (r.status !== 'active') return false;
    const endsMs = r.endsAt ? Date.parse(r.endsAt) : 0;
    return sumPool(r.remainingPool) <= 0 || (Number.isFinite(endsMs) && endsMs <= now.getTime());
  });
  const decision = evaluateScheduledGoldenTideSlot(statePreview, configPreview, now);

  if (!hasExpiredActive && decision.action === 'noop') return false;

  return db.transaction(async (tx) => {
    await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtext(${GOLDEN_TIDE_STATE_KEY})::bigint)`);
    const [config, state] = await Promise.all([loadGoldenTideConfig(tx), loadStateRaw(tx)]);
    const pruned = pruneExpiredRounds(state, now);
    const processed = await eruptScheduledRoundIfDueTx(tx, state, config, now);
    if (pruned || processed) {
      await saveStateRaw(state, tx);
      return true;
    }
    return false;
  });
}

export async function getGoldenTideOverview(playerId?: string | null) {
  const now = new Date();
  const nowMs = now.getTime();
  const sched = getGoldenTideScheduleInfo(now);
  let config: GoldenTideConfig;
  let state: GoldenTideState;
  let biomes: GoldenTideBiome[];
  if (overviewCache && nowMs - overviewCache.loadedAt < 3_000) {
    ({ config, state, biomes } = overviewCache);
  } else {
    [config, state, biomes] = await Promise.all([
      loadGoldenTideConfig(),
      loadStateRaw(),
      db.select({
        id: schema.biomes.id, name: schema.biomes.name, requiredLevel: schema.biomes.requiredLevel,
        requiredReincarnationRound: schema.biomes.requiredReincarnationRound, orderIndex: schema.biomes.orderIndex,
      })
        .from(schema.biomes),
    ]);
    overviewCache = { loadedAt: nowMs, config, state, biomes };
  }
  const poolTiers = getGoldenTidePoolTiers(config);
  const sortedBiomes = [...biomes].sort((a, b) => a.orderIndex - b.orderIndex);
  const rounds = Object.values(state.roundsByBiome).map((r) => {
    const unlockedTier = resolveGoldenTidePoolTier(r.progressGold, config);
    const effectiveTierLevel = r.status === 'active' ? (r.tierLevel ?? unlockedTier.level) : unlockedTier.level;
    const effectiveTierName = r.status === 'active' ? (r.tierName ?? unlockedTier.name) : unlockedTier.name;
    const sortedContribs = Object.values(r.contributors).sort((a, b) => b.gold - a.gold || a.lastAt.localeCompare(b.lastAt));
    const previewPayouts = computeGuaranteedContributorRewards(sortedContribs, effectiveTierLevel);
    const previewByPlayer = new Map(previewPayouts.map((p) => [p.playerId, p.summary]));
    const myIndex = playerId ? sortedContribs.findIndex((c) => c.playerId === playerId) : -1;
    const myRank = myIndex >= 0 ? myIndex + 1 : 0;
    const myContrib = playerId ? r.contributors[playerId] : undefined;
    const myGold = myContrib?.gold ?? 0;
    const mySpotTier = resolveGoldenTideSpotTier(myRank, myGold);
    const startedMs = r.startedAt ? Date.parse(r.startedAt) : null;
    const myTopPrizeDelayMs = mySpotTier === 'prime'
      ? 0
      : mySpotTier === 'secondary'
        ? GOLDEN_TIDE_SECONDARY_UNLOCK_MS
        : mySpotTier === 'normal'
          ? GOLDEN_TIDE_NORMAL_UNLOCK_MS
          : null;
    const myTopPrizeUnlockAt = startedMs !== null && myTopPrizeDelayMs !== null
      ? new Date(startedMs + myTopPrizeDelayMs).toISOString()
      : null;
    return {
      ...r,
      maxTotalGold: GOLDEN_TIDE_MAX_TOTAL_GOLD,
      tierLevel: effectiveTierLevel,
      tierName: effectiveTierName,
      isReadyForSchedule: r.status !== 'active' && r.progressGold >= r.targetGold,
      contributionLogs: Array.isArray(r.contributionLogs) ? r.contributionLogs : [],
      claims: Array.isArray(r.claims) ? r.claims : [],
      guaranteedPayouts: Array.isArray(r.guaranteedPayouts) ? r.guaranteedPayouts : [],
      remainingTotal: sumPool(r.remainingPool),
      initialTotal: sumPool(r.initialPool),
      leaderboard: sortedContribs.slice(0, 50).map((c, idx) => {
        const rank = idx + 1;
        const spotTier = resolveGoldenTideSpotTier(rank, c.gold);
        return {
          rank,
          publicId: c.publicId,
          nickname: c.nickname,
          gold: c.gold,
          isMe: playerId ? c.playerId === playerId : false,
          spotTier,
          spotLabel: spotTierLabel(spotTier),
          previewSummary: previewByPlayer.get(c.playerId) ?? '',
        };
      }),
      contributorCount: sortedContribs.length,
      myRank,
      myContributionGold: myGold,
      mySpotTier,
      mySpotLabel: spotTierLabel(mySpotTier),
      myTopPrizeUnlockAt,
      isEligible: mySpotTier !== 'none',
    };
  });
  return {
    config,
    maxTotalGold: GOLDEN_TIDE_MAX_TOTAL_GOLD,
    schedule: {
      times: sched.scheduleTimes,
      nextEruptAt: sched.nextEruptAt.toISOString(),
      nextSlotLabel: sched.nextSlotLabel,
      nextSlotKey: sched.nextSlotKey,
    },
    poolTiers,
    personalTiers: GOLDEN_TIDE_PERSONAL_TIERS,
    rankRewardsByTier: [1, 2, 3, 4, 5].map((lvl) => ({
      tierLevel: lvl,
      rank1: getRankTierReward(1, lvl),
      rank23: getRankTierReward(2, lvl),
      rank45: getRankTierReward(4, lvl),
    })),
    activeTides: rounds.filter((r) => r.status === 'active'),
    overchargingRounds: [],
    chargingRounds: rounds
      .filter((r) => r.status === 'charging' || r.status === 'overcharging')
      .sort((a, b) => b.progressGold - a.progressGold),
    history: state.history.slice(0, 20).map((h) => ({
      ...h,
      claims: Array.isArray(h.claims) ? h.claims : [],
      guaranteedPayouts: Array.isArray(h.guaranteedPayouts) ? h.guaranteedPayouts : [],
      contributors: Array.isArray(h.contributors) ? h.contributors : [],
      contributionLogs: Array.isArray(h.contributionLogs) ? h.contributionLogs : [],
    })),
    biomes: sortedBiomes,
    serverTime: now.toISOString(),
  };
}

async function addPlayerItemTx(tx: any, playerId: string, itemId: string, qty: number) {
  if (qty <= 0) return;
  const key = `player-items:${playerId}`;
  const row = (await tx.select().from(schema.globalSettings).where(eq(schema.globalSettings.key, key)))[0];
  const prev = row?.value && typeof row.value === 'object' ? { ...(row.value as Record<string, number>) } : {};
  prev[itemId] = Number(prev[itemId] ?? 0) + qty;
  await tx.insert(schema.globalSettings).values({ key, value: prev })
    .onConflictDoUpdate({ target: schema.globalSettings.key, set: { value: prev, updatedAt: new Date() } });
}

// Same access rule as switching maps. Keep player-specific data out of overviewCache.
export async function loadGoldenTideUnlockedBiomeIds(playerId: string, conn: Pick<typeof db, 'select'> = db) {
  const rows = await conn.select({ biomeId: schema.playerBiomes.biomeId })
    .from(schema.playerBiomes)
    .where(and(eq(schema.playerBiomes.playerId, playerId), eq(schema.playerBiomes.isUnlocked, true)));
  return [...new Set(['b_001', ...rows.map(row => row.biomeId)])];
}

export async function contributeGoldenTideGold(params: {
  playerId: string;
  biomeId: string;
  amount: number;
}) {
  const { playerId, biomeId } = params;
  const amount = Math.floor(Number(params.amount));
  if (!Number.isSafeInteger(amount) || amount <= 0) {
    throw new AppError('VALIDATION_ERROR', '投入金币数量无效。');
  }

  const [playerRow, accountRows, biomeRow, config] = await Promise.all([
    db.select().from(schema.players).where(eq(schema.players.id, playerId)).limit(1).then((r) => r[0]),
    db.select({ email: schema.accounts.email })
      .from(schema.players)
      .innerJoin(schema.accounts, eq(schema.players.accountId, schema.accounts.id))
      .where(eq(schema.players.id, playerId))
      .limit(1),
    db.select().from(schema.biomes).where(eq(schema.biomes.id, biomeId)).limit(1).then((r) => r[0]),
    loadGoldenTideConfig(),
  ]);
  if (!config.enabled) throw new AppError('GOLDEN_TIDE_DISABLED', '千金引潮活动当前已暂停。');
  if (!playerRow) throw new AppError('PLAYER_NOT_FOUND', '玩家不存在。');
  const email = String(accountRows[0]?.email ?? '');
  if (email.endsWith('@bot.reelax.local') || email.endsWith('@system.reelax.local')) {
    throw new AppError('FORBIDDEN', '人机与系统账号不可参与千金引潮。', 403);
  }
  if (!biomeRow) throw new AppError('BIOME_NOT_FOUND', '地图不存在。');

  return withPlayerLock(playerId, async (tx) => {
    const unlocked = await loadGoldenTideUnlockedBiomeIds(playerId, tx);
    if (!unlocked.includes(biomeId)) {
      throw new AppError('BIOME_LOCKED', `请先解锁【${biomeRow.name}】再撒金，本次未扣除金币。`);
    }
    await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtext(${GOLDEN_TIDE_STATE_KEY})::bigint)`);
    const now = new Date();
    const state = await loadStateRaw(tx);
    pruneExpiredRounds(state, now);
    await eruptScheduledRoundIfDueTx(tx, state, config, now);

    const existingBiomeRound = state.roundsByBiome[biomeId];
    if (existingBiomeRound?.status === 'active') {
      throw new AppError(
        'TIDE_ALREADY_ACTIVE',
        `【${existingBiomeRound.biomeName}】当前正在千金引潮中，请直接前往该地图抢钓（可切换其他地图继续撒金打窝）！`,
      );
    }

    let round = state.roundsByBiome[biomeId];
    const currentProgress = round?.progressGold ?? 0;
    const remainingCap = Math.max(0, GOLDEN_TIDE_MAX_TOTAL_GOLD - currentProgress);
    if (remainingCap <= 0) {
      throw new AppError('ROUND_CAP_REACHED', '本场已达 10 亿金币上限。');
    }
    if (amount > remainingCap) {
      throw new AppError(
        'EXCEEDS_ROUND_CAP',
        `单场累计上限为 10 亿金币，当前最多还可投入 ${remainingCap.toLocaleString('zh-CN')} 金币。`,
      );
    }

    const [debited] = await tx.update(schema.players)
      .set({ gold: sql`${schema.players.gold} - ${amount}` })
      .where(and(eq(schema.players.id, playerId), sql`${schema.players.gold} >= ${amount}`))
      .returning({ gold: schema.players.gold });
    if (!debited) throw new AppError('INSUFFICIENT_GOLD', '金币不足。');

    if (!round) {
      round = {
        id: randomUUID(),
        biomeId: biomeRow.id,
        biomeName: biomeRow.name,
        status: 'charging',
        targetGold: config.targetGold,
        maxTotalGold: GOLDEN_TIDE_MAX_TOTAL_GOLD,
        progressGold: 0,
        tierLevel: 1,
        tierName: '金潮初涌',
        createdAt: now.toISOString(),
        overchargeEndsAt: null,
        startedAt: null,
        endsAt: null,
        initialPool: { ...config.pool },
        remainingPool: { ...config.pool },
        contributors: {},
        contributionLogs: [],
        claims: [],
        guaranteedPayouts: [],
      };
      state.roundsByBiome[biomeId] = round;
    }

    const prevContrib = round.contributors[playerId];
    round.contributors[playerId] = {
      playerId,
      publicId: playerRow.publicId,
      nickname: playerRow.nickname,
      gold: (prevContrib?.gold ?? 0) + amount,
      lastAt: now.toISOString(),
    };
    if (!Array.isArray(round.contributionLogs)) round.contributionLogs = [];
    round.contributionLogs.unshift({
      id: randomUUID(),
      playerId,
      publicId: playerRow.publicId,
      nickname: playerRow.nickname,
      amount,
      createdAt: now.toISOString(),
    });
    if (round.contributionLogs.length > 200) {
      round.contributionLogs = round.contributionLogs.slice(0, 200);
    }
    round.progressGold += amount;

    const unlockedTier = resolveGoldenTidePoolTier(round.progressGold, config);
    round.status = 'charging';
    round.overchargeEndsAt = null;
    round.targetGold = getGoldenTidePoolTiers(config)[0]!.minGold;
    round.tierLevel = unlockedTier.level;
    round.tierName = unlockedTier.name;
    round.initialPool = { ...unlockedTier.pool };
    round.remainingPool = { ...unlockedTier.pool };

    const sched = getGoldenTideScheduleInfo(now);

    await saveStateRaw(state, tx);
    return {
      success: true,
      erupted: false,
      nextSlotLabel: sched.nextSlotLabel,
      goldAfter: Number(debited.gold ?? 0),
      round,
    };
  });
}

async function ensureActiveCache(conn: any = db) {
  const nowMs = Date.now();
  if (activeCache && nowMs - activeCache.loadedAt < 2_000) return activeCache;
  const [config, state] = await Promise.all([
    loadGoldenTideConfig(conn),
    loadStateRaw(conn),
  ]);
  const activeByBiome = new Map<string, { endsAtMs: number; eligibleIds: Set<string>; remainingTotal: number }>();
  for (const r of Object.values(state.roundsByBiome)) {
    if (r.status !== 'active') continue;
    const endsAtMs = r.endsAt ? Date.parse(r.endsAt) : 0;
    const rem = sumPool(r.remainingPool);
    if (rem > 0 && endsAtMs > nowMs) {
      activeByBiome.set(r.biomeId, {
        endsAtMs,
        eligibleIds: new Set(
          Object.values(r.contributors)
            .filter((c) => c.gold >= GOLDEN_TIDE_ELIGIBILITY_GOLD)
            .map((c) => c.playerId),
        ),
        remainingTotal: rem,
      });
    }
  }
  activeCache = { loadedAt: nowMs, config, activeByBiome };
  return activeCache;
}

/**
 * Called after a batch of fishing casts settles in `tx`.
 * Fast-path returns immediately with 0 DB queries when the biome has no active Golden Tide
 * or the player is not an eligible contributor.
 */
export async function tryClaimGoldenTideForCastBatchTx(
  tx: any,
  params: {
    playerId: string;
    biomeId: string;
    castCount: number;
    now?: Date;
  },
): Promise<GoldenTideClaim[]> {
  if (params.castCount <= 0) return [];
  const cache = await ensureActiveCache(tx);
  if (!cache.config.enabled) return [];
  const active = cache.activeByBiome.get(params.biomeId);
  if (!active || !active.eligibleIds.has(params.playerId) || active.remainingTotal <= 0) return [];

  const now = params.now ?? new Date();
  if (now.getTime() >= active.endsAtMs) return [];

  // At most 1 claim per cast batch per player (prevents multiple claims in the same second)
  let hit = false;
  const rolls = Math.min(params.castCount, 50);
  for (let i = 0; i < rolls; i += 1) {
    if (Math.random() < cache.config.triggerChancePerCast) {
      hit = true;
      break;
    }
  }
  if (!hit) return [];

  await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtext(${GOLDEN_TIDE_STATE_KEY})::bigint)`);
  const state = await loadStateRaw(tx);
  const pruned = pruneExpiredRounds(state, now);
  const round = state.roundsByBiome[params.biomeId];
  const contrib = round?.contributors[params.playerId];
  if (!round || round.status !== 'active' || !contrib || contrib.gold < GOLDEN_TIDE_ELIGIBILITY_GOLD) {
    if (pruned) await saveStateRaw(state, tx);
    return [];
  }
  // Enforce per-player cooldown so one player can never claim multiple rewards within 10s
  const lastOwnClaim = round.claims.find((c) => c.playerId === params.playerId);
  if (lastOwnClaim) {
    const lastClaimMs = Date.parse(lastOwnClaim.claimedAt);
    if (Number.isFinite(lastClaimMs) && now.getTime() - lastClaimMs < GOLDEN_TIDE_PLAYER_CLAIM_COOLDOWN_MS) {
      if (pruned) await saveStateRaw(state, tx);
      return [];
    }
  }
  const sortedContribs = Object.values(round.contributors).sort((a, b) => b.gold - a.gold || a.lastAt.localeCompare(b.lastAt));
  const playerRank = sortedContribs.findIndex((c) => c.playerId === params.playerId) + 1;
  const spotTier = resolveGoldenTideSpotTier(playerRank, contrib.gold);
  const startedMs = round.startedAt ? Date.parse(round.startedAt) : now.getTime();
  const elapsedMs = Math.max(0, now.getTime() - (Number.isFinite(startedMs) ? startedMs : now.getTime()));

  const biomeFish = await tx.select().from(schema.fish).where(eq(schema.fish.biomeId, params.biomeId));
  const arcaneFishList = biomeFish.filter((f: any) => f.rarity === 'arcane');
  const exoticFishList = biomeFish.filter((f: any) => f.rarity === 'exotic');
  const mythicFishList = biomeFish.filter((f: any) => f.rarity === 'mythic');

  const arcaneMult = resolveArcanePriorityWeightMultiplier(spotTier, elapsedMs);
  const claims: GoldenTideClaim[] = [];
  for (let h = 0; h < 1; h += 1) {
    const allowedPool = filterPoolForSpotAtTime(round.remainingPool, spotTier, elapsedMs);
    const slot = pickWeightedPoolSlot(allowedPool, Math.random, arcaneMult);
    if (!slot) break;
    round.remainingPool[slot] = Math.max(0, round.remainingPool[slot] - 1);

    let rewardLabel = '';
    let fishId: string | null = null;
    if (slot === 'arcaneFish' && arcaneFishList.length > 0) {
      const f = arcaneFishList[Math.floor(Math.random() * arcaneFishList.length)]!;
      fishId = f.id;
      rewardLabel = `奥秘鱼·${f.name}`;
      await tx.insert(schema.playerInventoryFish).values({
        playerId: params.playerId, fishId: f.id, quantity: 1, totalCaught: 1, lastCaughtAt: now,
      }).onConflictDoUpdate({
        target: [schema.playerInventoryFish.playerId, schema.playerInventoryFish.fishId],
        set: {
          quantity: sql`${schema.playerInventoryFish.quantity} + 1`,
          totalCaught: sql`${schema.playerInventoryFish.totalCaught} + 1`,
          lastCaughtAt: now,
        },
      });
      await tx.update(schema.players).set({
        totalFishCaught: sql`${schema.players.totalFishCaught} + 1`,
      }).where(eq(schema.players.id, params.playerId));
      await tx.insert(schema.globalNotifications).values({
        kind: 'golden_tide_fish',
        playerId: params.playerId,
        fishId: f.id,
        quantity: 1,
        startsAt: now,
        endsAt: new Date(now.getTime() + 60_000),
      });
    } else if (slot === 'exoticFish' && exoticFishList.length > 0) {
      const f = exoticFishList[Math.floor(Math.random() * exoticFishList.length)]!;
      fishId = f.id;
      rewardLabel = `奇异鱼·${f.name}`;
      await tx.insert(schema.playerInventoryFish).values({
        playerId: params.playerId, fishId: f.id, quantity: 1, totalCaught: 1, lastCaughtAt: now,
      }).onConflictDoUpdate({
        target: [schema.playerInventoryFish.playerId, schema.playerInventoryFish.fishId],
        set: {
          quantity: sql`${schema.playerInventoryFish.quantity} + 1`,
          totalCaught: sql`${schema.playerInventoryFish.totalCaught} + 1`,
          lastCaughtAt: now,
        },
      });
      await tx.update(schema.players).set({
        totalFishCaught: sql`${schema.players.totalFishCaught} + 1`,
      }).where(eq(schema.players.id, params.playerId));
      await tx.insert(schema.globalNotifications).values({
        kind: 'golden_tide_fish',
        playerId: params.playerId,
        fishId: f.id,
        quantity: 1,
        startsAt: now,
        endsAt: new Date(now.getTime() + 60_000),
      });
    } else if (slot === 'arcaneGuidance') {
      rewardLabel = '奥秘指引 ×1';
      await addPlayerItemTx(tx, params.playerId, ARCANE_GUIDANCE_ITEM_ID, 1);
      await tx.insert(schema.globalNotifications).values({
        kind: 'golden_tide_item',
        playerId: params.playerId,
        fishId: ARCANE_GUIDANCE_ITEM_ID,
        quantity: 1,
        startsAt: now,
        endsAt: new Date(now.getTime() + 60_000),
      });
    } else if (slot === 'arcaneChest') {
      rewardLabel = '奥术宝箱 ×1';
      await tx.insert(schema.playerChests)
        .values({ playerId: params.playerId, chestId: 'arcane_gear_chest', quantity: 1 })
        .onConflictDoUpdate({
          target: [schema.playerChests.playerId, schema.playerChests.chestId],
          set: { quantity: sql`${schema.playerChests.quantity} + 1` },
        });
      await tx.insert(schema.globalNotifications).values({
        kind: 'golden_tide_item',
        playerId: params.playerId,
        fishId: 'arcane_gear_chest',
        quantity: 1,
        startsAt: now,
        endsAt: new Date(now.getTime() + 60_000),
      });
    } else if (slot === 'giftBox') {
      rewardLabel = '遗物碎片礼盒 ×1';
      await addPlayerItemTx(tx, params.playerId, 'relic_fragment_gift_box', 1);
      await tx.insert(schema.globalNotifications).values({
        kind: 'golden_tide_item',
        playerId: params.playerId,
        fishId: 'relic_fragment_gift_box',
        quantity: 1,
        startsAt: now,
        endsAt: new Date(now.getTime() + 60_000),
      });
    } else if (slot === 'mythicFish' && mythicFishList.length > 0) {
      const f = mythicFishList[Math.floor(Math.random() * mythicFishList.length)]!;
      fishId = f.id;
      rewardLabel = `神话鱼·${f.name}`;
      await tx.insert(schema.playerInventoryFish).values({
        playerId: params.playerId, fishId: f.id, quantity: 1, totalCaught: 1, lastCaughtAt: now,
      }).onConflictDoUpdate({
        target: [schema.playerInventoryFish.playerId, schema.playerInventoryFish.fishId],
        set: {
          quantity: sql`${schema.playerInventoryFish.quantity} + 1`,
          totalCaught: sql`${schema.playerInventoryFish.totalCaught} + 1`,
          lastCaughtAt: now,
        },
      });
      await tx.update(schema.players).set({
        totalFishCaught: sql`${schema.players.totalFishCaught} + 1`,
      }).where(eq(schema.players.id, params.playerId));
    } else if (slot === 'furnaceCarbon') {
      rewardLabel = '炉岩碳 ×5';
      await addPlayerItemTx(tx, params.playerId, 'furnace_carbon', 5);
    } else {
      rewardLabel = '遗物补给 ×100';
      await tx.update(schema.players).set({
        relics: sql`${schema.players.relics} + 100`,
      }).where(eq(schema.players.id, params.playerId));
    }

    const claim: GoldenTideClaim = {
      id: randomUUID(),
      playerId: params.playerId,
      publicId: contrib.publicId,
      nickname: contrib.nickname,
      rewardKind: slot,
      rewardLabel,
      fishId,
      claimedAt: now.toISOString(),
    };
    claims.push(claim);
    round.claims.unshift(claim);
    if (round.claims.length > 100) round.claims = round.claims.slice(0, 100);
  }

  if (sumPool(round.remainingPool) <= 0) {
    archiveRound(state, round, now, 'depleted');
  }
  await saveStateRaw(state, tx);
  return claims;
}

export async function adminResetGoldenTideBiome(biomeId: string) {
  return db.transaction(async (tx) => {
    await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtext(${GOLDEN_TIDE_STATE_KEY})::bigint)`);
    const now = new Date();
    const state = await loadStateRaw(tx);
    const round = state.roundsByBiome[biomeId];
    if (!round) return { removed: false };
    archiveRound(state, round, now, 'admin_reset');
    await saveStateRaw(state, tx);
    return { removed: true };
  });
}
