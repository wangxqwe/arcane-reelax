import { eq, sql } from 'drizzle-orm';
import { db } from '../db/client.js';
import * as schema from '../db/schema.js';
import { addPlayerLighthouseFreeDrawsTx } from '../routes/lighthouse.js';
import { ensurePhantomTideTables, higherTrophyTier } from './variantFish.js';

export type TrophyTier = 'normal' | 'plump' | 'trophy' | 'legendary_trophy';

export interface TrophyRewardBundle {
  relics?: number;
  legendaryCrystal?: number;
  mythicCrystal?: number;
  exoticCrystal?: number;
  furnaceCarbon?: number;
  giftBox?: number;
  lighthouseFreeDraws?: number;
  phantomGleam?: number;
  spiritDew?: number;
  normalSpiritEggs?: number;
}

export interface TrophyWeeklyWinner {
  rank: number;
  playerId: string;
  nickname: string;
  weightGrams: number;
  tier: TrophyTier;
  rewardSummary: string;
}

export interface TrophyWeeklyContest {
  weekKey: string;
  fishId: string;
  fishName: string;
  biomeId: string;
  biomeName: string;
  rarity: string;
  startsAt: string;
  endsAt: string;
  settled: boolean;
  settledAt?: string;
  participantCount?: number;
  winners?: TrophyWeeklyWinner[];
}

export interface TrophyWeeklyState {
  current: TrophyWeeklyContest | null;
  history: TrophyWeeklyContest[];
  nextOverrideFishId: string | null;
}

export const TROPHY_WEEKLY_STATE_KEY = 'trophy-fish:weekly';
export const UNIFIED_WORLD_RECORD_REWARD: TrophyRewardBundle = {
  mythicCrystal: 1,
  legendaryCrystal: 2,
  lighthouseFreeDraws: 1,
  furnaceCarbon: 3,
  phantomGleam: 150,
  spiritDew: 8,
  normalSpiritEggs: 1,
};

const RARITY_BASE_KG: Record<string, number> = {
  common: 1.2,
  uncommon: 2.4,
  fine: 4.5,
  rare: 8.5,
  epic: 16,
  legendary: 32,
  mythic: 65,
  exotic: 110,
  arcane: 180,
};

export const WEEKLY_REWARD_TIERS: Array<{ label: string; minRank: number; maxRank: number; rewards: TrophyRewardBundle }> = [
  {
    label: '第 1 名',
    minRank: 1,
    maxRank: 1,
    rewards: { exoticCrystal: 3, mythicCrystal: 5, lighthouseFreeDraws: 10, giftBox: 5, furnaceCarbon: 15 },
  },
  {
    label: '第 2 名',
    minRank: 2,
    maxRank: 2,
    rewards: { exoticCrystal: 2, mythicCrystal: 4, lighthouseFreeDraws: 8, giftBox: 4, furnaceCarbon: 12 },
  },
  {
    label: '第 3 名',
    minRank: 3,
    maxRank: 3,
    rewards: { exoticCrystal: 1, mythicCrystal: 4, lighthouseFreeDraws: 6, giftBox: 3, furnaceCarbon: 10 },
  },
  {
    label: '第 4–10 名',
    minRank: 4,
    maxRank: 10,
    rewards: { mythicCrystal: 3, legendaryCrystal: 5, lighthouseFreeDraws: 4, giftBox: 2, furnaceCarbon: 6 },
  },
  {
    label: '第 11–20 名',
    minRank: 11,
    maxRank: 20,
    rewards: { mythicCrystal: 1, legendaryCrystal: 5, lighthouseFreeDraws: 2, giftBox: 1, furnaceCarbon: 3 },
  },
  {
    label: '参与保底（21 名及以后）',
    minRank: 21,
    maxRank: 999_999,
    rewards: { legendaryCrystal: 3, giftBox: 1, furnaceCarbon: 2 },
  },
];

export function formatRewardSummary(r: TrophyRewardBundle): string {
  const parts: string[] = [];
  if (r.exoticCrystal) parts.push(`奇异结晶×${r.exoticCrystal}`);
  if (r.mythicCrystal) parts.push(`神话结晶×${r.mythicCrystal}`);
  if (r.legendaryCrystal) parts.push(`传说结晶×${r.legendaryCrystal}`);
  if (r.lighthouseFreeDraws) parts.push(`灯塔免费抽奖×${r.lighthouseFreeDraws}`);
  if (r.giftBox) parts.push(`遗物碎片礼盒×${r.giftBox}`);
  if (r.furnaceCarbon) parts.push(`炉岩碳×${r.furnaceCarbon}`);
  if (r.phantomGleam) parts.push(`幻潮微光×${r.phantomGleam}`);
  if (r.spiritDew) parts.push(`海灵露×${r.spiritDew}`);
  if (r.normalSpiritEggs) parts.push(`潮汐灵蛋×${r.normalSpiritEggs}`);
  if (r.relics) parts.push(`遗物×${r.relics}`);
  return parts.join(' + ') || '—';
}

export function rewardForWorldRecord(): TrophyRewardBundle {
  return UNIFIED_WORLD_RECORD_REWARD;
}

export function rewardForWeeklyRank(rank: number): TrophyRewardBundle {
  const tier = WEEKLY_REWARD_TIERS.find((t) => rank >= t.minRank && rank <= t.maxRank);
  return tier ? tier.rewards : {};
}

export function formatWeightKg(grams: number): string {
  return (Math.max(0, Number(grams || 0)) / 1000).toFixed(2);
}

function chinaNowParts(now = new Date()) {
  const chinaMs = now.getTime() + 8 * 3600 * 1000;
  const d = new Date(chinaMs);
  const year = d.getUTCFullYear();
  const month = d.getUTCMonth();
  const day = d.getUTCDate();
  const dow = d.getUTCDay(); // 0=Sun..6=Sat
  const dateStr = `${year}-${String(month + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
  const mondayOffset = dow === 0 ? -6 : 1 - dow;
  const mondayMs = Date.UTC(year, month, day + mondayOffset, 0, 0, 0) - 8 * 3600 * 1000;
  const nextMondayMs = mondayMs + 7 * 24 * 3600 * 1000;
  const mDate = new Date(mondayMs + 8 * 3600 * 1000);
  const weekKey = `${mDate.getUTCFullYear()}-${String(mDate.getUTCMonth() + 1).padStart(2, '0')}-${String(mDate.getUTCDate()).padStart(2, '0')}`;
  return {
    dateStr,
    weekKey,
    weekStartsAt: new Date(mondayMs).toISOString(),
    weekEndsAt: new Date(nextMondayMs - 1000).toISOString(),
  };
}

let tablesReadyPromise: Promise<void> | null = null;

export function ensureTrophyFishTables(): Promise<void> {
  if (!tablesReadyPromise) {
    tablesReadyPromise = (async () => {
      await db.execute(sql`
        CREATE TABLE IF NOT EXISTS trophy_fish_records (
          fish_id VARCHAR(64) PRIMARY KEY,
          biome_id VARCHAR(16) NOT NULL,
          rarity VARCHAR(16) NOT NULL,
          weight_grams INTEGER NOT NULL,
          tier VARCHAR(24) NOT NULL,
          player_id UUID NOT NULL,
          player_nickname VARCHAR(64) NOT NULL,
          caught_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
          updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        )
      `);
      await db.execute(sql`
        CREATE INDEX IF NOT EXISTS idx_trophy_fish_records_biome ON trophy_fish_records (biome_id, weight_grams DESC)
      `);
      await db.execute(sql`
        CREATE INDEX IF NOT EXISTS idx_trophy_fish_records_player ON trophy_fish_records (player_id)
      `);
      await db.execute(sql`
        CREATE TABLE IF NOT EXISTS trophy_fish_player_bests (
          player_id UUID NOT NULL,
          fish_id VARCHAR(64) NOT NULL,
          biome_id VARCHAR(16) NOT NULL,
          weight_grams INTEGER NOT NULL,
          tier VARCHAR(24) NOT NULL,
          trophy_count INTEGER NOT NULL DEFAULT 0,
          caught_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
          PRIMARY KEY (player_id, fish_id)
        )
      `);
      await db.execute(sql`
        CREATE TABLE IF NOT EXISTS trophy_fish_events (
          id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
          kind VARCHAR(24) NOT NULL,
          player_id UUID NOT NULL,
          player_nickname VARCHAR(64) NOT NULL,
          fish_id VARCHAR(64) NOT NULL,
          fish_name VARCHAR(64) NOT NULL,
          biome_id VARCHAR(16) NOT NULL,
          biome_name VARCHAR(64) NOT NULL,
          rarity VARCHAR(16) NOT NULL,
          weight_grams INTEGER NOT NULL,
          prev_weight_grams INTEGER,
          tier VARCHAR(24) NOT NULL,
          reward_summary TEXT NOT NULL DEFAULT '',
          created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        )
      `);
      await db.execute(sql`
        CREATE INDEX IF NOT EXISTS idx_trophy_fish_events_created ON trophy_fish_events (created_at DESC)
      `);
      await db.execute(sql`
        CREATE INDEX IF NOT EXISTS idx_trophy_fish_events_player_created ON trophy_fish_events (player_id, created_at DESC)
      `);
      await db.execute(sql`
        CREATE TABLE IF NOT EXISTS trophy_weekly_entries (
          week_key VARCHAR(16) NOT NULL,
          player_id UUID NOT NULL,
          player_nickname VARCHAR(64) NOT NULL,
          fish_id VARCHAR(64) NOT NULL,
          weight_grams INTEGER NOT NULL,
          tier VARCHAR(24) NOT NULL,
          caught_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
          PRIMARY KEY (week_key, player_id)
        )
      `);
      await db.execute(sql`
        CREATE INDEX IF NOT EXISTS idx_trophy_weekly_entries_rank ON trophy_weekly_entries (week_key, weight_grams DESC, caught_at ASC)
      `);
    })().catch((err) => {
      tablesReadyPromise = null;
      throw err;
    });
  }
  return tablesReadyPromise;
}

type FishCatalogMeta = {
  id: string;
  name: string;
  biomeId: string;
  biomeName: string;
  biomeOrder: number;
  rarity: string;
  imagePath: string;
};

let catalogCache: { expiresAt: number; byId: Map<string, FishCatalogMeta>; list: FishCatalogMeta[]; biomes: Array<{ id: string; name: string; orderIndex: number }> } | null = null;

async function loadFishCatalogCache(conn: any = db) {
  if (catalogCache && Date.now() < catalogCache.expiresAt) return catalogCache;
  const [biomeRows, fishRows] = await Promise.all([
    conn.select().from(schema.biomes),
    conn.select().from(schema.fish),
  ]);
  const biomesSorted = [...biomeRows]
    .map((b: any) => ({ id: String(b.id), name: String(b.name), orderIndex: Number(b.orderIndex ?? 0) }))
    .sort((a, b) => a.orderIndex - b.orderIndex);
  const biomeById = new Map(biomesSorted.map((b) => [b.id, b]));
  const byId = new Map<string, FishCatalogMeta>();
  const list: FishCatalogMeta[] = [];
  for (const f of fishRows as any[]) {
    const b = biomeById.get(String(f.biomeId));
    const meta: FishCatalogMeta = {
      id: String(f.id),
      name: String(f.name),
      biomeId: String(f.biomeId),
      biomeName: b?.name ?? String(f.biomeId),
      biomeOrder: b?.orderIndex ?? 0,
      rarity: String(f.rarity),
      imagePath: String(f.imagePath ?? ''),
    };
    byId.set(meta.id, meta);
    list.push(meta);
  }
  catalogCache = { expiresAt: Date.now() + 60_000, byId, list, biomes: biomesSorted };
  return catalogCache;
}

export function rollSingleFishWeight(
  rarity: string,
  biomeOrder: number,
  weightBonusMultiplier = 1,
  trophyRateMultiplier = 1,
): { weightGrams: number; tier: TrophyTier } {
  const baseKg = (RARITY_BASE_KG[rarity] ?? 2.0) * (1 + Math.max(0, biomeOrder) * 0.28);
  const r = Math.random();
  const rateMult = Math.max(0.1, Math.min(10, Number(trophyRateMultiplier || 1)));
  const legendaryThreshold = 0.00005 * rateMult;
  const trophyThreshold = legendaryThreshold + 0.001 * rateMult;
  const plumpThreshold = trophyThreshold + 0.03;
  let mult: number;
  let tier: TrophyTier;
  if (r < legendaryThreshold) {
    // 0.005% * rateMult 传奇巨物: 1.80x ~ 2.20x
    const u = Math.random();
    mult = 1.8 + 0.4 * (u * u);
    tier = 'legendary_trophy';
  } else if (r < trophyThreshold) {
    // 0.10% * rateMult 巨物: 1.50x ~ 1.79x
    mult = 1.5 + 0.29 * Math.random();
    tier = 'trophy';
  } else if (r < plumpThreshold) {
    // 3.00% 肥硕: 1.25x ~ 1.49x
    mult = 1.25 + 0.24 * Math.random();
    tier = 'plump';
  } else {
    // 普通: 0.70x ~ 1.24x
    mult = 0.7 + 0.54 * Math.random();
    tier = 'normal';
  }
  const finalKg = baseKg * mult * Math.max(0.5, weightBonusMultiplier);
  const weightGrams = Math.max(50, Math.round(finalKg * 1000));
  return { weightGrams, tier };
}

async function grantTrophyRewardBundleTx(tx: any, playerId: string, bundle: TrophyRewardBundle) {
  if ((bundle.relics ?? 0) > 0) {
    await tx.update(schema.players)
      .set({ relics: sql`${schema.players.relics} + ${bundle.relics}` })
      .where(eq(schema.players.id, playerId));
  }
  const itemDeltas: Record<string, number> = {};
  if ((bundle.legendaryCrystal ?? 0) > 0) itemDeltas.legendary_gear_crystal = bundle.legendaryCrystal!;
  if ((bundle.mythicCrystal ?? 0) > 0) itemDeltas.mythic_gear_crystal = bundle.mythicCrystal!;
  if ((bundle.exoticCrystal ?? 0) > 0) itemDeltas.exotic_gear_crystal = bundle.exoticCrystal!;
  if ((bundle.furnaceCarbon ?? 0) > 0) itemDeltas.furnace_carbon = bundle.furnaceCarbon!;
  if ((bundle.giftBox ?? 0) > 0) itemDeltas.relic_fragment_gift_box = bundle.giftBox!;

  if (Object.keys(itemDeltas).length > 0) {
    const key = `player-items:${playerId}`;
    const row = (await tx.select().from(schema.globalSettings).where(eq(schema.globalSettings.key, key)))[0];
    const counts: Record<string, number> = row?.value && typeof row.value === 'object' ? { ...(row.value as Record<string, number>) } : {};
    for (const [itemId, delta] of Object.entries(itemDeltas)) {
      counts[itemId] = Math.max(0, Math.floor(Number(counts[itemId] ?? 0))) + delta;
    }
    await tx.insert(schema.globalSettings).values({ key, value: counts }).onConflictDoUpdate({
      target: schema.globalSettings.key,
      set: { value: counts, updatedAt: new Date() },
    });
  }

  if ((bundle.lighthouseFreeDraws ?? 0) > 0) {
    await addPlayerLighthouseFreeDrawsTx(tx, playerId, bundle.lighthouseFreeDraws!);
  }

  if ((bundle.phantomGleam ?? 0) > 0 || (bundle.spiritDew ?? 0) > 0 || (bundle.normalSpiritEggs ?? 0) > 0) {
    await ensurePhantomTideTables();
  }

  if ((bundle.phantomGleam ?? 0) > 0) {
    await tx.insert(schema.playerVariantState)
      .values({ playerId, phantomGleam: bundle.phantomGleam! })
      .onConflictDoUpdate({
        target: schema.playerVariantState.playerId,
        set: {
          phantomGleam: sql`${schema.playerVariantState.phantomGleam} + ${bundle.phantomGleam!}`,
          updatedAt: new Date(),
        },
      });
  }

  if ((bundle.spiritDew ?? 0) > 0 || (bundle.normalSpiritEggs ?? 0) > 0) {
    await tx.insert(schema.playerSpiritState)
      .values({
        playerId,
        spiritDew: bundle.spiritDew ?? 0,
        normalEggs: bundle.normalSpiritEggs ?? 0,
      })
      .onConflictDoUpdate({
        target: schema.playerSpiritState.playerId,
        set: {
          spiritDew: sql`${schema.playerSpiritState.spiritDew} + ${bundle.spiritDew ?? 0}`,
          normalEggs: sql`${schema.playerSpiritState.normalEggs} + ${bundle.normalSpiritEggs ?? 0}`,
          updatedAt: new Date(),
        },
      });
  }
}

async function loadWeeklyState(conn: any = db): Promise<TrophyWeeklyState> {
  const row = (await conn.select().from(schema.globalSettings).where(eq(schema.globalSettings.key, TROPHY_WEEKLY_STATE_KEY)))[0];
  const val = row?.value && typeof row.value === 'object' ? row.value as Partial<TrophyWeeklyState> : {};
  return {
    current: val.current ?? null,
    history: Array.isArray(val.history) ? val.history : [],
    nextOverrideFishId: typeof val.nextOverrideFishId === 'string' && val.nextOverrideFishId ? val.nextOverrideFishId : null,
  };
}

async function saveWeeklyState(state: TrophyWeeklyState, conn: any = db) {
  await conn.insert(schema.globalSettings).values({ key: TROPHY_WEEKLY_STATE_KEY, value: state }).onConflictDoUpdate({
    target: schema.globalSettings.key,
    set: { value: state, updatedAt: new Date() },
  });
}

function pickWeeklyTargetFish(catalog: FishCatalogMeta[], recentFishIds: string[], overrideFishId?: string | null): FishCatalogMeta | null {
  if (overrideFishId) {
    const found = catalog.find((f) => f.id === overrideFishId);
    if (found) return found;
  }
  const preferredRarities = new Set(['rare', 'epic', 'legendary', 'mythic']);
  const recentSet = new Set(recentFishIds.slice(0, 6));
  let pool = catalog.filter((f) => preferredRarities.has(f.rarity) && !recentSet.has(f.id));
  if (pool.length === 0) pool = catalog.filter((f) => preferredRarities.has(f.rarity));
  if (pool.length === 0) pool = catalog;
  if (pool.length === 0) return null;
  return pool[Math.floor(Math.random() * pool.length)];
}

export async function settleWeeklyContestIfDue(forceSettle = false): Promise<TrophyWeeklyState> {
  await ensureTrophyFishTables();
  const catalog = await loadFishCatalogCache();
  const { weekKey, weekStartsAt, weekEndsAt } = chinaNowParts();
  const state = await loadWeeklyState();

  const shouldSettleCurrent = state.current && !state.current.settled && (forceSettle || state.current.weekKey !== weekKey);
  if (shouldSettleCurrent && state.current) {
    const contest = state.current;
    const res: any = await db.execute(sql`
      SELECT player_id, player_nickname, weight_grams, tier
      FROM trophy_weekly_entries
      WHERE week_key = ${contest.weekKey}
      ORDER BY weight_grams DESC, caught_at ASC
    `);
    const entries: Array<{ player_id: string; player_nickname: string; weight_grams: number; tier: TrophyTier }> = res.rows ?? res ?? [];
    const winners: TrophyWeeklyWinner[] = [];

    await db.transaction(async (tx) => {
      for (let i = 0; i < entries.length; i++) {
        const rank = i + 1;
        const entry = entries[i];
        const rewards = rewardForWeeklyRank(rank);
        const summary = formatRewardSummary(rewards);
        await grantTrophyRewardBundleTx(tx, entry.player_id, rewards);
        if (rank <= 20) {
          winners.push({
            rank,
            playerId: entry.player_id,
            nickname: entry.player_nickname,
            weightGrams: Number(entry.weight_grams),
            tier: entry.tier,
            rewardSummary: summary,
          });
        }
      }
    });

    const settledContest: TrophyWeeklyContest = {
      ...contest,
      settled: true,
      settledAt: new Date().toISOString(),
      participantCount: entries.length,
      winners,
    };
    state.history = [settledContest, ...state.history].slice(0, 12);
    state.current = null;
  }

  if (!state.current) {
    const recentIds = state.history.map((h) => h.fishId);
    const chosen = pickWeeklyTargetFish(catalog.list, recentIds, state.nextOverrideFishId);
    if (chosen) {
      state.current = {
        weekKey,
        fishId: chosen.id,
        fishName: chosen.name,
        biomeId: chosen.biomeId,
        biomeName: chosen.biomeName,
        rarity: chosen.rarity,
        startsAt: weekStartsAt,
        endsAt: weekEndsAt,
        settled: false,
      };
      state.nextOverrideFishId = null;
    }
    await saveWeeklyState(state);
  } else if (shouldSettleCurrent) {
    await saveWeeklyState(state);
  }

  return state;
}

export async function ensureActiveWeeklyContest(conn: any = db): Promise<TrophyWeeklyContest | null> {
  await ensureTrophyFishTables();
  const { weekKey } = chinaNowParts();
  const state = await loadWeeklyState(conn);
  if (state.current && !state.current.settled && state.current.weekKey === weekKey) {
    return state.current;
  }
  const updated = await settleWeeklyContestIfDue(false);
  return updated.current;
}

export const TROPHY_TIER_LABELS: Record<TrophyTier, string> = {
  normal: '普通',
  plump: '肥硕',
  trophy: '巨物',
  legendary_trophy: '传奇巨物',
};

export async function recordTrophyCatchesTx(
  tx: any,
  args: {
    playerId: string;
    playerNickname: string;
    results: any[];
    weightBonusMultiplier?: number;
  },
) {
  if (!args.results.length) return;
  try {
    await ensureTrophyFishTables();
    const catalog = await loadFishCatalogCache(tx);
    const weekly = await ensureActiveWeeklyContest(tx);
    const { dateStr } = chinaNowParts();

    // Roll weights per cast result and annotate result objects in-place so latestCatch card shows exact weight
    const aggByFish = new Map<string, { meta: FishCatalogMeta; bestWeightGrams: number; bestTier: TrophyTier; trophyHits: number }>();

    for (const r of args.results) {
      if (r?.kind !== 'fish') continue;
      const entries: Array<{ fishId: string; qty: number; target: any }> = [];
      if (r.fishId) entries.push({ fishId: String(r.fishId), qty: Math.max(1, Number(r.quantity ?? 1)), target: r });
      if (r.extraFish?.fishId) entries.push({ fishId: String(r.extraFish.fishId), qty: Math.max(1, Number(r.extraFish.quantity ?? 1)), target: r.extraFish });

      const isGiantBait = r.specialBaitId === 'giant_bait';
      const ecoWeightMult = Number(r.ecologyWeightMult ?? 1);
      const ecoTrophyRateMult = Number(r.ecologyTrophyRateMult ?? 1);
      const castWeightMult =
        (args.weightBonusMultiplier ?? 1) *
        (isGiantBait ? 1.12 : 1) *
        (Number.isFinite(ecoWeightMult) && ecoWeightMult > 0 ? ecoWeightMult : 1);
      const castTrophyRateMult =
        (isGiantBait ? 2.0 : 1) *
        (Number.isFinite(ecoTrophyRateMult) && ecoTrophyRateMult > 0 ? ecoTrophyRateMult : 1);

      for (const e of entries) {
        const meta = catalog.byId.get(e.fishId);
        if (!meta) continue;
        // Reuse pre-rolled authoritative cast weight when already calculated during rollCastInMemory
        const preWeight = Number(e.target.weightGrams ?? 0);
        const preTier = e.target.trophyTier as TrophyTier | undefined;
        const validPre =
          preWeight > 0 &&
          (preTier === 'normal' || preTier === 'plump' || preTier === 'trophy' || preTier === 'legendary_trophy');
        const rolled = validPre
          ? { weightGrams: preWeight, tier: preTier! }
          : rollSingleFishWeight(meta.rarity, meta.biomeOrder, castWeightMult, castTrophyRateMult);
        const castBestGrams = rolled.weightGrams;
        const castBestTier = rolled.tier;
        const castTrophyHits = (castBestTier === 'trophy' || castBestTier === 'legendary_trophy') ? 1 : 0;
        if (castBestGrams <= 0) continue;

        // Annotate cast result so frontend "最新鱼获" card displays the exact weight & tier
        e.target.weightGrams = castBestGrams;
        e.target.weightKg = formatWeightKg(castBestGrams);
        e.target.trophyTier = castBestTier;
        e.target.trophyTierLabel = TROPHY_TIER_LABELS[castBestTier];

        const prev = aggByFish.get(meta.id);
        if (!prev) {
          aggByFish.set(meta.id, { meta, bestWeightGrams: castBestGrams, bestTier: castBestTier, trophyHits: castTrophyHits });
        } else {
          prev.trophyHits += castTrophyHits;
          if (castBestGrams > prev.bestWeightGrams) {
            prev.bestWeightGrams = castBestGrams;
          }
          prev.bestTier = higherTrophyTier(prev.bestTier, castBestTier);
        }
      }
    }

    if (aggByFish.size === 0) return;

    for (const { meta, bestWeightGrams, bestTier, trophyHits } of aggByFish.values()) {
      // 1. Upsert player's personal best (preserve max weight AND highest trophy tier independently so higher weight buffs never downgrade a Giant/Legendary Giant)
      await tx.execute(sql`
        INSERT INTO trophy_fish_player_bests (player_id, fish_id, biome_id, weight_grams, tier, trophy_count, caught_at)
        VALUES (${args.playerId}::uuid, ${meta.id}, ${meta.biomeId}, ${bestWeightGrams}, ${bestTier}, ${trophyHits}, NOW())
        ON CONFLICT (player_id, fish_id) DO UPDATE SET
          weight_grams = GREATEST(trophy_fish_player_bests.weight_grams, EXCLUDED.weight_grams),
          tier = CASE
            WHEN EXCLUDED.tier = 'legendary_trophy' OR trophy_fish_player_bests.tier = 'legendary_trophy' THEN 'legendary_trophy'
            WHEN EXCLUDED.tier = 'trophy' OR trophy_fish_player_bests.tier = 'trophy' THEN 'trophy'
            WHEN EXCLUDED.tier = 'plump' OR trophy_fish_player_bests.tier = 'plump' THEN 'plump'
            ELSE 'normal'
          END,
          caught_at = CASE WHEN EXCLUDED.weight_grams > trophy_fish_player_bests.weight_grams THEN NOW() ELSE trophy_fish_player_bests.caught_at END,
          trophy_count = trophy_fish_player_bests.trophy_count + EXCLUDED.trophy_count
      `);

      // 2. Check & update weekly tournament entry if this fish is the target
      if (weekly && !weekly.settled && weekly.fishId === meta.id) {
        await tx.execute(sql`
          INSERT INTO trophy_weekly_entries (week_key, player_id, player_nickname, fish_id, weight_grams, tier, caught_at)
          VALUES (${weekly.weekKey}, ${args.playerId}::uuid, ${args.playerNickname}, ${meta.id}, ${bestWeightGrams}, ${bestTier}, NOW())
          ON CONFLICT (week_key, player_id) DO UPDATE SET
            player_nickname = EXCLUDED.player_nickname,
            weight_grams = GREATEST(trophy_weekly_entries.weight_grams, EXCLUDED.weight_grams),
            tier = CASE
              WHEN EXCLUDED.tier = 'legendary_trophy' OR trophy_weekly_entries.tier = 'legendary_trophy' THEN 'legendary_trophy'
              WHEN EXCLUDED.tier = 'trophy' OR trophy_weekly_entries.tier = 'trophy' THEN 'trophy'
              WHEN EXCLUDED.tier = 'plump' OR trophy_weekly_entries.tier = 'plump' THEN 'plump'
              ELSE 'normal'
            END,
            caught_at = CASE WHEN EXCLUDED.weight_grams > trophy_weekly_entries.weight_grams THEN NOW() ELSE trophy_weekly_entries.caught_at END
        `);
      }

      // 3. Check & update global fish record
      const recRes: any = await tx.execute(sql`
        SELECT weight_grams FROM trophy_fish_records WHERE fish_id = ${meta.id}
      `);
      const existingRow = (recRes.rows ?? recRes ?? [])[0];
      const prevWeightGrams = existingRow ? Number(existingRow.weight_grams) : 0;

      if (bestWeightGrams > prevWeightGrams) {
        await tx.execute(sql`
          INSERT INTO trophy_fish_records (fish_id, biome_id, rarity, weight_grams, tier, player_id, player_nickname, caught_at, updated_at)
          VALUES (${meta.id}, ${meta.biomeId}, ${meta.rarity}, ${bestWeightGrams}, ${bestTier}, ${args.playerId}::uuid, ${args.playerNickname}, NOW(), NOW())
          ON CONFLICT (fish_id) DO UPDATE SET
            weight_grams = EXCLUDED.weight_grams,
            tier = EXCLUDED.tier,
            player_id = EXCLUDED.player_id,
            player_nickname = EXCLUDED.player_nickname,
            caught_at = NOW(),
            updated_at = NOW()
          WHERE EXCLUDED.weight_grams > trophy_fish_records.weight_grams
        `);

        // Unified reward: only when catching 巨物 or 传奇巨物 AND breaking the server record (no daily limit)
        const isGiant = bestTier === 'trophy' || bestTier === 'legendary_trophy';
        const minDelta = prevWeightGrams > 0 ? Math.max(50, Math.round(prevWeightGrams * 0.01)) : 0;
        const qualifiesForReward = isGiant && (prevWeightGrams === 0 || (bestWeightGrams - prevWeightGrams) >= minDelta);
        let rewardSummary = '';

        if (qualifiesForReward) {
          const bundle = rewardForWorldRecord();
          await grantTrophyRewardBundleTx(tx, args.playerId, bundle);
          rewardSummary = formatRewardSummary(bundle);
        }

        // Only broadcast world-record feed/toast for trophy/legendary_trophy or legendary+ rarity to avoid low-tier spam
        const notableRecord = bestTier === 'trophy'
          || bestTier === 'legendary_trophy'
          || ['legendary', 'mythic', 'exotic', 'arcane'].includes(meta.rarity);
        if (notableRecord) {
          await tx.execute(sql`
            INSERT INTO trophy_fish_events (kind, player_id, player_nickname, fish_id, fish_name, biome_id, biome_name, rarity, weight_grams, prev_weight_grams, tier, reward_summary)
            VALUES ('world_record', ${args.playerId}::uuid, ${args.playerNickname}, ${meta.id}, ${meta.name}, ${meta.biomeId}, ${meta.biomeName}, ${meta.rarity}, ${bestWeightGrams}, ${prevWeightGrams > 0 ? prevWeightGrams : null}, ${bestTier}, ${rewardSummary})
          `);
          if (qualifiesForReward) {
            const now = new Date();
            await tx.insert(schema.globalNotifications).values({
              kind: 'trophy_world_record',
              playerId: args.playerId,
              fishId: meta.id,
              quantity: bestWeightGrams,
              startsAt: now,
              endsAt: new Date(now.getTime() + 60_000),
            });
          }
        }
      } else if (bestTier === 'legendary_trophy') {
        await tx.execute(sql`
          INSERT INTO trophy_fish_events (kind, player_id, player_nickname, fish_id, fish_name, biome_id, biome_name, rarity, weight_grams, prev_weight_grams, tier, reward_summary)
          VALUES ('legendary_trophy', ${args.playerId}::uuid, ${args.playerNickname}, ${meta.id}, ${meta.name}, ${meta.biomeId}, ${meta.biomeName}, ${meta.rarity}, ${bestWeightGrams}, NULL, ${bestTier}, '')
        `);
        const now = new Date();
        await tx.insert(schema.globalNotifications).values({
          kind: 'trophy_legendary',
          playerId: args.playerId,
          fishId: meta.id,
          quantity: bestWeightGrams,
          startsAt: now,
          endsAt: new Date(now.getTime() + 60_000),
        });
      }
    }
  } catch (err) {
    console.error('[trophy-fish] recordTrophyCatchesTx error:', err);
  }
}

export async function getTrophyFishOverview(playerId: string, selectedBiomeId?: string) {
  await ensureTrophyFishTables();
  const catalog = await loadFishCatalogCache();
  const weeklyState = await settleWeeklyContestIfDue(false);
  const currentWeekly = weeklyState.current;
  const activeBiomeId = (selectedBiomeId && catalog.biomes.some((b) => b.id === selectedBiomeId))
    ? selectedBiomeId
    : (catalog.biomes[0]?.id ?? 'b_001');

  const [weeklyEntriesRes, myWeeklyRes, biomeRecordsRes, myBiomeBestsRes, eventsRes, myStatsRes] = await Promise.all([
    currentWeekly
      ? db.execute(sql`
          SELECT player_id, player_nickname, weight_grams, tier, caught_at
          FROM trophy_weekly_entries
          WHERE week_key = ${currentWeekly.weekKey}
          ORDER BY weight_grams DESC, caught_at ASC
          LIMIT 20
        `)
      : Promise.resolve({ rows: [] }),
    currentWeekly
      ? db.execute(sql`
          WITH ranked AS (
            SELECT player_id, weight_grams, tier, caught_at,
                   ROW_NUMBER() OVER (ORDER BY weight_grams DESC, caught_at ASC) AS rk
            FROM trophy_weekly_entries
            WHERE week_key = ${currentWeekly.weekKey}
          )
          SELECT weight_grams, tier, caught_at, rk, (SELECT COUNT(*)::int FROM ranked) AS total_participants
          FROM ranked
          WHERE player_id = ${playerId}::uuid
        `)
      : Promise.resolve({ rows: [] }),
    db.execute(sql`
      SELECT fish_id, biome_id, rarity, weight_grams, tier, player_id, player_nickname, caught_at
      FROM trophy_fish_records
      WHERE biome_id = ${activeBiomeId}
    `),
    db.execute(sql`
      SELECT fish_id, weight_grams, tier, trophy_count, caught_at
      FROM trophy_fish_player_bests
      WHERE player_id = ${playerId}::uuid AND biome_id = ${activeBiomeId}
    `),
    db.execute(sql`
      SELECT id, kind, player_id, player_nickname, fish_id, fish_name, biome_id, biome_name, rarity, weight_grams, prev_weight_grams, tier, reward_summary, created_at
      FROM trophy_fish_events
      ORDER BY created_at DESC
      LIMIT 40
    `),
    db.execute(sql`
      SELECT
        (SELECT COUNT(*)::int FROM trophy_fish_records WHERE player_id = ${playerId}::uuid) AS held_records,
        (SELECT COALESCE(SUM(trophy_count), 0)::int FROM trophy_fish_player_bests WHERE player_id = ${playerId}::uuid) AS total_trophies,
        (SELECT COUNT(*)::int FROM trophy_weekly_entries WHERE week_key = ${currentWeekly?.weekKey ?? ''}) AS weekly_total
    `),
  ]);

  const weeklyLeaderboard = ((weeklyEntriesRes as any).rows ?? []).map((r: any, idx: number) => ({
    rank: idx + 1,
    playerId: String(r.player_id),
    nickname: String(r.player_nickname),
    weightGrams: Number(r.weight_grams),
    weightKg: formatWeightKg(Number(r.weight_grams)),
    tier: String(r.tier) as TrophyTier,
    caughtAt: r.caught_at ? new Date(r.caught_at).toISOString() : null,
  }));

  const myWeeklyRow = ((myWeeklyRes as any).rows ?? [])[0];
  const myStatsRow = ((myStatsRes as any).rows ?? [])[0] ?? {};

  const recordByFish = new Map<string, any>();
  for (const r of ((biomeRecordsRes as any).rows ?? [])) {
    recordByFish.set(String(r.fish_id), r);
  }
  const myBestByFish = new Map<string, any>();
  for (const r of ((myBiomeBestsRes as any).rows ?? [])) {
    myBestByFish.set(String(r.fish_id), r);
  }

  const rarityRank: Record<string, number> = {
    arcane: 9, exotic: 8, mythic: 7, legendary: 6, epic: 5, rare: 4, fine: 3, uncommon: 2, common: 1,
  };
  const biomeFish = catalog.list
    .filter((f) => f.biomeId === activeBiomeId)
    .sort((a, b) => (rarityRank[b.rarity] ?? 0) - (rarityRank[a.rarity] ?? 0) || a.name.localeCompare(b.name, 'zh-CN'))
    .map((f) => {
      const rec = recordByFish.get(f.id);
      const mine = myBestByFish.get(f.id);
      return {
        fishId: f.id,
        name: f.name,
        rarity: f.rarity,
        imagePath: f.imagePath,
        record: rec
          ? {
              weightGrams: Number(rec.weight_grams),
              weightKg: formatWeightKg(Number(rec.weight_grams)),
              tier: String(rec.tier) as TrophyTier,
              playerId: String(rec.player_id),
              nickname: String(rec.player_nickname),
              caughtAt: rec.caught_at ? new Date(rec.caught_at).toISOString() : null,
            }
          : null,
        myBest: mine
          ? {
              weightGrams: Number(mine.weight_grams),
              weightKg: formatWeightKg(Number(mine.weight_grams)),
              tier: String(mine.tier) as TrophyTier,
              trophyCount: Number(mine.trophy_count ?? 0),
              caughtAt: mine.caught_at ? new Date(mine.caught_at).toISOString() : null,
            }
          : null,
      };
    });

  const recentEvents = ((eventsRes as any).rows ?? []).map((e: any) => ({
    id: String(e.id),
    kind: String(e.kind),
    playerId: String(e.player_id),
    nickname: String(e.player_nickname),
    fishId: String(e.fish_id),
    fishName: String(e.fish_name),
    biomeId: String(e.biome_id),
    biomeName: String(e.biome_name),
    rarity: String(e.rarity),
    weightGrams: Number(e.weight_grams),
    weightKg: formatWeightKg(Number(e.weight_grams)),
    prevWeightKg: e.prev_weight_grams ? formatWeightKg(Number(e.prev_weight_grams)) : null,
    tier: String(e.tier) as TrophyTier,
    rewardSummary: String(e.reward_summary ?? ''),
    createdAt: e.created_at ? new Date(e.created_at).toISOString() : null,
  }));

  const { dateStr } = chinaNowParts();
  const todayStartIso = `${dateStr}T00:00:00+08:00`;
  const myTodayRewardsRes: any = await db.execute(sql`
    SELECT id, fish_id, fish_name, biome_id, biome_name, rarity, weight_grams, prev_weight_grams, tier, reward_summary, created_at
    FROM trophy_fish_events
    WHERE player_id = ${playerId}::uuid
      AND kind = 'world_record'
      AND reward_summary <> ''
      AND created_at >= ${todayStartIso}::timestamptz
    ORDER BY created_at DESC
    LIMIT 50
  `);
  const myTodayRewards = (myTodayRewardsRes.rows ?? []).map((e: any) => ({
    id: String(e.id),
    fishId: String(e.fish_id),
    fishName: String(e.fish_name),
    biomeId: String(e.biome_id),
    biomeName: String(e.biome_name),
    rarity: String(e.rarity),
    weightKg: formatWeightKg(Number(e.weight_grams)),
    prevWeightKg: e.prev_weight_grams ? formatWeightKg(Number(e.prev_weight_grams)) : null,
    tier: String(e.tier) as TrophyTier,
    rewardSummary: String(e.reward_summary ?? ''),
    createdAt: e.created_at ? new Date(e.created_at).toISOString() : null,
  }));

  return {
    playerStats: {
      heldRecords: Number(myStatsRow.held_records ?? 0),
      totalTrophies: Number(myStatsRow.total_trophies ?? 0),
      todayRewardCount: myTodayRewards.length,
    },
    worldRecordRewardSummary: formatRewardSummary(UNIFIED_WORLD_RECORD_REWARD),
    myTodayRewards,
    weekly: currentWeekly
      ? {
          ...currentWeekly,
          participantCount: Number(myStatsRow.weekly_total ?? weeklyLeaderboard.length),
          leaderboard: weeklyLeaderboard,
          myEntry: myWeeklyRow
            ? {
                rank: Number(myWeeklyRow.rk),
                weightGrams: Number(myWeeklyRow.weight_grams),
                weightKg: formatWeightKg(Number(myWeeklyRow.weight_grams)),
                tier: String(myWeeklyRow.tier) as TrophyTier,
                caughtAt: myWeeklyRow.caught_at ? new Date(myWeeklyRow.caught_at).toISOString() : null,
              }
            : null,
          rewardTiers: WEEKLY_REWARD_TIERS.map((t) => ({
            label: t.label,
            summary: formatRewardSummary(t.rewards),
          })),
        }
      : null,
    weeklyHistory: weeklyState.history.slice(0, 6),
    biomes: catalog.biomes,
    activeBiomeId,
    biomeFish,
    recentEvents,
    serverTime: new Date().toISOString(),
  };
}

export async function getAdminTrophyFishState() {
  await ensureTrophyFishTables();
  const [catalog, weeklyState] = await Promise.all([
    loadFishCatalogCache(),
    settleWeeklyContestIfDue(false),
  ]);
  return {
    current: weeklyState.current,
    nextOverrideFishId: weeklyState.nextOverrideFishId,
    history: weeklyState.history.slice(0, 8),
    fishOptions: catalog.list.map((f) => ({
      id: f.id,
      name: f.name,
      biomeId: f.biomeId,
      biomeName: f.biomeName,
      rarity: f.rarity,
    })),
    rewardTiers: WEEKLY_REWARD_TIERS.map((t) => ({
      label: t.label,
      summary: formatRewardSummary(t.rewards),
    })),
  };
}

export async function adminSetTrophyWeeklyFish(args: { fishId: string; applyMode: 'current' | 'next' }) {
  await ensureTrophyFishTables();
  const catalog = await loadFishCatalogCache();
  const chosen = catalog.byId.get(args.fishId);
  if (!chosen) throw new Error('指定的鱼种不存在。');
  const state = await settleWeeklyContestIfDue(false);
  if (args.applyMode === 'next') {
    state.nextOverrideFishId = chosen.id;
    await saveWeeklyState(state);
  } else {
    const { weekKey, weekStartsAt, weekEndsAt } = chinaNowParts();
    // Clear current week's entries if switching target fish mid-week so weights match the new target fish
    await db.execute(sql`DELETE FROM trophy_weekly_entries WHERE week_key = ${weekKey}`);
    state.current = {
      weekKey,
      fishId: chosen.id,
      fishName: chosen.name,
      biomeId: chosen.biomeId,
      biomeName: chosen.biomeName,
      rarity: chosen.rarity,
      startsAt: weekStartsAt,
      endsAt: weekEndsAt,
      settled: false,
    };
    await saveWeeklyState(state);
  }
  return getAdminTrophyFishState();
}

export async function tickTrophyFishWeekly() {
  try {
    await settleWeeklyContestIfDue(false);
  } catch (err) {
    console.error('[trophy-fish] tickTrophyFishWeekly error:', err);
  }
}
