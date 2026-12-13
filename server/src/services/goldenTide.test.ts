import { describe, expect, it } from 'vitest';
import {
  buildHistoryEntry,
  computeGuaranteedContributorRewards,
  DEFAULT_GOLDEN_TIDE_CONFIG,
  evaluateScheduledGoldenTideSlot,
  filterPoolForSpotAtTime,
  findActiveGoldenTideRound,
  getGoldenTideScheduleInfo,
  GOLDEN_TIDE_MAX_TOTAL_GOLD,
  normalizeGoldenTideConfig,
  pickWeightedPoolSlot,
  resolveArcanePriorityWeightMultiplier,
  resolveGoldenTidePoolTier,
  resolveGoldenTideSpotTier,
  resolvePersonalTier,
  sumPool,
  type GoldenTideRound,
  type GoldenTideState,
} from './goldenTide.js';

describe('goldenTide', () => {
  it('normalizes config with safe defaults and bounds', () => {
    const def = normalizeGoldenTideConfig(undefined);
    expect(def).toEqual(DEFAULT_GOLDEN_TIDE_CONFIG);
    expect(sumPool(def.pool)).toBe(57);

    const custom = normalizeGoldenTideConfig({
      enabled: false,
      targetGold: 50_000_000,
      durationMinutes: 20,
      minContributionGold: 200_000,
      triggerChancePerCast: 0.1,
      pool: { arcaneFish: 3, exoticFish: 12, arcaneGuidance: 2, arcaneChest: 4, giftBox: 6, mythicFish: 10, furnaceCarbon: 10, relicPack: 10 },
    });
    expect(custom.enabled).toBe(false);
    expect(custom.targetGold).toBe(50_000_000);
    expect(sumPool(custom.pool)).toBe(57);
  });

  it('picks weighted slots from remaining pool and returns null when empty', () => {
    const zero = { arcaneFish: 0, exoticFish: 0, arcaneGuidance: 0, arcaneChest: 0, giftBox: 0, mythicFish: 0, furnaceCarbon: 0, relicPack: 0 };
    expect(pickWeightedPoolSlot(zero)).toBeNull();
    expect(pickWeightedPoolSlot({ ...zero, arcaneGuidance: 1 }, () => 0.5)).toBe('arcaneGuidance');
    expect(pickWeightedPoolSlot({ ...zero, arcaneFish: 2, giftBox: 2 }, () => 0.25)).toBe('arcaneFish');
    expect(pickWeightedPoolSlot({ ...zero, arcaneFish: 2, giftBox: 2 }, () => 0.75)).toBe('giftBox');
    expect(pickWeightedPoolSlot({ ...zero, mythicFish: 5 }, () => 0.5)).toBe('mythicFish');
    // Priority weight boost during 0-5m (5x for prime) and 5-10m (2x for prime/secondary)
    expect(resolveArcanePriorityWeightMultiplier('prime', 60_000)).toBe(5);
    expect(resolveArcanePriorityWeightMultiplier('secondary', 60_000)).toBe(1);
    expect(resolveArcanePriorityWeightMultiplier('secondary', 6 * 60_000)).toBe(2);
    expect(resolveArcanePriorityWeightMultiplier('normal', 11 * 60_000)).toBe(1);
    // With 5x multiplier, 1 arcaneFish (weight 5) vs 5 giftBox (weight 5) -> 0.49 picks arcaneFish
    expect(pickWeightedPoolSlot({ ...zero, arcaneFish: 1, giftBox: 5 }, () => 0.49, 5)).toBe('arcaneFish');
  });

  it('computes tiered guaranteed contributor rewards for rank 1-5 and personal milestones (3M base preserved)', () => {
    // T1 (50M): 3M base personal tier unchanged + T1 rank rewards
    const t1 = computeGuaranteedContributorRewards([
      { playerId: 'p1', publicId: 1, nickname: 'A', gold: 10_000_000, lastAt: '2026-12-09T01:00:00Z' },
      { playerId: 'p2', publicId: 2, nickname: 'B', gold: 5_000_000, lastAt: '2026-12-09T01:01:00Z' },
      { playerId: 'p3', publicId: 3, nickname: 'C', gold: 3_000_000, lastAt: '2026-12-09T01:02:00Z' },
      { playerId: 'p4', publicId: 4, nickname: 'D', gold: 2_000_000, lastAt: '2026-12-09T01:03:00Z' },
    ], 1);
    expect(t1[0]).toMatchObject({ rank: 1, lighthouseFreeDraws: 3, arcaneGuidance: 0, furnaceCarbon: 30, relics: 900, fragments: 150 });
    expect(t1[1]).toMatchObject({ rank: 2, lighthouseFreeDraws: 0, arcaneChest: 1, furnaceCarbon: 15, relics: 300, fragments: 50 });
    expect(t1[2]).toMatchObject({ rank: 3, lighthouseFreeDraws: 0, arcaneChest: 1, furnaceCarbon: 15, relics: 300, fragments: 50 });
    expect(t1[3]).toMatchObject({ rank: 4, lighthouseFreeDraws: 1, furnaceCarbon: 5, giftBox: 0, relics: 0, fragments: 0 });

    // T5 (1B): scaled rank 1-5 + personal milestone stacking
    const t5 = computeGuaranteedContributorRewards([
      { playerId: 'p1', publicId: 1, nickname: 'Whale', gold: 250_000_000, lastAt: '2026-12-09T01:00:00Z' },
      { playerId: 'p2', publicId: 2, nickname: 'P2', gold: 90_000_000, lastAt: '2026-12-09T01:01:00Z' },
      { playerId: 'p3', publicId: 3, nickname: 'P3', gold: 35_000_000, lastAt: '2026-12-09T01:02:00Z' },
      { playerId: 'p4', publicId: 4, nickname: 'P4', gold: 12_000_000, lastAt: '2026-12-09T01:03:00Z' },
      { playerId: 'p5', publicId: 5, nickname: 'P5', gold: 3_000_000, lastAt: '2026-12-09T01:04:00Z' },
    ], 5);
    // Rank 1 (T5: 18 draws, 100 carbon, 3 guidance, 5 chest) + 200M personal (9000 relics, 1500 frag, 90 carbon, 4 chest, 6 draws, 1 guidance)
    expect(t5[0]).toMatchObject({
      rank: 1,
      lighthouseFreeDraws: 24,
      arcaneGuidance: 4,
      furnaceCarbon: 190,
      arcaneChest: 9,
      relics: 9000,
      fragments: 1500,
    });
    // Rank 5 (T5: 5 draws, 4 chest, 40 carbon) + 3M base personal (300 relics, 50 frag)
    expect(t5[4]).toMatchObject({
      rank: 5,
      lighthouseFreeDraws: 5,
      arcaneChest: 4,
      furnaceCarbon: 40,
      giftBox: 0,
      relics: 300,
      fragments: 50,
    });
  });

  it('resolves pool tiers up to 1B gold cap and personal tiers accurately', () => {
    expect(GOLDEN_TIDE_MAX_TOTAL_GOLD).toBe(1_000_000_000);
    expect(resolveGoldenTidePoolTier(50_000_000).level).toBe(1);
    expect(sumPool(resolveGoldenTidePoolTier(50_000_000).pool)).toBe(57);
    expect(resolveGoldenTidePoolTier(150_000_000).level).toBe(2);
    expect(sumPool(resolveGoldenTidePoolTier(150_000_000).pool)).toBe(114);
    expect(resolveGoldenTidePoolTier(350_000_000).level).toBe(3);
    expect(sumPool(resolveGoldenTidePoolTier(350_000_000).pool)).toBe(184);
    expect(resolveGoldenTidePoolTier(650_000_000).level).toBe(4);
    expect(sumPool(resolveGoldenTidePoolTier(650_000_000).pool)).toBe(270);
    expect(resolveGoldenTidePoolTier(1_000_000_000).level).toBe(5);
    expect(sumPool(resolveGoldenTidePoolTier(1_000_000_000).pool)).toBe(368);

    expect(resolvePersonalTier(2_999_999)).toBeNull();
    expect(resolvePersonalTier(3_000_000)?.relics).toBe(300);
    expect(resolvePersonalTier(10_000_000)?.relics).toBe(900);
    expect(resolvePersonalTier(200_000_000)?.arcaneGuidance).toBe(1);
  });

  it('computes fixed daily 12:00 and 19:00 Beijing schedule slots', () => {
    // 2026-12-11 10:00+08:00 = 02:00Z -> next is 今日 12:00
    const s1 = getGoldenTideScheduleInfo(new Date('2026-12-11T02:00:00Z'));
    expect(s1.nextSlotLabel).toBe('今日 12:00');
    expect(s1.nextSlotKey).toBe('2026-12-11#12:00');
    expect(s1.currentSlotKey).toBe('2026-12-10#19:00');

    // 2026-12-11 14:30+08:00 = 06:30Z -> next is 今日 19:00
    const s2 = getGoldenTideScheduleInfo(new Date('2026-12-11T06:30:00Z'));
    expect(s2.nextSlotLabel).toBe('今日 19:00');
    expect(s2.nextSlotKey).toBe('2026-12-11#19:00');
    expect(s2.currentSlotKey).toBe('2026-12-11#12:00');

    // 2026-12-11 20:00+08:00 = 12:00Z -> next is 次日 12:00
    const s3 = getGoldenTideScheduleInfo(new Date('2026-12-11T12:00:00Z'));
    expect(s3.nextSlotLabel).toBe('次日 12:00');
    expect(s3.nextSlotKey).toBe('2026-12-12#12:00');
    expect(s3.currentSlotKey).toBe('2026-12-11#19:00');
  });

  it('postpones slot and preserves contributed gold when below T1 minimum, and erupts once T1 is met at next slot', () => {
    const chargingRound: GoldenTideRound = {
      id: 'r-sub',
      biomeId: 'b_012',
      biomeName: '熔潮环礁',
      status: 'charging',
      targetGold: 50_000_000,
      progressGold: 30_000_000,
      createdAt: '2026-12-11T01:00:00Z',
      startedAt: null,
      endsAt: null,
      initialPool: { ...DEFAULT_GOLDEN_TIDE_CONFIG.pool },
      remainingPool: { ...DEFAULT_GOLDEN_TIDE_CONFIG.pool },
      contributors: {},
      claims: [],
      guaranteedPayouts: [],
    };
    const state: GoldenTideState = {
      roundsByBiome: { b_012: chargingRound },
      history: [],
      lastScheduledSlotKey: null,
    };

    // At 12:00:10+08:00 (04:00:10Z), below 50M -> postpone (do not erupt, keep gold)
    const d1 = evaluateScheduledGoldenTideSlot(state, DEFAULT_GOLDEN_TIDE_CONFIG, new Date('2026-12-11T04:00:10Z'));
    expect(d1).toEqual({ action: 'postpone', slotKey: '2026-12-11#12:00' });

    // Once 12:00 slot is marked postponed, adding gold at 12:02 must NOT retroactively erupt
    state.lastScheduledSlotKey = '2026-12-11#12:00';
    chargingRound.progressGold = 60_000_000;
    const d2 = evaluateScheduledGoldenTideSlot(state, DEFAULT_GOLDEN_TIDE_CONFIG, new Date('2026-12-11T04:02:00Z'));
    expect(d2).toEqual({ action: 'noop' });

    // At next slot 19:00:10+08:00 (11:00:10Z), >= 50M -> erupt!
    // Also add a second eligible biome to verify multi-biome simultaneous eruption
    state.roundsByBiome.b_015 = {
      ...chargingRound,
      id: 'r-sub-2',
      biomeId: 'b_015',
      biomeName: '星渊圣海',
      progressGold: 80_000_000,
    };
    const d3 = evaluateScheduledGoldenTideSlot(state, DEFAULT_GOLDEN_TIDE_CONFIG, new Date('2026-12-11T11:00:10Z'));
    expect(d3.action).toBe('erupt');
    if (d3.action === 'erupt') {
      expect(d3.slotKey).toBe('2026-12-11#19:00');
      expect(d3.winner.id).toBe('r-sub-2');
      expect(d3.winners.map((w) => w.id)).toEqual(['r-sub-2', 'r-sub']);
    }
  });

  it('assigns spot tiers (prime top 5, secondary >= 3M, normal >= 1M) and enforces staggered 5m / 10m top-prize windows', () => {
    expect(resolveGoldenTideSpotTier(1, 1_000_000)).toBe('prime');
    expect(resolveGoldenTideSpotTier(5, 2_000_000)).toBe('prime');
    expect(resolveGoldenTideSpotTier(6, 3_000_000)).toBe('secondary');
    expect(resolveGoldenTideSpotTier(10, 1_500_000)).toBe('normal');
    expect(resolveGoldenTideSpotTier(1, 999_999)).toBe('none');

    const pool = { arcaneFish: 2, exoticFish: 8, arcaneGuidance: 1, arcaneChest: 2, giftBox: 4, mythicFish: 15, furnaceCarbon: 10, relicPack: 15 };

    // 0~5 min (4m = 240s): only prime can claim arcaneFish & arcaneGuidance; normal & secondary can still claim common + other rewards
    expect(filterPoolForSpotAtTime(pool, 'prime', 240_000)).toMatchObject({ arcaneFish: 2, arcaneGuidance: 1, exoticFish: 8, mythicFish: 15, furnaceCarbon: 10, relicPack: 15 });
    expect(filterPoolForSpotAtTime(pool, 'secondary', 240_000)).toMatchObject({ arcaneFish: 0, arcaneGuidance: 0, exoticFish: 8, mythicFish: 15, furnaceCarbon: 10, relicPack: 15 });
    expect(filterPoolForSpotAtTime(pool, 'normal', 240_000)).toMatchObject({ arcaneFish: 0, arcaneGuidance: 0, exoticFish: 8, mythicFish: 15, furnaceCarbon: 10, relicPack: 15 });

    // 5~10 min (7m = 420s): prime + secondary open, normal still locked out of arcaneFish & arcaneGuidance
    expect(filterPoolForSpotAtTime(pool, 'secondary', 420_000)).toMatchObject({ arcaneFish: 2, arcaneGuidance: 1 });
    expect(filterPoolForSpotAtTime(pool, 'normal', 420_000)).toMatchObject({ arcaneFish: 0, arcaneGuidance: 0, exoticFish: 8 });

    // >= 10 min (600s): everyone eligible open
    expect(filterPoolForSpotAtTime(pool, 'normal', 600_000)).toMatchObject({ arcaneFish: 2, arcaneGuidance: 1 });
    expect(filterPoolForSpotAtTime(pool, 'none', 700_000)).toMatchObject({ arcaneFish: 0, exoticFish: 0, arcaneGuidance: 0, arcaneChest: 0, giftBox: 0 });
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
