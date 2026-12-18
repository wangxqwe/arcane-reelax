import { asc, eq, gt, and, sql } from 'drizzle-orm';
import { db } from '../db/client.js';
import * as schema from '../db/schema.js';
import { ensureTrophyFishTables } from './trophyFish.js';

export type BondBonusKind = 'xp' | 'gold' | 'weight' | 'treasure' | 'high_rarity';

export interface BondSpec {
  id: string;
  name: string;
  themeDesc: string;
  bonusKind: BondBonusKind;
  tier1BonusPct: number;
  tier2BonusPct: number;
  tier2RequiredPlump: number;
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
  themeDesc: string;
  bonusKind: BondBonusKind;
  tier1BonusPct: number;
  tier2BonusPct: number;
  tier2RequiredPlump: number;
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

export const BOND_BONUS_LABELS: Record<BondBonusKind, string> = {
  xp: '钓鱼经验',
  gold: '直接金币',
  weight: '鱼体重',
  treasure: '装备/宝箱/遗物权重',
  high_rarity: '传说~奥秘权重',
};

const PLUMP_OR_BETTER_TIERS = new Set(['plump', 'trophy', 'legendary_trophy']);

const BOND_SPECS: readonly BondSpec[] = [
  // ---- 4 XP bonds (max +16%) ----
  {
    id: 'stream_trout',
    name: '溪谷鳟影',
    themeDesc: '寻访六大水域的清流鳟鱼，领悟顺水行竿之道。',
    bonusKind: 'xp',
    tier1BonusPct: 2,
    tier2BonusPct: 4,
    tier2RequiredPlump: 3,
    maxFish: 6,
    match: (f) => f.name.includes('鳟') && (RARITY_RANK[f.rarity] ?? 9) <= 3,
  },
  {
    id: 'lantern_glow',
    name: '提灯夜游',
    themeDesc: '点亮幽水明灯，在微光中体悟潮汐流转。',
    bonusKind: 'xp',
    tier1BonusPct: 2,
    tier2BonusPct: 4,
    tier2RequiredPlump: 3,
    maxFish: 6,
    match: (f) => f.name.includes('灯') && (RARITY_RANK[f.rarity] ?? 9) <= 4,
  },
  {
    id: 'salmon_journey',
    name: '溯流鲑旅',
    themeDesc: '追随逆流而上的鲑群，见证坚韧洄游的历练。',
    bonusKind: 'xp',
    tier1BonusPct: 2,
    tier2BonusPct: 4,
    tier2RequiredPlump: 3,
    maxFish: 6,
    match: (f) => f.name.includes('鲑') && (RARITY_RANK[f.rarity] ?? 9) <= 4,
  },
  {
    id: 'frost_scales',
    name: '极昼霜鳞',
    themeDesc: '在极昼冰湾收集冰雪鳞族，于寒渊中凝神静悟。',
    bonusKind: 'xp',
    tier1BonusPct: 2,
    tier2BonusPct: 4,
    tier2RequiredPlump: 3,
    maxFish: 6,
    match: (f) => f.biomeId === 'b_009' && (f.name.includes('冰') || f.name.includes('霜') || f.name.includes('雪')) && (RARITY_RANK[f.rarity] ?? 9) <= 4,
  },

  // ---- 4 Gold bonds (max +16%) ----
  {
    id: 'shrimp_squad',
    name: '浅滩虾兵',
    themeDesc: '集结前六水域的浅滩虾虎，虽小却聚沙成塔。',
    bonusKind: 'gold',
    tier1BonusPct: 2,
    tier2BonusPct: 4,
    tier2RequiredPlump: 3,
    maxFish: 6,
    match: (f) => f.name.includes('虾') && (RARITY_RANK[f.rarity] ?? 9) <= 2,
  },
  {
    id: 'shell_whisper',
    name: '螺贝拾音',
    themeDesc: '收集海岸与湖原的螺贝，聆听潮汐带来的财富回响。',
    bonusKind: 'gold',
    tier1BonusPct: 2,
    tier2BonusPct: 4,
    tier2RequiredPlump: 3,
    maxFish: 6,
    match: (f) => (f.name.includes('螺') || f.name.includes('贝')) && (RARITY_RANK[f.rarity] ?? 9) <= 4,
  },
  {
    id: 'carp_blessing',
    name: '锦鲤祈福',
    themeDesc: '集齐六方灵鲤，纳福聚财。',
    bonusKind: 'gold',
    tier1BonusPct: 2,
    tier2BonusPct: 4,
    tier2RequiredPlump: 3,
    maxFish: 6,
    match: (f) => f.name.includes('鲤') && (RARITY_RANK[f.rarity] ?? 9) <= 5,
  },
  {
    id: 'ember_reef',
    name: '熔潮焰影',
    themeDesc: '深入赤砂、熔潮与永烬炉海，采撷炙热熔金鱼群。',
    bonusKind: 'gold',
    tier1BonusPct: 2,
    tier2BonusPct: 4,
    tier2RequiredPlump: 3,
    maxFish: 6,
    match: (f) =>
      (f.biomeId === 'b_008' || f.biomeId === 'b_012' || f.biomeId === 'b_016') &&
      (f.name.includes('焰') || f.name.includes('火') || f.name.includes('熔')) &&
      (RARITY_RANK[f.rarity] ?? 9) <= 4,
  },

  // ---- 3 Weight bonds (max +12%) ----
  {
    id: 'crab_legion',
    name: '铁螯蟹将',
    themeDesc: '驯服各地铁螯蟹族，磨砺搏击大鱼的手感。',
    bonusKind: 'weight',
    tier1BonusPct: 2,
    tier2BonusPct: 4,
    tier2RequiredPlump: 3,
    maxFish: 6,
    match: (f) => f.name.includes('蟹') && (RARITY_RANK[f.rarity] ?? 9) <= 4,
  },
  {
    id: 'ancient_turtles',
    name: '玄甲古龟',
    themeDesc: '邂逅六座海域的传说玄龟，感悟沉厚之力。',
    bonusKind: 'weight',
    tier1BonusPct: 2,
    tier2BonusPct: 4,
    tier2RequiredPlump: 3,
    maxFish: 6,
    match: (f) => f.name.includes('龟') && (RARITY_RANK[f.rarity] ?? 9) <= 5,
  },
  {
    id: 'whale_choir',
    name: '天穹鲸歌',
    themeDesc: '倾听天穹鲸海的深渊合鸣，吸引更沉重的巨物上钩。',
    bonusKind: 'weight',
    tier1BonusPct: 2,
    tier2BonusPct: 4,
    tier2RequiredPlump: 3,
    maxFish: 6,
    match: (f) => f.name.includes('鲸') && (RARITY_RANK[f.rarity] ?? 9) <= 5,
  },

  // ---- 3 Treasure bonds (max +12%) ----
  {
    id: 'eel_labyrinth',
    name: '幽鳗迷阵',
    themeDesc: '追踪隐匿石缝的鳗鲡，顺藤摸瓜发现海底沉宝。',
    bonusKind: 'treasure',
    tier1BonusPct: 2,
    tier2BonusPct: 4,
    tier2RequiredPlump: 3,
    maxFish: 6,
    match: (f) => f.name.includes('鳗') && (RARITY_RANK[f.rarity] ?? 9) <= 4,
  },
  {
    id: 'jelly_dance',
    name: '水母星舞',
    themeDesc: '追随漂浮的水母群落，它们总爱聚集在宝藏暗流附近。',
    bonusKind: 'treasure',
    tier1BonusPct: 2,
    tier2BonusPct: 4,
    tier2RequiredPlump: 3,
    maxFish: 6,
    match: (f) => f.name.includes('水母') && (RARITY_RANK[f.rarity] ?? 9) <= 5,
  },
  {
    id: 'deep_octopi',
    name: '千腕智章',
    themeDesc: '与深海智者章鱼周旋，窥探沉船遗物的藏身处。',
    bonusKind: 'treasure',
    tier1BonusPct: 2,
    tier2BonusPct: 4,
    tier2RequiredPlump: 3,
    maxFish: 6,
    match: (f) => f.name.includes('章鱼') && (RARITY_RANK[f.rarity] ?? 9) <= 6,
  },

  // ---- 2 High-Rarity bonds (max +8%) ----
  {
    id: 'dragon_lineage',
    name: '潮界龙裔',
    themeDesc: '遍寻各地龙鳞血脉，引发稀世珍鱼的共鸣。',
    bonusKind: 'high_rarity',
    tier1BonusPct: 2,
    tier2BonusPct: 4,
    tier2RequiredPlump: 3,
    maxFish: 6,
    match: (f) => f.name.includes('龙') && (RARITY_RANK[f.rarity] ?? 9) <= 6,
  },
  {
    id: 'chrono_stars',
    name: '岁海星镜',
    themeDesc: '横跨时镜回流、星渊圣海、永烬炉海与回环岁海的终极图鉴共鸣。',
    bonusKind: 'high_rarity',
    tier1BonusPct: 2,
    tier2BonusPct: 4,
    tier2RequiredPlump: 3,
    maxFish: 6,
    explicitFishIds: [
      'b_014_uncommon_01',
      'b_014_uncommon_02',
      'b_015_uncommon_02',
      'b_015_uncommon_05',
      'b_016_uncommon_01',
      'b_017_uncommon_06',
    ],
  },
];

export function resolveBondDefinitionsFromCatalog(catalog: BondFishCatalogItem[]): ResolvedBondDef[] {
  const byId = new Map(catalog.map((f) => [f.id, f]));
  return BOND_SPECS.map((spec) => {
    let picked: BondFishCatalogItem[] = [];
    if (spec.explicitFishIds?.length) {
      picked = spec.explicitFishIds
        .map((id) => byId.get(id))
        .filter((item): item is BondFishCatalogItem => Boolean(item));
    } else if (spec.match) {
      const matches = catalog
        .filter(spec.match)
        .sort((a, b) =>
          a.biomeId.localeCompare(b.biomeId)
          || (RARITY_RANK[a.rarity] ?? 9) - (RARITY_RANK[b.rarity] ?? 9)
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
      themeDesc: spec.themeDesc,
      bonusKind: spec.bonusKind,
      tier1BonusPct: spec.tier1BonusPct,
      tier2BonusPct: spec.tier2BonusPct,
      tier2RequiredPlump: Math.min(spec.tier2RequiredPlump, Math.max(1, picked.length)),
      fishes: picked,
    };
  });
}

export function evaluateBondsForPlayer(
  defs: ResolvedBondDef[],
  discoveredFishIds: Set<string>,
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
    let discoveredCount = 0;
    let plumpCount = 0;
    const fishes = def.fishes.map((f) => {
      const discovered = discoveredFishIds.has(f.id);
      const best = bestByFishId.get(f.id) ?? null;
      const isPlumpOrBetter = Boolean(best && PLUMP_OR_BETTER_TIERS.has(best.tier));
      if (discovered) discoveredCount += 1;
      if (isPlumpOrBetter) plumpCount += 1;
      return {
        ...f,
        discovered,
        bestTier: best?.tier ?? null,
        bestWeightKg: best ? Number((best.weightGrams / 1000).toFixed(2)) : null,
        isPlumpOrBetter,
      };
    });

    const totalFishCount = def.fishes.length;
    const tier1Unlocked = totalFishCount > 0 && discoveredCount >= totalFishCount;
    const tier2Unlocked = tier1Unlocked && plumpCount >= def.tier2RequiredPlump;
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
      themeDesc: def.themeDesc,
      bonusKind: def.bonusKind,
      bonusLabel: BOND_BONUS_LABELS[def.bonusKind],
      tier1BonusPct: def.tier1BonusPct,
      tier2BonusPct: def.tier2BonusPct,
      activeBonusPct,
      tier1Unlocked,
      tier2Unlocked,
      discoveredCount,
      totalFishCount,
      plumpCount,
      tier2RequiredPlump: def.tier2RequiredPlump,
      fishes,
    };
  });

  const summary: PlayerBondBonusSummary = {
    xpBonusPct,
    goldBonusPct,
    weightBonusPct,
    treasureBonusPct,
    highRarityBonusPct,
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
      .select({ fishId: schema.playerInventoryFish.fishId })
      .from(schema.playerInventoryFish)
      .where(and(eq(schema.playerInventoryFish.playerId, playerId), gt(schema.playerInventoryFish.totalCaught, 0))),
    conn.execute(sql`
      SELECT fish_id, tier, weight_grams
      FROM trophy_fish_player_bests
      WHERE player_id = ${playerId}::uuid
    `),
  ]);

  const discovered = new Set<string>(invRows.map((r: any) => String(r.fishId)));
  const bestByFishId = new Map<string, { tier: string; weightGrams: number }>();
  const bestRows: any[] = (bestRes as any)?.rows ?? [];
  for (const r of bestRows) {
    bestByFishId.set(String(r.fish_id), {
      tier: String(r.tier || 'normal'),
      weightGrams: Number(r.weight_grams ?? 0),
    });
  }
  return { discovered, bestByFishId };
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
  const { summary } = evaluateBondsForPlayer(defs, state.discovered, state.bestByFishId);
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
  const { summary, bonds } = evaluateBondsForPlayer(defs, state.discovered, state.bestByFishId);
  playerBonusCache.set(playerId, { expiresAt: Date.now() + PLAYER_BONUS_TTL_MS, summary });
  return {
    summary,
    bonds,
    serverTime: new Date().toISOString(),
  };
}
