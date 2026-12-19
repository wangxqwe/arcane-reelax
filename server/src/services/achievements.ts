import { db } from '../db/client.js';
import * as schema from '../db/schema.js';
import { eq, or, sql } from 'drizzle-orm';

let staticCache: {
  loadedAt: number;
  defs: (typeof schema.achievementDefinitions.$inferSelect)[];
  biomes: (typeof schema.biomes.$inferSelect)[];
  fishById: Map<string, typeof schema.fish.$inferSelect>;
  biomeTotalFish: Map<string, number>;
} | null = null;

const SPONSORSHIP_MILESTONE_DESCRIPTIONS: Record<string, string> = {
  add_chicken_leg: '累计心意值达到 48 点，或累计完成 4,800 次抛竿。',
  angel_round_arrived: '累计心意值达到 200 点，或累计完成 20,000 次抛竿。',
  worldline_maintainer: '累计心意值达到 500 点，或累计完成 50,000 次抛竿。',
  powering_with_love: '累计心意值达到 1,000 点，或累计完成 100,000 次抛竿。',
  lucky_emperors_wish: '累计心意值达到 2,000 点，或累计完成 200,000 次抛竿。',
};

let milestoneDescSynced = false;

async function ensureAchievementDescriptionsSynced() {
  if (milestoneDescSynced) return;
  milestoneDescSynced = true;
  try {
    for (const [id, description] of Object.entries(SPONSORSHIP_MILESTONE_DESCRIPTIONS)) {
      await db.update(schema.achievementDefinitions)
        .set({ description })
        .where(eq(schema.achievementDefinitions.id, id));
    }
  } catch {
    milestoneDescSynced = false;
  }
}

async function getAchievementStaticData() {
  await ensureAchievementDescriptionsSynced();
  const now = Date.now();
  if (staticCache && now - staticCache.loadedAt < 60_000) {
    return staticCache;
  }
  const [defs, biomes, fishRows] = await Promise.all([
    db.select().from(schema.achievementDefinitions),
    db.select().from(schema.biomes),
    db.select().from(schema.fish),
  ]);
  const fishById = new Map(fishRows.map((f) => [f.id, f]));
  const biomeTotalFish = new Map<string, number>();
  for (const f of fishRows) {
    biomeTotalFish.set(f.biomeId, (biomeTotalFish.get(f.biomeId) ?? 0) + 1);
  }
  staticCache = { loadedAt: now, defs, biomes, fishById, biomeTotalFish };
  return staticCache;
}

const lastSyncByPlayer = new Map<string, number>();

export async function syncAchievementProgress(playerId: string, force = false) {
  const now = Date.now();
  if (!force) {
    const prev = lastSyncByPlayer.get(playerId) ?? 0;
    if (now - prev < 5_000) return [];
  }
  lastSyncByPlayer.set(playerId, now);

  const [
    staticData,
    player,
    stats,
    weatherCasts,
    baitCasts,
    biomeCasts,
    progress,
    inv,
    playerBiomes,
    mastery,
    rods,
    sponsorshipRows,
    realMarketTradeRows,
  ] = await Promise.all([
    getAchievementStaticData(),
    db.select().from(schema.players).where(eq(schema.players.id, playerId)),
    db.select().from(schema.playerStats).where(eq(schema.playerStats.playerId, playerId)),
    db.select().from(schema.playerWeatherCasts).where(eq(schema.playerWeatherCasts.playerId, playerId)),
    db.select().from(schema.playerBaitCasts).where(eq(schema.playerBaitCasts.playerId, playerId)),
    db.select().from(schema.playerBiomeCasts).where(eq(schema.playerBiomeCasts.playerId, playerId)),
    db.select().from(schema.playerAchievements).where(eq(schema.playerAchievements.playerId, playerId)),
    db.select().from(schema.playerInventoryFish).where(eq(schema.playerInventoryFish.playerId, playerId)),
    db.select().from(schema.playerBiomes).where(eq(schema.playerBiomes.playerId, playerId)),
    db.select().from(schema.playerMasteryProgress).where(eq(schema.playerMasteryProgress.playerId, playerId)),
    db.select().from(schema.playerRods).where(eq(schema.playerRods.playerId, playerId)),
    db.select({ totalPoints: sql<string>`COALESCE(SUM(${schema.sponsorshipCredits.points}), 0)` })
      .from(schema.sponsorshipCredits)
      .where(eq(schema.sponsorshipCredits.playerId, playerId)),
    db.select({ cnt: sql<string>`COUNT(*)::bigint` })
      .from(schema.marketTrades)
      .where(or(eq(schema.marketTrades.buyerId, playerId), eq(schema.marketTrades.sellerId, playerId))),
  ]);

  const p = player[0];
  if (!p) return [];
  const s = stats[0] ?? null;

  const { defs, biomes, fishById, biomeTotalFish } = staticData;
  const wMap = new Map(weatherCasts.map((x) => [x.weatherId, x.casts]));
  const bMap = new Map(baitCasts.map((x) => [x.baitId, x.casts]));
  const bcMap = new Map(biomeCasts.map((x) => [x.biomeId, x.casts]));
  const invMap = new Map(inv.map((x) => [x.fishId, x]));
  const progMap = new Map(progress.map((x) => [x.achievementId, x]));
  const unlocked = new Map<string, boolean>([['b_001', true]]);
  for (const x of playerBiomes) {
    if (x.isUnlocked) unlocked.set(x.biomeId, true);
  }
  const biomeDefMap = new Map(biomes.map((x) => [x.id, x]));
  const discoveredByBiome = new Map<string, number>();
  const discoveredRarities = new Set<string>();
  let discoveredTotal = 0;
  for (const [fishId, rec] of invMap) {
    if ((rec?.totalCaught ?? 0) <= 0) continue;
    discoveredTotal += 1;
    const def = fishById.get(fishId);
    if (def) {
      discoveredByBiome.set(def.biomeId, (discoveredByBiome.get(def.biomeId) ?? 0) + 1);
      discoveredRarities.add(def.rarity);
    }
  }

  let completedBiomesCount = 0;
  for (const [biomeId, total] of biomeTotalFish) {
    if (total > 0 && (discoveredByBiome.get(biomeId) ?? 0) >= total) {
      completedBiomesCount += 1;
    }
  }

  const masteryTotal = mastery.reduce((sum, m) => sum + (m.completedLevel ?? 0), 0);
  const rodTotalLevels = rods.reduce((sum, r) => sum + Math.max(0, r.level - 1), 0);
  const maxRodLevel = rods.reduce((mx, r) => Math.max(mx, r.level), 0);
  const sponsorshipPoints = Math.max(0, Number(sponsorshipRows[0]?.totalPoints ?? 0));
  const realMarketTrades = Math.max(0, Number(realMarketTradeRows[0]?.cnt ?? 0));
  const statMarketTrades = Number(s?.marketTrades ?? 0);

  const ctx: AchievementEvalCtx = {
    player: p,
    stats: s,
    weatherCasts: wMap,
    baitCasts: bMap,
    biomeCasts: bcMap,
    discoveredTotal,
    unlocked,
    biomeDefMap,
    biomeTotalFish,
    discoveredByBiome,
    discoveredRarities,
    completedBiomesCount,
    masteryTotal,
    rodTotalLevels,
    maxRodLevel,
    invMap,
    gearUpgrades: p.totalGearUpgrades,
    marketTrades: Math.max(statMarketTrades, realMarketTrades),
    npcSold: p.npcFishSoldQuantity,
    personalTournaments: s?.personalTournaments ?? 0,
    guildTournaments: s?.guildTournaments ?? 0,
    chestsOpened: p.totalChestsOpened,
    chestsDropped: p.totalChestsDropped,
    gearDropped: p.totalGearDropped,
    relics: p.totalRelicQuantity,
    onlineCasts: s?.onlineCasts ?? 0,
    offlineCasts: s?.offlineCasts ?? 0,
    loginDays: s?.loginDays ?? 0,
    sponsorshipPoints,
  };

  const toUpsert: Array<{ playerId: string; achievementId: string; progress: number; status: string }> = [];
  for (const d of defs) {
    const rec = progMap.get(d.id);
    if (rec?.status === 'claimed') continue;
    const value = computeAchievementValue(d.id, ctx);
    const cappedProgress = Math.min(value, d.threshold);
    const status = value >= d.threshold ? 'claimable' : 'in_progress';
    if (!rec || cappedProgress > rec.progress || (value >= d.threshold && rec.status === 'in_progress')) {
      toUpsert.push({
        playerId,
        achievementId: d.id,
        progress: cappedProgress,
        status,
      });
    }
  }

  if (toUpsert.length > 0) {
    await db.insert(schema.playerAchievements)
      .values(toUpsert)
      .onConflictDoUpdate({
        target: [schema.playerAchievements.playerId, schema.playerAchievements.achievementId],
        set: {
          progress: sql`GREATEST(${schema.playerAchievements.progress}, excluded.progress)`,
          status: sql`CASE WHEN ${schema.playerAchievements.status} = 'claimed' THEN 'claimed' ELSE excluded.status END`,
        },
      });
  }
  return [];
}

export interface AchievementEvalCtx {
  player: Pick<typeof schema.players.$inferSelect, 'totalCasts' | 'level' | 'totalFishCaught'>;
  stats: Pick<
    typeof schema.playerStats.$inferSelect,
    'firstLegendaryAt' | 'firstMythicAt' | 'firstExoticAt' | 'firstArcaneAt'
  > | null;
  weatherCasts: Map<string, number>;
  baitCasts: Map<string, number>;
  biomeCasts: Map<string, number>;
  discoveredTotal: number;
  unlocked: Map<string, boolean>;
  biomeDefMap: Map<string, unknown>;
  biomeTotalFish: Map<string, number>;
  discoveredByBiome: Map<string, number>;
  discoveredRarities: Set<string>;
  completedBiomesCount: number;
  masteryTotal: number;
  rodTotalLevels: number;
  maxRodLevel: number;
  invMap: Map<string, { quantity: number; totalCaught: number }>;
  gearUpgrades: number;
  marketTrades: number;
  npcSold: number;
  personalTournaments: number;
  guildTournaments: number;
  chestsOpened: number;
  chestsDropped: number;
  gearDropped: number;
  relics: number;
  onlineCasts: number;
  offlineCasts: number;
  loginDays: number;
  sponsorshipPoints: number;
}

export function computeAchievementValue(id: string, c: AchievementEvalCtx): number {
  const p = c.player;
  // simple patterns
  let m = id.match(/^casts_(\d+)$/); if (m) return p.totalCasts;
  m = id.match(/^level_(\d+)$/); if (m) return p.level;
  m = id.match(/^fish_(\d+)$/); if (m) return p.totalFishCaught;
  m = id.match(/^login_days_(\d+)$/); if (m) return c.loginDays;
  m = id.match(/^discover_(\d+)$/); if (m) return c.discoveredTotal;
  m = id.match(/^npc_sell_(\d+)$/); if (m) return c.npcSold;
  m = id.match(/^online_casts_(\d+)$/); if (m) return c.onlineCasts;
  m = id.match(/^offline_casts_(\d+)$/); if (m) return c.offlineCasts;
  m = id.match(/^fishing_relics_(\d+)$/); if (m) return c.relics;
  m = id.match(/^chests_dropped_(\d+)$/); if (m) return c.chestsDropped;
  m = id.match(/^gear_dropped_(\d+)$/); if (m) return c.gearDropped;
  m = id.match(/^chests_opened_(\d+)$/); if (m) return c.chestsOpened;
  m = id.match(/^gear_upgrade_(\d+)$/); if (m) return c.gearUpgrades;
  m = id.match(/^market_trade_(\d+)$/); if (m) return c.marketTrades;
  m = id.match(/^personal_tournaments_(\d+)$/); if (m) return c.personalTournaments;
  m = id.match(/^guild_tournaments_(\d+)$/); if (m) return c.guildTournaments;
  m = id.match(/^mastery_(\d+)$/); if (m) return c.masteryTotal;
  m = id.match(/^rod_level_(\d+)$/); if (m) return Math.max(c.maxRodLevel, c.rodTotalLevels);
  m = id.match(/^biomes_(\d+)$/); if (m) return c.unlocked.size;
  m = id.match(/^weather_(\w+)_casts_(\d+)$/); if (m) return c.weatherCasts.get(m[1]) ?? 0;
  m = id.match(/^bait_(\w+)_casts_(\d+)$/); if (m) {
    const baitId = 'bait_' + m[1];
    return c.baitCasts.get(baitId) ?? 0;
  }
  m = id.match(/^biome_b_(\d+)_casts_(\d+)$/); if (m) return c.biomeCasts.get('b_' + m[1]) ?? 0;
  m = id.match(/^biome_b_(\d+)_collection_(\d+)$/); if (m) return c.discoveredByBiome.get('b_' + m[1]) ?? 0;
  m = id.match(/^first_(legendary|mythic|exotic|arcane)$/); if (m) {
    const rarity = m[1];
    const key = ('first' + rarity[0].toUpperCase() + rarity.slice(1) + 'At') as 'firstLegendaryAt';
    return (c.stats?.[key] || c.discoveredRarities.has(rarity)) ? 1 : 0;
  }
  // special ids
  switch (id) {
    case 'capital_has_entered': return 1;
    case 'add_chicken_leg':
    case 'angel_round_arrived':
    case 'worldline_maintainer':
    case 'powering_with_love':
    case 'lucky_emperors_wish':
      return Math.max(Math.round(c.sponsorshipPoints * 100), p.totalCasts);
    case 'pioneer_glory': return 1;
    case 'moonfall_complete': return c.discoveredByBiome.get('b_001') ?? 0;
    case 'all_biomes_complete': return c.completedBiomesCount;
    default: return 0;
  }
}
