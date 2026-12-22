// The GM's public ID stays fixed across nickname and equipped-title changes.
const GM_PUBLIC_ID = 10433;

export function computeBotBenchmark(
  candidates: readonly { publicId: number; level: number; round: number | null; totalCasts: number }[],
) {
  // Filter once, before both the level percentiles and round/level caps.
  const realPlayers = candidates
    .filter(r => r.publicId !== GM_PUBLIC_ID && r.totalCasts > 0 && r.level < 50_000)
    .map(r => ({ level: r.level, round: Math.max(0, r.round ?? 0) }));
  const realLevels = realPlayers
    .map(r => r.level)
    .sort((a, b) => a - b);

  if (!realLevels.length) {
    return { realPlayers, anchorLevel: 1, medianLevel: 1, topLevel: 1, maxBotLevel: 1 };
  }
  const pct = (p: number) => realLevels[Math.min(realLevels.length - 1, Math.floor((realLevels.length - 1) * p))]!;
  const medianLevel = pct(0.5);
  const p75 = pct(0.75);
  const topLevel = realLevels[realLevels.length - 1]!;
  const maxBotLevel = Math.max(1, Math.floor(topLevel * 0.85));
  const anchorLevel = Math.max(1, Math.min(maxBotLevel, Math.round(medianLevel * 0.50 + p75 * 0.50)));
  return { realPlayers, anchorLevel, medianLevel, topLevel, maxBotLevel };
}

interface BotGrowthProfile {
  code: string;
  tierFactor: number;
  currentRound: number;
}

/**
 * Sample the real players' round distribution at evenly spaced percentiles.
 * Stable tiers keep the same bots in the lead across restarts. A new cohort
 * of beginners must never undo a round a bot has already reached.
 */
export function planBotGrowth(
  bots: readonly BotGrowthProfile[],
  players: readonly { level: number; round: number }[],
  anchorLevel: number,
  maxBotLevel: number,
) {
  const ranked = [...bots].sort((a, b) => a.tierFactor - b.tierFactor || a.code.localeCompare(b.code));
  const rounds = players.map(p => p.round).sort((a, b) => a - b);
  const topByRound = new Map<number, number>();
  for (const { level, round } of players) {
    topByRound.set(round, Math.max(topByRound.get(round) ?? 0, level));
  }

  const targets = new Map<string, { round: number; level: number }>();
  for (const [index, bot] of ranked.entries()) {
    const sample = Math.floor((index + 0.5) * rounds.length / ranked.length);
    const round = Math.max(bot.currentRound, rounds[sample] ?? 0);
    // Apply the existing 85% ceiling within the new round as well: a player
    // who just reset to Lv.1 should not immediately be passed by their bots.
    const top = topByRound.get(round);
    const cap = top === undefined ? maxBotLevel : Math.max(1, Math.floor(top * 0.85));
    const level = Math.max(1, Math.min(maxBotLevel, cap, Math.round(anchorLevel * bot.tierFactor)));
    targets.set(bot.code, { round, level });
  }
  return targets;
}

export interface BotBaitCandidate {
  id: string;
  tier?: string | null;
  orderIndex: number;
  minRarityIndex?: number | null;
}

export function isTopTierOrNoCommonBait(bait: BotBaitCandidate): boolean {
  return Number(bait.minRarityIndex ?? 0) > 0 || bait.id === 'bait_supreme' || bait.tier === 'supreme';
}

export function pickBotBaitForLevel<T extends BotBaitCandidate>(
  level: number,
  allBaits: T[],
  options?: { allowTopTier?: boolean },
): T | null {
  const sorted = [...allBaits].sort((a, b) => a.orderIndex - b.orderIndex);
  if (!sorted.length) return null;

  const allowTopTier = options?.allowTopTier ?? false;
  let pool = sorted;
  if (!allowTopTier) {
    const commonAllowed = sorted.filter((b) => !isTopTierOrNoCommonBait(b));
    if (commonAllowed.length > 0) {
      pool = commonAllowed;
    }
  }

  if (level >= 1500) return pool[Math.min(pool.length - 1, 5)] ?? pool[pool.length - 1] ?? null;
  if (level >= 800) return pool[Math.min(pool.length - 1, 4)] ?? pool[pool.length - 1] ?? null;
  if (level >= 350) return pool[Math.min(pool.length - 1, 3)] ?? pool[pool.length - 1] ?? null;
  if (level >= 120) return pool[Math.min(pool.length - 1, 2)] ?? pool[pool.length - 1] ?? null;
  return pool[Math.min(pool.length - 1, 1)] ?? pool[0] ?? null;
}

/**
 * Ensures every biome in `targetBiomeIds` has enough eligible bots (at least ceil(bots / biomes))
 * by granting scarce high-level biomes to the highest-tier bots.
 */
export function ensureAllBiomesHaveBotCoverage(
  bots: Array<{ botId: string; tierFactor: number; unlockedBiomeIds: string[] }>,
  targetBiomeIds: string[],
): Map<string, string[]> {
  const unlockedByBot = new Map<string, Set<string>>();
  for (const bot of bots) {
    unlockedByBot.set(bot.botId, new Set(bot.unlockedBiomeIds.filter(Boolean)));
  }

  if (bots.length > 0 && targetBiomeIds.length > 0) {
    const minEligible = Math.max(1, Math.ceil(bots.length / targetBiomeIds.length));
    const sortedByTierDesc = [...bots].sort(
      (a, b) => b.tierFactor - a.tierFactor || a.botId.localeCompare(b.botId),
    );
    const extraGrantedCount = new Map<string, number>();

    for (const biomeId of targetBiomeIds) {
      let count = 0;
      for (const set of unlockedByBot.values()) {
        if (set.has(biomeId)) count += 1;
      }
      if (count >= minEligible) continue;
      // Prefer bots with fewer total unlocked biomes among the upper tiers,
      // or rotate across high-tier bots so multiple scarce biomes don't all pile onto the same 24 bots.
      const candidates = [...sortedByTierDesc].sort((a, b) => {
        const extraA = extraGrantedCount.get(a.botId) ?? 0;
        const extraB = extraGrantedCount.get(b.botId) ?? 0;
        if (extraA !== extraB) return extraA - extraB;
        return b.tierFactor - a.tierFactor || a.botId.localeCompare(b.botId);
      });
      for (const bot of candidates) {
        if (count >= minEligible) break;
        const set = unlockedByBot.get(bot.botId)!;
        if (!set.has(biomeId)) {
          set.add(biomeId);
          extraGrantedCount.set(bot.botId, (extraGrantedCount.get(bot.botId) ?? 0) + 1);
          count += 1;
        }
      }
    }
  }

  const out = new Map<string, string[]>();
  for (const [botId, set] of unlockedByBot) {
    out.set(botId, [...set]);
  }
  return out;
}

export function assignBalancedBotBiomes(
  bots: Array<{ botId: string; unlockedBiomeIds: string[] }>,
  biomeOrder: string[],
): Map<string, string> {
  const orderRank = new Map(biomeOrder.map((id, i) => [id, i]));
  const eligibleCountByBiome = new Map<string, number>();

  const normalizedBots = bots.map((bot) => {
    const deduped = Array.from(new Set(bot.unlockedBiomeIds.filter(Boolean)));
    deduped.sort((a, b) => {
      const ra = orderRank.get(a);
      const rb = orderRank.get(b);
      if (ra !== undefined && rb !== undefined) return ra - rb;
      if (ra !== undefined) return -1;
      if (rb !== undefined) return 1;
      return a.localeCompare(b);
    });
    const unlocked = deduped.length > 0 ? deduped : ['b_001'];
    for (const biomeId of unlocked) {
      eligibleCountByBiome.set(biomeId, (eligibleCountByBiome.get(biomeId) ?? 0) + 1);
    }
    return { botId: bot.botId, unlocked };
  });

  normalizedBots.sort((a, b) => a.unlocked.length - b.unlocked.length || a.botId.localeCompare(b.botId));

  const assignedCount = new Map<string, number>();
  const result = new Map<string, string>();

  for (const bot of normalizedBots) {
    let chosen = bot.unlocked[0]!;
    for (let i = 1; i < bot.unlocked.length; i++) {
      const candidate = bot.unlocked[i]!;
      const candCount = assignedCount.get(candidate) ?? 0;
      const chosenCount = assignedCount.get(chosen) ?? 0;
      if (candCount !== chosenCount) {
        if (candCount < chosenCount) chosen = candidate;
        continue;
      }

      const candEligible = eligibleCountByBiome.get(candidate) ?? 0;
      const chosenEligible = eligibleCountByBiome.get(chosen) ?? 0;
      if (candEligible !== chosenEligible) {
        if (candEligible < chosenEligible) chosen = candidate;
        continue;
      }

      const candRank = orderRank.get(candidate) ?? -1;
      const chosenRank = orderRank.get(chosen) ?? -1;
      if (candRank !== chosenRank) {
        if (candRank > chosenRank) chosen = candidate;
        continue;
      }

      if (candidate.localeCompare(chosen) < 0) {
        chosen = candidate;
      }
    }

    result.set(bot.botId, chosen);
    assignedCount.set(chosen, (assignedCount.get(chosen) ?? 0) + 1);
  }

  return result;
}

function stableHashCode(input: string): number {
  let hash = 0;
  for (let i = 0; i < input.length; i++) {
    hash = ((hash << 5) - hash + input.charCodeAt(i)) | 0;
  }
  return Math.abs(hash);
}

export function resolveBotTickTarget<T extends BotBaitCandidate>(args: {
  botCode: string;
  playerLevel: number;
  unlockedBiomeIds: Set<string>;
  orderedBiomeIds: string[];
  homeBiomeId?: string | null;
  guildTournamentBiomeId?: string | null;
  personalTournamentBiomeId?: string | null;
  allBaits: T[];
}): { targetBiomeId: string; isInTournament: boolean; bait: T | null } {
  const {
    botCode,
    playerLevel,
    unlockedBiomeIds,
    orderedBiomeIds,
    homeBiomeId,
    guildTournamentBiomeId,
    personalTournamentBiomeId,
    allBaits,
  } = args;

  if (guildTournamentBiomeId && unlockedBiomeIds.has(guildTournamentBiomeId)) {
    return {
      targetBiomeId: guildTournamentBiomeId,
      isInTournament: true,
      bait: pickBotBaitForLevel(playerLevel, allBaits, { allowTopTier: true }),
    };
  }

  if (personalTournamentBiomeId && unlockedBiomeIds.has(personalTournamentBiomeId)) {
    return {
      targetBiomeId: personalTournamentBiomeId,
      isInTournament: true,
      bait: pickBotBaitForLevel(playerLevel, allBaits, { allowTopTier: true }),
    };
  }

  let targetBiomeId = homeBiomeId && unlockedBiomeIds.has(homeBiomeId) ? homeBiomeId : '';
  if (!targetBiomeId) {
    const unlockedOrdered = orderedBiomeIds.filter((id) => unlockedBiomeIds.has(id));
    if (unlockedOrdered.length > 0) {
      targetBiomeId = unlockedOrdered[stableHashCode(botCode) % unlockedOrdered.length]!;
    } else {
      targetBiomeId = 'b_001';
    }
  }

  return {
    targetBiomeId,
    isInTournament: false,
    bait: pickBotBaitForLevel(playerLevel, allBaits, { allowTopTier: false }),
  };
}
