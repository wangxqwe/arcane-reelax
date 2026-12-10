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

export const GOLDEN_TIDE_CONFIG_KEY = 'golden-tide:config';
export const GOLDEN_TIDE_STATE_KEY = 'golden-tide:state';
export const GOLDEN_TIDE_ELIGIBILITY_GOLD = 1_000_000;

export interface GoldenTidePoolCounts {
  arcaneFish: number;
  exoticFish: number;
  arcaneGuidance: number;
  arcaneChest: number;
  giftBox: number;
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
  targetGold: 80_000_000,
  durationMinutes: 15,
  minContributionGold: 1,
  triggerChancePerCast: 0.08,
  pool: {
    arcaneFish: 2,
    exoticFish: 10,
    arcaneGuidance: 1,
    arcaneChest: 3,
    giftBox: 5,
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
  status: 'charging' | 'active';
  targetGold: number;
  progressGold: number;
  createdAt: string;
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
}

export function sumPool(pool: GoldenTidePoolCounts): number {
  return Math.max(0, Number(pool.arcaneFish || 0))
    + Math.max(0, Number(pool.exoticFish || 0))
    + Math.max(0, Number(pool.arcaneGuidance || 0))
    + Math.max(0, Number(pool.arcaneChest || 0))
    + Math.max(0, Number(pool.giftBox || 0));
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
    },
  };
}

/**
 * Weighted random pick of 1 remaining slot from the limited Golden Tide pool.
 */
export function pickWeightedPoolSlot(
  remaining: GoldenTidePoolCounts,
  rng: () => number = Math.random,
): keyof GoldenTidePoolCounts | null {
  const entries: Array<[keyof GoldenTidePoolCounts, number]> = [
    ['arcaneFish', Math.max(0, Math.floor(remaining.arcaneFish))],
    ['exoticFish', Math.max(0, Math.floor(remaining.exoticFish))],
    ['arcaneGuidance', Math.max(0, Math.floor(remaining.arcaneGuidance))],
    ['arcaneChest', Math.max(0, Math.floor(remaining.arcaneChest))],
    ['giftBox', Math.max(0, Math.floor(remaining.giftBox))],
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

/**
 * Pure helper computing guaranteed contributor rewards when a Golden Tide erupts:
 * - Rank #1: 3 stackable Lighthouse free draw chances
 * - Rank #2-#3: arcane_gear_chest x1 + furnace_carbon x10
 * - Every contributor with gold >= 3,000,000: relics +300 + fragments +50
 */
export function computeGuaranteedContributorRewards(
  contributors: GoldenTideContributor[],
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
  relics: number;
  fragments: number;
  summary: string;
}> {
  const sorted = [...contributors].sort((a, b) => b.gold - a.gold || a.lastAt.localeCompare(b.lastAt));
  return sorted.map((c, idx) => {
    const rank = idx + 1;
    let lighthouseFreeDraws = 0;
    let arcaneGuidance = 0;
    let furnaceCarbon = 0;
    let arcaneChest = 0;
    let relics = 0;
    let fragments = 0;
    const parts: string[] = [];

    if (rank === 1) {
      lighthouseFreeDraws += 3;
      furnaceCarbon += 20;
      parts.push('第1名：灯塔免费抽奖机会×3（可累计）、炉岩碳×20');
    } else if (rank === 2 || rank === 3) {
      arcaneChest += 1;
      furnaceCarbon += 10;
      parts.push(`第${rank}名：奥术宝箱×1、炉岩碳×10`);
    }
    if (c.gold >= 3_000_000) {
      relics += 300;
      fragments += 50;
      parts.push('满300万保底：遗物×300、奥秘碎片×50');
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

export function invalidateGoldenTideCache() {
  activeCache = null;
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
  return { roundsByBiome: {}, history: [] };
}

export function findActiveGoldenTideRound(state: GoldenTideState): GoldenTideRound | null {
  for (const round of Object.values(state.roundsByBiome)) {
    if (round.status === 'active') return round;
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
    contributionLogs: [...(round.contributionLogs ?? [])].slice(0, 100),
  };
}

function archiveRound(state: GoldenTideState, round: GoldenTideRound, now: Date, endReason: GoldenTideHistoryEntry['endReason']) {
  state.history.unshift(buildHistoryEntry(round, now, endReason));
  if (state.history.length > 20) state.history = state.history.slice(0, 20);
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

export async function getGoldenTideOverview(playerId?: string | null) {
  const now = new Date();
  const [config, state, biomes] = await Promise.all([
    loadGoldenTideConfig(),
    loadStateRaw(),
    db.select({ id: schema.biomes.id, name: schema.biomes.name, requiredLevel: schema.biomes.requiredLevel, orderIndex: schema.biomes.orderIndex })
      .from(schema.biomes),
  ]);
  const pruned = pruneExpiredRounds(state, now);
  if (pruned) {
    await saveStateRaw(state).catch(() => {});
  }
  const sortedBiomes = [...biomes].sort((a, b) => a.orderIndex - b.orderIndex);
  const rounds = Object.values(state.roundsByBiome).map((r) => {
    const sortedContribs = Object.values(r.contributors).sort((a, b) => b.gold - a.gold || a.lastAt.localeCompare(b.lastAt));
    const myContrib = playerId ? r.contributors[playerId] : undefined;
    return {
      ...r,
      contributionLogs: Array.isArray(r.contributionLogs) ? r.contributionLogs : [],
      claims: Array.isArray(r.claims) ? r.claims : [],
      guaranteedPayouts: Array.isArray(r.guaranteedPayouts) ? r.guaranteedPayouts : [],
      remainingTotal: sumPool(r.remainingPool),
      initialTotal: sumPool(r.initialPool),
      leaderboard: sortedContribs.slice(0, 50).map((c, idx) => ({
        rank: idx + 1,
        publicId: c.publicId,
        nickname: c.nickname,
        gold: c.gold,
        isMe: playerId ? c.playerId === playerId : false,
      })),
      contributorCount: sortedContribs.length,
      myContributionGold: myContrib?.gold ?? 0,
      isEligible: Boolean(myContrib && myContrib.gold >= GOLDEN_TIDE_ELIGIBILITY_GOLD),
    };
  });
  return {
    config,
    activeTides: rounds.filter((r) => r.status === 'active'),
    chargingRounds: rounds.filter((r) => r.status === 'charging').sort((a, b) => b.progressGold - a.progressGold),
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
    await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtext(${GOLDEN_TIDE_STATE_KEY})::bigint)`);
    const now = new Date();
    const state = await loadStateRaw(tx);
    pruneExpiredRounds(state, now);

    const activeRound = findActiveGoldenTideRound(state);
    if (activeRound) {
      throw new AppError(
        'TIDE_ALREADY_ACTIVE',
        activeRound.biomeId === biomeId
          ? `【${activeRound.biomeName}】当前正在千金引潮中，请直接前往该地图抢钓！`
          : `当前【${activeRound.biomeName}】的千金引潮正在进行中，需等待本轮结束后才可开启下一轮！`,
      );
    }

    let round = state.roundsByBiome[biomeId];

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
        progressGold: 0,
        createdAt: now.toISOString(),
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

    let erupted = false;
    if (round.progressGold >= round.targetGold) {
      erupted = true;
      round.status = 'active';
      round.startedAt = now.toISOString();
      round.endsAt = new Date(now.getTime() + config.durationMinutes * 60_000).toISOString();
      round.initialPool = { ...config.pool };
      round.remainingPool = { ...config.pool };

      // Immediately settle guaranteed contributor rewards
      const payouts = computeGuaranteedContributorRewards(Object.values(round.contributors));
      round.guaranteedPayouts = payouts.map((p) => ({
        playerId: p.playerId,
        publicId: p.publicId,
        nickname: p.nickname,
        rank: p.rank,
        gold: p.gold,
        summary: p.summary,
      }));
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

    await saveStateRaw(state, tx);
    return {
      success: true,
      erupted,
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

  // Roll how many hits occur across the batch (cap to 3 per batch to keep pool lively)
  let hits = 0;
  const rolls = Math.min(params.castCount, 50);
  for (let i = 0; i < rolls && hits < 3; i += 1) {
    if (Math.random() < cache.config.triggerChancePerCast) hits += 1;
  }
  if (hits === 0) return [];

  await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtext(${GOLDEN_TIDE_STATE_KEY})::bigint)`);
  const state = await loadStateRaw(tx);
  const pruned = pruneExpiredRounds(state, now);
  const round = state.roundsByBiome[params.biomeId];
  const contrib = round?.contributors[params.playerId];
  if (!round || round.status !== 'active' || !contrib || contrib.gold < GOLDEN_TIDE_ELIGIBILITY_GOLD) {
    if (pruned) await saveStateRaw(state, tx);
    return [];
  }
  const biomeFish = await tx.select().from(schema.fish).where(eq(schema.fish.biomeId, params.biomeId));
  const arcaneFishList = biomeFish.filter((f: any) => f.rarity === 'arcane');
  const exoticFishList = biomeFish.filter((f: any) => f.rarity === 'exotic');

  const claims: GoldenTideClaim[] = [];
  for (let h = 0; h < hits; h += 1) {
    const slot = pickWeightedPoolSlot(round.remainingPool);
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
        kind: 'rare_catch',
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
        kind: 'rare_catch',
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
        kind: ARCANE_GUIDANCE_NOTIFICATION_KIND,
        playerId: params.playerId,
        fishId: null,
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
    } else {
      rewardLabel = '遗物碎片礼盒 ×1';
      await addPlayerItemTx(tx, params.playerId, 'relic_fragment_gift_box', 1);
      await tx.insert(schema.globalNotifications).values({
        kind: 'arcane_surge_gift_box',
        playerId: params.playerId,
        fishId: null,
        quantity: 1,
        startsAt: now,
        endsAt: new Date(now.getTime() + 60_000),
      });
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
