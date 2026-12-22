import { describe, expect, it } from 'vitest';
import { fishRarityProbabilities } from '../config/fishingProbability.js';
import {
  assignBalancedBotBiomes,
  computeBotBenchmark,
  ensureAllBiomesHaveBotCoverage,
  isTopTierOrNoCommonBait,
  pickBotBaitForLevel,
  planBotGrowth,
  resolveBotTickTarget,
} from './botStrategy.js';

const LIVE_BAITS = [
  { id: 'bait_basic', tier: 'basic', orderIndex: 0, minRarityIndex: 0, maxRarityIndex: 1, luck: 0, fishRarityMultipliers: {} },
  { id: 'bait_low', tier: 'low', orderIndex: 1, minRarityIndex: 0, maxRarityIndex: 4, luck: 0, fishRarityMultipliers: {} },
  { id: 'bait_medium', tier: 'medium', orderIndex: 2, minRarityIndex: 0, maxRarityIndex: 8, luck: 250, fishRarityMultipliers: {} },
  { id: 'bait_high', tier: 'high', orderIndex: 3, minRarityIndex: 0, maxRarityIndex: 8, luck: 500, fishRarityMultipliers: { arcane: 1.25, exotic: 1.25, mythic: 1.25 } },
  { id: 'bait_supreme', tier: 'supreme', orderIndex: 4, minRarityIndex: 1, maxRarityIndex: 8, luck: 1000, fishRarityMultipliers: { arcane: 1.5, exotic: 1.5, mythic: 1.5 } },
];

const BIOME_ORDER = [
  'b_001', 'b_002', 'b_003', 'b_004', 'b_005', 'b_006', 'b_007', 'b_008',
  'b_009', 'b_010', 'b_011', 'b_012', 'b_013', 'b_014', 'b_015', 'b_016', 'b_017',
];

describe('botStrategy', () => {
  it('never picks top-tier/no-common bait when allowTopTier is false and keeps common fish probability positive', () => {
    for (const lv of [1, 50, 120, 350, 800, 1500, 5000, 15000]) {
      const bait = pickBotBaitForLevel(lv, LIVE_BAITS, { allowTopTier: false });
      expect(bait).not.toBeNull();
      expect(bait!.id).not.toBe('bait_supreme');
      expect(isTopTierOrNoCommonBait(bait!)).toBe(false);
      expect(bait!.minRarityIndex).toBe(0);

      const probs = fishRarityProbabilities({
        minRarityIndex: bait!.minRarityIndex,
        maxRarityIndex: bait!.maxRarityIndex,
        selectedLuck: 8000,
        baitLuck: bait!.luck,
        baitMultipliers: bait!.fishRarityMultipliers,
      });
      const commonProb = probs.find((p) => p.rarity === 'common')?.probability ?? 0;
      expect(commonProb).toBeGreaterThan(0.15);
    }
  });

  it('picks bait_supreme for level >= 800 when allowTopTier is true', () => {
    expect(pickBotBaitForLevel(500, LIVE_BAITS, { allowTopTier: true })?.id).toBe('bait_high');
    expect(pickBotBaitForLevel(800, LIVE_BAITS, { allowTopTier: true })?.id).toBe('bait_supreme');
    expect(pickBotBaitForLevel(5000, LIVE_BAITS, { allowTopTier: true })?.id).toBe('bait_supreme');
  });

  it('balances 400 bots evenly across 14 live unlocked biomes (28-29 per biome)', () => {
    const live14 = ['b_001', 'b_002', 'b_003', 'b_004', 'b_005', 'b_006', 'b_007', 'b_008', 'b_009', 'b_010', 'b_011', 'b_012', 'b_016', 'b_017'];
    const tierCounts: Array<{ ubCnt: number; bots: number }> = [
      { ubCnt: 3, bots: 26 },
      { ubCnt: 4, bots: 28 },
      { ubCnt: 5, bots: 22 },
      { ubCnt: 6, bots: 32 },
      { ubCnt: 7, bots: 28 },
      { ubCnt: 8, bots: 20 },
      { ubCnt: 9, bots: 24 },
      { ubCnt: 10, bots: 38 },
      { ubCnt: 11, bots: 78 },
      { ubCnt: 12, bots: 36 },
      { ubCnt: 13, bots: 27 },
      { ubCnt: 14, bots: 41 },
    ];

    const inputs: Array<{ botId: string; unlockedBiomeIds: string[] }> = [];
    let idx = 1;
    for (const tier of tierCounts) {
      for (let i = 0; i < tier.bots; i++) {
        inputs.push({
          botId: `bot${String(idx++).padStart(2, '0')}`,
          unlockedBiomeIds: live14.slice(0, tier.ubCnt),
        });
      }
    }

    const assigned = assignBalancedBotBiomes(inputs, BIOME_ORDER);
    expect(assigned.size).toBe(400);

    const counts = new Map<string, number>();
    for (const inp of inputs) {
      const biomeId = assigned.get(inp.botId)!;
      expect(inp.unlockedBiomeIds).toContain(biomeId);
      counts.set(biomeId, (counts.get(biomeId) ?? 0) + 1);
    }

    expect(counts.size).toBe(14);
    const values = [...counts.values()];
    expect(Math.min(...values)).toBe(28);
    expect(Math.max(...values)).toBe(29);
  });

  it('prioritizes scarce biomes with fewer eligible bots before balancing common ones', () => {
    const bots = Array.from({ length: 50 }, (_, i) => ({
      botId: `bot${i + 1}`,
      unlockedBiomeIds: i < 10 ? ['b_001', 'b_002', 'b_013'] : ['b_001', 'b_002'],
    }));
    const assigned = assignBalancedBotBiomes(bots, BIOME_ORDER);
    const counts = new Map<string, number>();
    for (const biomeId of assigned.values()) {
      counts.set(biomeId, (counts.get(biomeId) ?? 0) + 1);
    }
    expect(counts.get('b_013')).toBe(10);
    expect(counts.get('b_001')).toBe(20);
    expect(counts.get('b_002')).toBe(20);
  });

  it('uses tournament biome + top bait during tournament, and homeBiome + non-top bait otherwise', () => {
    const unlocked = new Set(['b_001', 'b_002', 'b_003', 'b_004']);

    const inTourney = resolveBotTickTarget({
      botCode: 'bot01',
      playerLevel: 2000,
      unlockedBiomeIds: unlocked,
      orderedBiomeIds: BIOME_ORDER,
      homeBiomeId: 'b_002',
      guildTournamentBiomeId: 'b_004',
      personalTournamentBiomeId: 'b_003',
      allBaits: LIVE_BAITS,
    });
    expect(inTourney.isInTournament).toBe(true);
    expect(inTourney.targetBiomeId).toBe('b_004');
    expect(inTourney.bait?.id).toBe('bait_supreme');

    const nonTourney = resolveBotTickTarget({
      botCode: 'bot01',
      playerLevel: 2000,
      unlockedBiomeIds: unlocked,
      orderedBiomeIds: BIOME_ORDER,
      homeBiomeId: 'b_002',
      guildTournamentBiomeId: null,
      personalTournamentBiomeId: null,
      allBaits: LIVE_BAITS,
    });
    expect(nonTourney.isInTournament).toBe(false);
    expect(nonTourney.targetBiomeId).toBe('b_002');
    expect(nonTourney.bait?.id).toBe('bait_high');
  });

  it('guarantees coverage for high-level biomes (b_014, b_015) even when bot levels are below requiredLevel', () => {
    // 400 bots initially only have b_001..b_013, b_016, b_017 (0 bots have b_014 or b_015)
    const initialBiomes = BIOME_ORDER.filter((id) => id !== 'b_014' && id !== 'b_015');
    const bots = Array.from({ length: 400 }, (_, i) => ({
      botId: `bot${String(i + 1).padStart(3, '0')}`,
      tierFactor: Number((0.05 + (i / 400) * 0.85).toFixed(3)),
      unlockedBiomeIds: initialBiomes.slice(0, Math.max(1, Math.min(initialBiomes.length, 3 + (i % 13)))),
    }));

    const coveredMap = ensureAllBiomesHaveBotCoverage(bots, BIOME_ORDER);
    const assigned = assignBalancedBotBiomes(
      bots.map((b) => ({ botId: b.botId, unlockedBiomeIds: coveredMap.get(b.botId) ?? [] })),
      BIOME_ORDER,
    );

    const counts = new Map<string, number>();
    for (const biomeId of assigned.values()) {
      counts.set(biomeId, (counts.get(biomeId) ?? 0) + 1);
    }

    for (const biomeId of BIOME_ORDER) {
      expect(counts.get(biomeId) ?? 0).toBeGreaterThanOrEqual(20);
    }
  });
});

describe('computeBotBenchmark', () => {
  const players = Array.from({ length: 39 }, (_, i) => ({
    publicId: 11000 + i, level: (i + 1) * 400, round: i < 21 ? 0 : 1, totalCasts: 10,
  }));

  it('excludes the GM from all level and reincarnation inputs, even in an ordinary round', () => {
    const baseline = computeBotBenchmark(players);
    for (const round of [0, 1, 4]) {
      const gm = { publicId: 10433, level: 20000, round, totalCasts: 40000 };
      expect(computeBotBenchmark([...players, gm])).toEqual(baseline);
    }
    expect(baseline.topLevel).toBe(15600);
    expect(baseline.realPlayers).toHaveLength(39);
  });

  it('keeps ordinary high-level players and ignores the GM even when no regular player has cast', () => {
    const gm = { publicId: 10433, level: 12136, round: 4, totalCasts: 150 };
    const regular = { ...gm, publicId: 10434 };
    expect(computeBotBenchmark([gm, regular]).realPlayers).toEqual([{ level: 12136, round: 4 }]);
    expect(computeBotBenchmark([gm, { ...regular, totalCasts: 0 }])).toEqual({
      realPlayers: [], anchorLevel: 1, medianLevel: 1, topLevel: 1, maxBotLevel: 1,
    });
  });
});

describe('planBotGrowth', () => {
  const bots = Array.from({ length: 400 }, (_, i) => ({
    code: 'bot' + i, currentRound: 0, tierFactor: (i + 1) / 500,
  }));

  it('mirrors the sampled rounds, including gaps, with the highest tiers leading', () => {
    const players = Array.from({ length: 40 }, (_, i) => ({
      level: 20000, round: i < 21 ? 0 : i < 39 ? 1 : 4,
    }));
    const targets = planBotGrowth(bots, players, 12000, 17000);
    const rounds = [...targets.values()].map(t => t.round);
    expect(rounds.filter(r => r === 0)).toHaveLength(210);
    expect(rounds.filter(r => r === 1)).toHaveLength(180);
    expect(rounds.filter(r => r === 4)).toHaveLength(10);
    expect(targets.get('bot399')).toEqual({ round: 4, level: 9600 });
    expect(planBotGrowth([...bots].reverse(), [...players].reverse(), 12000, 17000)).toEqual(targets);
  });

  it('keeps a bot behind its own round leader after a reset', () => {
    const players = [{ round: 0, level: 20000 }, { round: 1, level: 5200 }, { round: 2, level: 1 }];
    const targets = planBotGrowth(bots.slice(-3), players, 16000, 17000);
    expect(targets.get('bot398')).toEqual({ round: 1, level: 4420 });
    expect(targets.get('bot399')).toEqual({ round: 2, level: 1 });
  });

  it('never loses completed rounds when more newcomers arrive or the sample is empty', () => {
    const veteran = { ...bots[0]!, currentRound: 3 };
    for (const players of [[], [{ level: 50, round: 0 }]]) {
      const targets = planBotGrowth([veteran, bots[1]!], players, 1, 1);
      expect(targets.get(veteran.code)).toEqual({ round: 3, level: 1 });
      expect(targets.get(bots[1]!.code)?.round).toBe(0);
    }
  });

  it('breaks equal tiers consistently and caps the original level target', () => {
    const group = ['b', 'a'].map(code => ({ code, tierFactor: 0.8, currentRound: 0 }));
    const players = [{ round: 0, level: 12000 }, { round: 1, level: 10000 }];
    const result = planBotGrowth(group, players, 5000, 3000);
    expect(result.get('a')).toEqual({ round: 0, level: 3000 });
    expect(result.get('b')).toEqual({ round: 1, level: 3000 });
  });
});
