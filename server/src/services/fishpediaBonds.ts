import { asc, eq, gt, and, sql } from 'drizzle-orm';
import { db } from '../db/client.js';
import * as schema from '../db/schema.js';
import { ensureTrophyFishTables } from './trophyFish.js';

export type BondBonusKind = 'xp' | 'gold' | 'weight' | 'treasure' | 'high_rarity';
export type BondDifficulty = 'starter' | 'intermediate' | 'advanced' | 'endgame';

export const BOND_DIFFICULTY_LABELS: Record<BondDifficulty, string> = {
  starter: '初阶 ★',
  intermediate: '中阶 ★★',
  advanced: '高阶 ★★★',
  endgame: '终局 ★★★★',
};

export interface BondSpec {
  id: string;
  name: string;
  difficulty: BondDifficulty;
  themeDesc: string;
  bonusKind: BondBonusKind;
  tier1BonusPct: number;
  tier2BonusPct: number;
  tier2RequiredTrophies: number;
  maxFish: number;
  explicitFishIds?: readonly string[];
  match?: (f: BondFishCatalogItem) => boolean;
}

export interface BondFishCatalogItem {
  id: string;
  name: string;
  biomeId: string;
  biomeName: string;
  rarity: string;
  imagePath: string;
}

export interface ResolvedBondDef {
  id: string;
  name: string;
  difficulty: BondDifficulty;
  difficultyLabel: string;
  themeDesc: string;
  bonusKind: BondBonusKind;
  tier1BonusPct: number;
  tier2BonusPct: number;
  tier2RequiredTrophies: number;
  fishes: BondFishCatalogItem[];
}

export interface PlayerBondBonusSummary {
  xpBonusPct: number;
  goldBonusPct: number;
  weightBonusPct: number;
  treasureBonusPct: number;
  highRarityBonusPct: number;
  unlockedTier1Count: number;
  unlockedTier2Count: number;
  totalBonds: number;
}

const RARITY_RANK: Record<string, number> = {
  common: 0,
  uncommon: 1,
  fine: 2,
  rare: 3,
  epic: 4,
  legendary: 5,
  mythic: 6,
  exotic: 7,
  arcane: 8,
};

/** Lifetime catch count required per fish rarity for Tier 1 (0 fish consumed, tracks total_caught). */
export function requiredCatchesForRarity(rarity: string): number {
  switch (rarity) {
    case 'arcane':
      return 1;
    case 'exotic':
      return 2;
    case 'mythic':
      return 3;
    case 'legendary':
      return 8;
    case 'epic':
    case 'rare':
      return 20;
    default:
      return 50;
  }
}

export const BOND_BONUS_LABELS: Record<BondBonusKind, string> = {
  xp: '钓鱼经验',
  gold: '直接金币',
  weight: '鱼体重',
  treasure: '装备/宝箱/遗物权重',
  high_rarity: '传说~奥秘权重',
};

/** Tier 2 strictly requires 巨物 (trophy) or 传奇巨物 (legendary_trophy). */
const TROPHY_ONLY_TIERS = new Set(['trophy', 'legendary_trophy']);

const BOND_SPECS: readonly BondSpec[] = [
  // ---- 4 XP bonds (T1 sum 8%, T2 sum 16%) ----
  {
    id: 'stream_trout',
    name: '溪谷鳟影',
    difficulty: 'starter',
    themeDesc: '寻访各大水域的高阶鳟鱼，历练顺水行竿之道。',
    bonusKind: 'xp',
    tier1BonusPct: 1.5,
    tier2BonusPct: 3,
    tier2RequiredTrophies: 4,
    maxFish: 8,
    match: (f) => f.name.includes('鳟') && (RARITY_RANK[f.rarity] ?? 0) >= 2,
  },
  {
    id: 'lantern_glow',
    name: '提灯夜游',
    difficulty: 'intermediate',
    themeDesc: '点亮幽水明灯，集齐史诗至奥秘阶夜行灯鱼。',
    bonusKind: 'xp',
    tier1BonusPct: 2,
    tier2BonusPct: 4,
    tier2RequiredTrophies: 4,
    maxFish: 8,
    match: (f) => f.name.includes('灯') && (RARITY_RANK[f.rarity] ?? 0) >= 4,
  },
  {
    id: 'frost_scales',
    name: '极昼霜鳞',
    difficulty: 'intermediate',
    themeDesc: '征服极昼冰湾最稀有的冰雪霸主，于寒渊中凝神静悟。',
    bonusKind: 'xp',
    tier1BonusPct: 2,
    tier2BonusPct: 4,
    tier2RequiredTrophies: 4,
    maxFish: 8,
    match: (f) =>
      f.biomeId === 'b_009' &&
      (f.name.includes('冰') || f.name.includes('霜') || f.name.includes('雪')) &&
      (RARITY_RANK[f.rarity] ?? 0) >= 4,
  },
  {
    id: 'salmon_journey',
    name: '溯流鲑旅',
    difficulty: 'advanced',
    themeDesc: '追随跨海洄游的神话、奇异与奥秘帝鲑。',
    bonusKind: 'xp',
    tier1BonusPct: 2.5,
    tier2BonusPct: 5,
    tier2RequiredTrophies: 4,
    maxFish: 8,
    match: (f) => f.name.includes('鲑') && (RARITY_RANK[f.rarity] ?? 0) >= 6,
  },

  // ---- 4 Gold bonds (T1 sum 8%, T2 sum 16%) ----
  {
    id: 'shrimp_squad',
    name: '浅滩虾兵',
    difficulty: 'starter',
    themeDesc: '集结跨越八方海域的巨螯与浅滩虾族，聚沙成塔。',
    bonusKind: 'gold',
    tier1BonusPct: 1.5,
    tier2BonusPct: 3,
    tier2RequiredTrophies: 4,
    maxFish: 8,
    match: (f) => f.name.includes('虾'),
  },
  {
    id: 'shell_whisper',
    name: '螺贝拾音',
    difficulty: 'starter',
    themeDesc: '遍寻稀有至奥秘阶古螺珍贝，聆听潮汐财富回响。',
    bonusKind: 'gold',
    tier1BonusPct: 1.5,
    tier2BonusPct: 3,
    tier2RequiredTrophies: 4,
    maxFish: 8,
    match: (f) => (f.name.includes('螺') || f.name.includes('贝')) && (RARITY_RANK[f.rarity] ?? 0) >= 3,
  },
  {
    id: 'carp_blessing',
    name: '锦鲤祈福',
    difficulty: 'advanced',
    themeDesc: '集齐传说、神话与奥秘八方灵鲤，纳福聚财。',
    bonusKind: 'gold',
    tier1BonusPct: 2.5,
    tier2BonusPct: 5,
    tier2RequiredTrophies: 4,
    maxFish: 8,
    match: (f) => f.name.includes('鲤') && (RARITY_RANK[f.rarity] ?? 0) >= 5,
  },
  {
    id: 'ember_reef',
    name: '熔潮焰影',
    difficulty: 'advanced',
    themeDesc: '深入赤砂、熔潮与永烬炉海，捕获顶级炽焰奥秘生灵。',
    bonusKind: 'gold',
    tier1BonusPct: 2.5,
    tier2BonusPct: 5,
    tier2RequiredTrophies: 4,
    maxFish: 8,
    match: (f) =>
      (f.biomeId === 'b_008' || f.biomeId === 'b_012' || f.biomeId === 'b_016') &&
      (f.name.includes('焰') || f.name.includes('火') || f.name.includes('熔')) &&
      (RARITY_RANK[f.rarity] ?? 0) >= 4,
  },

  // ---- 3 Weight bonds (T1 sum 6%, T2 sum 12%) ----
  {
    id: 'crab_legion',
    name: '铁螯蟹将',
    difficulty: 'starter',
    themeDesc: '驯服稀有至奥秘阶铁螯霸蟹，磨砺搏击巨物之力。',
    bonusKind: 'weight',
    tier1BonusPct: 1.5,
    tier2BonusPct: 3,
    tier2RequiredTrophies: 4,
    maxFish: 8,
    match: (f) => f.name.includes('蟹') && (RARITY_RANK[f.rarity] ?? 0) >= 3,
  },
  {
    id: 'ancient_turtles',
    name: '玄甲古龟',
    difficulty: 'intermediate',
    themeDesc: '邂逅八大海域的传说与奇异古龟，感悟厚重沉渊。',
    bonusKind: 'weight',
    tier1BonusPct: 2,
    tier2BonusPct: 4,
    tier2RequiredTrophies: 4,
    maxFish: 8,
    match: (f) => f.name.includes('龟') && (RARITY_RANK[f.rarity] ?? 0) >= 5,
  },
  {
    id: 'whale_choir',
    name: '天穹鲸歌',
    difficulty: 'endgame',
    themeDesc: '倾听五大奥秘巨鲸与鲸海霸主的深渊合鸣，号令巨物。',
    bonusKind: 'weight',
    tier1BonusPct: 2.5,
    tier2BonusPct: 5,
    tier2RequiredTrophies: 4,
    maxFish: 8,
    match: (f) => f.name.includes('鲸') && (RARITY_RANK[f.rarity] ?? 0) >= 4,
  },

  // ---- 3 Treasure bonds (T1 sum 6%, T2 sum 12%) ----
  {
    id: 'jelly_dance',
    name: '水母星舞',
    difficulty: 'intermediate',
    themeDesc: '追寻奇异与奥秘水母群落，顺暗流发掘深海沉宝。',
    bonusKind: 'treasure',
    tier1BonusPct: 1.5,
    tier2BonusPct: 3,
    tier2RequiredTrophies: 4,
    maxFish: 8,
    match: (f) => f.name.includes('水母') && (RARITY_RANK[f.rarity] ?? 0) >= 3,
  },
  {
    id: 'deep_octopi',
    name: '千腕智章',
    difficulty: 'advanced',
    themeDesc: '与跨海奇异智章周旋，洞悉沉船秘宝的藏身之地。',
    bonusKind: 'treasure',
    tier1BonusPct: 2,
    tier2BonusPct: 4,
    tier2RequiredTrophies: 4,
    maxFish: 8,
    match: (f) => f.name.includes('章鱼') && (RARITY_RANK[f.rarity] ?? 0) >= 4,
  },
  {
    id: 'eel_labyrinth',
    name: '幽鳗迷阵',
    difficulty: 'endgame',
    themeDesc: '收服万烬与万时神鳗及六大奇异折跃鳗，破译深渊秘藏。',
    bonusKind: 'treasure',
    tier1BonusPct: 2.5,
    tier2BonusPct: 5,
    tier2RequiredTrophies: 4,
    maxFish: 8,
    match: (f) => f.name.includes('鳗') && (RARITY_RANK[f.rarity] ?? 0) >= 7,
  },

  // ---- 2 High-Rarity bonds (T1 sum 4%, T2 sum 8%) ----
  {
    id: 'dragon_lineage',
    name: '潮界龙裔',
    difficulty: 'endgame',
    themeDesc: '集齐八座海域的奥秘真龙血脉，引发稀世珍鱼共鸣。',
    bonusKind: 'high_rarity',
    tier1BonusPct: 2,
    tier2BonusPct: 4,
    tier2RequiredTrophies: 4,
    maxFish: 8,
    match: (f) => f.name.includes('龙') && f.rarity === 'arcane',
  },
  {
    id: 'chrono_stars',
    name: '岁海星镜',
    difficulty: 'endgame',
    themeDesc: '横跨时镜回流、星渊圣海、永烬炉海与回环岁海的奇异奥秘终极殿堂。',
    bonusKind: 'high_rarity',
    tier1BonusPct: 2,
    tier2BonusPct: 4,
    tier2RequiredTrophies: 4,
    maxFish: 8,
    explicitFishIds: [
      'b_014_exotic_01',
      'b_014_arcane_01',
      'b_015_exotic_01',
      'b_015_arcane_01',
      'b_016_exotic_02',
      'b_016_arcane_01',
      'b_017_exotic_02',
      'b_017_arcane_01',
    ],
  },
];

function round1(n: number): number {
  return Math.round(n * 10) / 10;
}

export function resolveBondDefinitionsFromCatalog(catalog: BondFishCatalogItem[]): ResolvedBondDef[] {
  const byId = new Map(catalog.map((f) => [f.id, f]));
  return BOND_SPECS.map((spec) => {
    let picked: BondFishCatalogItem[] = [];
    if (spec.explicitFishIds?.length) {
      picked = spec.explicitFishIds
        .map((id) => byId.get(id))
        .filter((item): item is BondFishCatalogItem => Boolean(item));
    } else if (spec.match) {
      // Pick from HIGHEST rarity down so every bond features true iconic high-rarity targets
      const matches = catalog
        .filter(spec.match)
        .sort((a, b) =>
          (RARITY_RANK[b.rarity] ?? 0) - (RARITY_RANK[a.rarity] ?? 0)
          || a.biomeId.localeCompare(b.biomeId)
          || a.id.localeCompare(b.id),
        );
      const seenBiomes = new Set<string>();
      for (const f of matches) {
        if (!seenBiomes.has(f.biomeId)) {
          picked.push(f);
          seenBiomes.add(f.biomeId);
        }
        if (picked.length >= spec.maxFish) break;
      }
      if (picked.length < spec.maxFish) {
        for (const f of matches) {
          if (!picked.includes(f)) picked.push(f);
          if (picked.length >= spec.maxFish) break;
        }
      }
    }
    return {
      id: spec.id,
      name: spec.name,
      difficulty: spec.difficulty,
      difficultyLabel: BOND_DIFFICULTY_LABELS[spec.difficulty],
      themeDesc: spec.themeDesc,
      bonusKind: spec.bonusKind,
      tier1BonusPct: spec.tier1BonusPct,
      tier2BonusPct: spec.tier2BonusPct,
      tier2RequiredTrophies: Math.min(spec.tier2RequiredTrophies, Math.max(1, picked.length)),
      fishes: picked,
    };
  });
}

export function evaluateBondsForPlayer(
  defs: ResolvedBondDef[],
  caughtCountByFishId: Map<string, number>,
  bestByFishId: Map<string, { tier: string; weightGrams: number }>,
) {
  let xpBonusPct = 0;
  let goldBonusPct = 0;
  let weightBonusPct = 0;
  let treasureBonusPct = 0;
  let highRarityBonusPct = 0;
  let unlockedTier1Count = 0;
  let unlockedTier2Count = 0;

  const bonds = defs.map((def) => {
    let completedCount = 0;
    let trophyCount = 0;
    const fishes = def.fishes.map((f) => {
      const totalCaught = caughtCountByFishId.get(f.id) ?? 0;
      const requiredCatches = requiredCatchesForRarity(f.rarity);
      const completed = totalCaught >= requiredCatches;
      const best = bestByFishId.get(f.id) ?? null;
      const isTrophyOrBetter = Boolean(best && TROPHY_ONLY_TIERS.has(best.tier));
      if (completed) completedCount += 1;
      if (isTrophyOrBetter) trophyCount += 1;
      return {
        ...f,
        totalCaught,
        requiredCatches,
        discovered: completed,
        completed,
        bestTier: best?.tier ?? null,
        bestWeightKg: best ? Number((best.weightGrams / 1000).toFixed(2)) : null,
        isTrophyOrBetter,
      };
    });

    const totalFishCount = def.fishes.length;
    const tier1Unlocked = totalFishCount > 0 && completedCount >= totalFishCount;
    const tier2Unlocked = tier1Unlocked && trophyCount >= def.tier2RequiredTrophies;
    const activeBonusPct = tier2Unlocked ? def.tier2BonusPct : tier1Unlocked ? def.tier1BonusPct : 0;

    if (tier1Unlocked) unlockedTier1Count += 1;
    if (tier2Unlocked) unlockedTier2Count += 1;

    if (activeBonusPct > 0) {
      if (def.bonusKind === 'xp') xpBonusPct += activeBonusPct;
      else if (def.bonusKind === 'gold') goldBonusPct += activeBonusPct;
      else if (def.bonusKind === 'weight') weightBonusPct += activeBonusPct;
      else if (def.bonusKind === 'treasure') treasureBonusPct += activeBonusPct;
      else if (def.bonusKind === 'high_rarity') highRarityBonusPct += activeBonusPct;
    }

    return {
      id: def.id,
      name: def.name,
      difficulty: def.difficulty,
      difficultyLabel: def.difficultyLabel,
      themeDesc: def.themeDesc,
      bonusKind: def.bonusKind,
      bonusLabel: BOND_BONUS_LABELS[def.bonusKind],
      tier1BonusPct: def.tier1BonusPct,
      tier2BonusPct: def.tier2BonusPct,
      activeBonusPct,
      tier1Unlocked,
      tier2Unlocked,
      discoveredCount: completedCount,
      completedCount,
      totalFishCount,
      trophyCount,
      tier2RequiredTrophies: def.tier2RequiredTrophies,
      fishes,
    };
  });

  const summary: PlayerBondBonusSummary = {
    xpBonusPct: round1(xpBonusPct),
    goldBonusPct: round1(goldBonusPct),
    weightBonusPct: round1(weightBonusPct),
    treasureBonusPct: round1(treasureBonusPct),
    highRarityBonusPct: round1(highRarityBonusPct),
    unlockedTier1Count,
    unlockedTier2Count,
    totalBonds: defs.length,
  };

  return { summary, bonds };
}

let cachedDefs: { loadedAt: number; defs: ResolvedBondDef[] } | null = null;
const DEFS_TTL_MS = 10 * 60_000;

async function loadBondDefinitions(conn: any = db): Promise<ResolvedBondDef[]> {
  const now = Date.now();
  if (cachedDefs && now - cachedDefs.loadedAt < DEFS_TTL_MS) {
    return cachedDefs.defs;
  }
  const [fishRows, biomeRows] = await Promise.all([
    conn.select({
      id: schema.fish.id,
      name: schema.fish.name,
      biomeId: schema.fish.biomeId,
      rarity: schema.fish.rarity,
      imagePath: schema.fish.imagePath,
    }).from(schema.fish),
    conn.select({ id: schema.biomes.id, name: schema.biomes.name }).from(schema.biomes).orderBy(asc(schema.biomes.orderIndex)),
  ]);
  const biomeMap = new Map<string, string>(biomeRows.map((b: any) => [String(b.id), String(b.name)]));
  const catalog: BondFishCatalogItem[] = fishRows.map((f: any) => ({
    id: String(f.id),
    name: String(f.name),
    biomeId: String(f.biomeId),
    biomeName: biomeMap.get(String(f.biomeId)) ?? String(f.biomeId),
    rarity: String(f.rarity),
    imagePath: String(f.imagePath || ''),
  }));
  const defs = resolveBondDefinitionsFromCatalog(catalog);
  cachedDefs = { loadedAt: now, defs };
  return defs;
}

const playerBonusCache = new Map<string, { expiresAt: number; summary: PlayerBondBonusSummary }>();
const PLAYER_BONUS_TTL_MS = 30_000;

export function invalidatePlayerBondCache(playerId: string) {
  playerBonusCache.delete(playerId);
}

async function loadPlayerFishDiscoveryAndBests(playerId: string, conn: any = db) {
  await ensureTrophyFishTables();
  const [invRows, bestRes] = await Promise.all([
    conn
      .select({
        fishId: schema.playerInventoryFish.fishId,
        totalCaught: schema.playerInventoryFish.totalCaught,
      })
      .from(schema.playerInventoryFish)
      .where(and(eq(schema.playerInventoryFish.playerId, playerId), gt(schema.playerInventoryFish.totalCaught, 0))),
    conn.execute(sql`
      SELECT fish_id, tier, weight_grams
      FROM trophy_fish_player_bests
      WHERE player_id = ${playerId}::uuid
    `),
  ]);

  const caughtCountByFishId = new Map<string, number>();
  for (const r of invRows as any[]) {
    caughtCountByFishId.set(String(r.fishId), Number(r.totalCaught ?? 0));
  }
  const bestByFishId = new Map<string, { tier: string; weightGrams: number }>();
  const bestRows: any[] = (bestRes as any)?.rows ?? [];
  for (const r of bestRows) {
    bestByFishId.set(String(r.fish_id), {
      tier: String(r.tier || 'normal'),
      weightGrams: Number(r.weight_grams ?? 0),
    });
  }
  return { caughtCountByFishId, bestByFishId };
}

export async function getPlayerFishpediaBondBonuses(
  playerId: string,
  conn: any = db,
): Promise<PlayerBondBonusSummary> {
  const now = Date.now();
  if (conn === db) {
    const cached = playerBonusCache.get(playerId);
    if (cached && cached.expiresAt > now) return cached.summary;
  }
  const [defs, state] = await Promise.all([
    loadBondDefinitions(conn),
    loadPlayerFishDiscoveryAndBests(playerId, conn),
  ]);
  const { summary } = evaluateBondsForPlayer(defs, state.caughtCountByFishId, state.bestByFishId);
  if (conn === db) {
    if (playerBonusCache.size > 2000) {
      const oldest = playerBonusCache.keys().next().value;
      if (oldest) playerBonusCache.delete(oldest);
    }
    playerBonusCache.set(playerId, { expiresAt: now + PLAYER_BONUS_TTL_MS, summary });
  }
  return summary;
}

export async function getPlayerFishpediaBondsOverview(playerId: string) {
  const [defs, state] = await Promise.all([
    loadBondDefinitions(),
    loadPlayerFishDiscoveryAndBests(playerId),
  ]);
  const { summary, bonds } = evaluateBondsForPlayer(defs, state.caughtCountByFishId, state.bestByFishId);
  playerBonusCache.set(playerId, { expiresAt: Date.now() + PLAYER_BONUS_TTL_MS, summary });
  return {
    summary,
    bonds,
    serverTime: new Date().toISOString(),
  };
}
