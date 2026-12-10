import { describe, expect, it } from 'vitest';
import {
  buildHistoryEntry,
  computeGuaranteedContributorRewards,
  DEFAULT_GOLDEN_TIDE_CONFIG,
  findActiveGoldenTideRound,
  normalizeGoldenTideConfig,
  pickWeightedPoolSlot,
  sumPool,
  type GoldenTideRound,
  type GoldenTideState,
} from './goldenTide.js';

describe('goldenTide', () => {
  it('normalizes config with safe defaults and bounds', () => {
    const def = normalizeGoldenTideConfig(undefined);
    expect(def).toEqual(DEFAULT_GOLDEN_TIDE_CONFIG);
    expect(sumPool(def.pool)).toBe(21);

    const custom = normalizeGoldenTideConfig({
      enabled: false,
      targetGold: 50_000_000,
      durationMinutes: 20,
      minContributionGold: 200_000,
      triggerChancePerCast: 0.1,
      pool: { arcaneFish: 3, exoticFish: 12, arcaneGuidance: 2, arcaneChest: 4, giftBox: 6 },
    });
    expect(custom.enabled).toBe(false);
    expect(custom.targetGold).toBe(50_000_000);
    expect(sumPool(custom.pool)).toBe(27);
  });

  it('picks weighted slots from remaining pool and returns null when empty', () => {
    expect(pickWeightedPoolSlot({ arcaneFish: 0, exoticFish: 0, arcaneGuidance: 0, arcaneChest: 0, giftBox: 0 })).toBeNull();
    expect(pickWeightedPoolSlot({ arcaneFish: 0, exoticFish: 0, arcaneGuidance: 1, arcaneChest: 0, giftBox: 0 }, () => 0.5)).toBe('arcaneGuidance');
    expect(pickWeightedPoolSlot({ arcaneFish: 2, exoticFish: 0, arcaneGuidance: 0, arcaneChest: 0, giftBox: 2 }, () => 0.25)).toBe('arcaneFish');
    expect(pickWeightedPoolSlot({ arcaneFish: 2, exoticFish: 0, arcaneGuidance: 0, arcaneChest: 0, giftBox: 2 }, () => 0.75)).toBe('giftBox');
  });

  it('computes guaranteed contributor rewards for rank 1, rank 2-3, and >= 3M contributors', () => {
    const payouts = computeGuaranteedContributorRewards([
      { playerId: 'p1', publicId: 1, nickname: 'A', gold: 35_000_000, lastAt: '2026-12-09T01:00:00Z' },
      { playerId: 'p2', publicId: 2, nickname: 'B', gold: 25_000_000, lastAt: '2026-12-09T01:01:00Z' },
      { playerId: 'p3', publicId: 3, nickname: 'C', gold: 15_000_000, lastAt: '2026-12-09T01:02:00Z' },
      { playerId: 'p4', publicId: 4, nickname: 'D', gold: 2_000_000, lastAt: '2026-12-09T01:03:00Z' },
    ]);
    expect(payouts[0]).toMatchObject({ rank: 1, lighthouseFreeDraws: 3, arcaneGuidance: 0, furnaceCarbon: 20, relics: 300, fragments: 50 });
    expect(payouts[1]).toMatchObject({ rank: 2, lighthouseFreeDraws: 0, arcaneChest: 1, furnaceCarbon: 10, relics: 300, fragments: 50 });
    expect(payouts[2]).toMatchObject({ rank: 3, lighthouseFreeDraws: 0, arcaneChest: 1, furnaceCarbon: 10, relics: 300, fragments: 50 });
    expect(payouts[3]).toMatchObject({ rank: 4, lighthouseFreeDraws: 0, arcaneGuidance: 0, arcaneChest: 0, relics: 0, fragments: 0 });
  });

  it('detects active round globally and preserves per-round rewards & contributions in history', () => {
    const activeRound: GoldenTideRound = {
      id: 'r1',
      biomeId: 'b_012',
      biomeName: '熔潮环礁',
      status: 'active',
      targetGold: 80_000_000,
      progressGold: 80_000_000,
      createdAt: '2026-12-09T04:00:00Z',
      startedAt: '2026-12-09T04:05:00Z',
      endsAt: '2026-12-09T04:20:00Z',
      initialPool: { ...DEFAULT_GOLDEN_TIDE_CONFIG.pool },
      remainingPool: { ...DEFAULT_GOLDEN_TIDE_CONFIG.pool, arcaneFish: 1 },
      contributors: {
        p1: { playerId: 'p1', publicId: 101, nickname: '钓神', gold: 50_000_000, lastAt: '2026-12-09T04:04:00Z' },
        p2: { playerId: 'p2', publicId: 102, nickname: '撒金王', gold: 30_000_000, lastAt: '2026-12-09T04:05:00Z' },
      },
      contributionLogs: [
        { id: 'l2', playerId: 'p2', publicId: 102, nickname: '撒金王', amount: 30_000_000, createdAt: '2026-12-09T04:05:00Z' },
        { id: 'l1', playerId: 'p1', publicId: 101, nickname: '钓神', amount: 50_000_000, createdAt: '2026-12-09T04:04:00Z' },
      ],
      claims: [
        { id: 'c1', playerId: 'p1', publicId: 101, nickname: '钓神', rewardKind: 'arcaneFish', rewardLabel: '奥秘鱼·炎核龙', fishId: 'f1', claimedAt: '2026-12-09T04:06:00Z' },
      ],
      guaranteedPayouts: [
        { playerId: 'p1', publicId: 101, nickname: '钓神', rank: 1, gold: 50_000_000, summary: '第1名：奥秘指引×1、炉岩碳×20；满300万保底：遗物×300、奥秘碎片×50' },
      ],
    };
    const state: GoldenTideState = {
      roundsByBiome: { b_012: activeRound },
      history: [],
    };
    expect(findActiveGoldenTideRound(state)?.id).toBe('r1');
    expect(findActiveGoldenTideRound({ roundsByBiome: {}, history: [] })).toBeNull();

    const hist = buildHistoryEntry(activeRound, new Date('2026-12-09T04:20:00Z'), 'expired');
    expect(hist.claimedCount).toBe(1);
    expect(hist.claims).toHaveLength(1);
    expect(hist.guaranteedPayouts).toHaveLength(1);
    expect(hist.contributors).toHaveLength(2);
    expect(hist.contributionLogs).toHaveLength(2);
    expect(hist.topContributor?.nickname).toBe('钓神');
  });
});
