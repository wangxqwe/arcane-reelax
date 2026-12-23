import { describe, expect, it } from 'vitest';
import {
  CHRISTMAS_CALENDAR_DAYS,
  CHRISTMAS_FISH_DEFS,
  CHRISTMAS_FISH_PITY_CASTS,
  CHRISTMAS_TREE_STAGES,
  chinaDateKey,
  dailyStockingCap,
  computeTreeStageForBells,
  DAILY_BELL_DROP_CAP,
  DAILY_STOCKING_DROP_CAP,
  DEFAULT_CHRISTMAS_CONFIG,
  formatChristmasRewardText,
  pickChristmasFish,
  resolveChristmasPhase,
  rollChristmasCastDrops,
  rollSingleStockingReward,
} from './christmasEvent.js';

describe('christmasEvent core logic', () => {
  it('resolves preview, active, grace, ended, and hidden phases accurately', () => {
    expect(resolveChristmasPhase(DEFAULT_CHRISTMAS_CONFIG, new Date('2026-12-18T23:59:59+08:00'))).toBe('hidden');
    expect(resolveChristmasPhase(DEFAULT_CHRISTMAS_CONFIG, new Date('2026-12-20T12:00:00+08:00'))).toBe('preview');
    expect(resolveChristmasPhase(DEFAULT_CHRISTMAS_CONFIG, new Date('2026-12-23T00:00:00+08:00'))).toBe('active');
    expect(resolveChristmasPhase(DEFAULT_CHRISTMAS_CONFIG, new Date('2027-01-03T23:59:59+08:00'))).toBe('active');
    expect(resolveChristmasPhase(DEFAULT_CHRISTMAS_CONFIG, new Date('2027-01-04T12:00:00+08:00'))).toBe('grace');
    expect(resolveChristmasPhase(DEFAULT_CHRISTMAS_CONFIG, new Date('2027-01-06T00:00:00+08:00'))).toBe('ended');
    expect(resolveChristmasPhase({ ...DEFAULT_CHRISTMAS_CONFIG, enabled: false }, new Date('2026-12-25T12:00:00+08:00'))).toBe('hidden');
  });

  it('computes tree stages across all 5 thresholds', () => {
    expect(computeTreeStageForBells(0)).toBe(0);
    expect(computeTreeStageForBells(2_999)).toBe(0);
    expect(computeTreeStageForBells(3_000)).toBe(1);
    expect(computeTreeStageForBells(10_000)).toBe(2);
    expect(computeTreeStageForBells(25_000)).toBe(3);
    expect(computeTreeStageForBells(50_000)).toBe(4);
    expect(computeTreeStageForBells(90_000)).toBe(5);
    expect(CHRISTMAS_TREE_STAGES).toHaveLength(5);
  });

  it('respects daily bell/stocking drop caps and triggers fish pity', () => {
    const res = rollChristmasCastDrops({
      castCount: CHRISTMAS_FISH_PITY_CASTS,
      dailyBellsDropped: DAILY_BELL_DROP_CAP - 3,
      dailyStockingsDropped: DAILY_STOCKING_DROP_CAP - 1,
      fishPityCasts: 0,
      fishDiscovered: {},
      blessingActive: false,
      rng: () => 0.001, // forces bell + stocking rolls whenever cap remains
    });
    expect(res.bellsGained).toBe(3);
    expect(res.stockingsGained).toBe(1);
    expect(res.caughtFishIds.length).toBeGreaterThanOrEqual(1);

    const pityRes = rollChristmasCastDrops({
      castCount: 1,
      dailyBellsDropped: DAILY_BELL_DROP_CAP,
      dailyStockingsDropped: DAILY_STOCKING_DROP_CAP,
      fishPityCasts: CHRISTMAS_FISH_PITY_CASTS - 1,
      fishDiscovered: {},
      blessingActive: false,
      rng: () => 0.99, // never hits random chance, must hit pity
    });
    expect(pityRes.caughtFishIds).toHaveLength(1);
    expect(pityRes.nextFishPityCasts).toBe(0);
  });

  it.each([
    [false, 0.0018],
    [true, 0.0036],
  ] as const)('uses the intended fish rate with blessing=%s', (blessingActive, chance) => {
    const cast = (roll: number) => rollChristmasCastDrops({
      castCount: 1,
      dailyBellsDropped: DAILY_BELL_DROP_CAP,
      dailyStockingsDropped: DAILY_STOCKING_DROP_CAP,
      fishPityCasts: 119,
      fishDiscovered: {},
      blessingActive,
      rng: () => roll,
    });
    expect(cast(chance - 0.000001).caughtFishIds).toHaveLength(1);
    expect(cast(chance).caughtFishIds).toHaveLength(0);
    expect(cast(chance).nextFishPityCasts).toBe(120);
  });

  it('carries missed casts across batches and guarantees one fish every 600 misses', () => {
    const batch = (fishPityCasts: number, castCount: number) => rollChristmasCastDrops({
      castCount, fishPityCasts,
      dailyBellsDropped: DAILY_BELL_DROP_CAP,
      dailyStockingsDropped: DAILY_STOCKING_DROP_CAP,
      fishDiscovered: {},
      blessingActive: true,
      rng: () => 0.99,
    });
    const before = batch(117, 482);
    expect(before.caughtFishIds).toHaveLength(0);
    expect(before.nextFishPityCasts).toBe(599);
    const after = batch(before.nextFishPityCasts, 602);
    expect(after.caughtFishIds).toHaveLength(2);
    expect(after.nextFishPityCasts).toBe(1);
  });

  it('boosts undiscovered Christmas fish weight and covers all 6 species', () => {
    expect(CHRISTMAS_FISH_DEFS).toHaveLength(6);
    const almostAll = {
      xmas_candy_clownfish: 5,
      xmas_snowman_puffer: 4,
      xmas_bell_koi: 3,
      xmas_mistletoe_jelly: 2,
      xmas_aurora_reindeer_whale: 1,
    };
    const picked = pickChristmasFish(almostAll, () => 0.99);
    expect(picked.id).toBe('xmas_starlight_dragon');
  });

  it.each([
    ['2026-12-23T15:59:59.999Z', 12],
    ['2026-12-23T16:00:00Z', 18],
    ['2026-12-24T16:00:00Z', 18],
    ['2026-12-25T16:00:00Z', 12],
    ['2026-12-31T15:59:59Z', 12],
    ['2026-12-31T16:00:00Z', 18],
    ['2027-01-01T16:00:00Z', 12],
  ] as const)('caps fishing stockings using Beijing date at %s', (instant, cap) => {
    const chinaDay = chinaDateKey(new Date(instant));
    expect(dailyStockingCap(chinaDay)).toBe(cap);
    const batch = (dailyStockingsDropped: number, roll: number) => rollChristmasCastDrops({
      chinaDay, dailyStockingsDropped, castCount: 100, fishPityCasts: 0,
      fishDiscovered: {}, dailyBellsDropped: DAILY_BELL_DROP_CAP, blessingActive: true,
      rng: () => roll,
    });
    expect(batch(0, 0.008).stockingsGained).toBe(0);
    expect(batch(6, 0.00799).stockingsGained).toBe(cap - 6);
    expect(batch(cap, 0).stockingsGained).toBe(0);
  });

  it('reserves 1% for exotic crystals and 0.3% for guidance in regular stockings', () => {
    let exotic = 0, guidance = 0;
    for (let i = 0; i < 10_000; i++) {
      const { bundle } = rollSingleStockingReward(() => (i + 0.5) / 10_000);
      exotic += bundle.exoticCrystal ?? 0;
      guidance += bundle.arcaneGuidance ?? 0;
    }
    expect(exotic).toBe(100);
    expect(guidance).toBe(30);
    expect(rollSingleStockingReward(() => 0.013).bundle.mythicCrystal).toBe(1);
  });

  it('rolls valid stocking rewards across probability buckets', () => {
    expect(rollSingleStockingReward(() => 0.005).bundle.exoticCrystal).toBe(1);
    expect(rollSingleStockingReward(() => 0.012).bundle.arcaneGuidance).toBe(1);
    expect(rollSingleStockingReward(() => 0.015).bundle.mythicCrystal).toBe(1);
    expect(rollSingleStockingReward(() => 0.05).bundle.mythicCrystal).toBe(1);
    expect(rollSingleStockingReward(() => 0.12).bundle.lighthouseDraws).toBeGreaterThanOrEqual(1);
    expect(rollSingleStockingReward(() => 0.2).bundle.legendaryCrystal).toBeGreaterThanOrEqual(1);
    expect(rollSingleStockingReward(() => 0.3).bundle.giftBoxes).toBeGreaterThanOrEqual(1);
    expect(rollSingleStockingReward(() => 0.45).bundle.fishEssence).toBeGreaterThanOrEqual(80);
    expect(rollSingleStockingReward(() => 0.65).bundle.furnaceCarbon).toBeGreaterThanOrEqual(4);
    expect(rollSingleStockingReward(() => 0.9).bundle.relics).toBeGreaterThanOrEqual(400);
  });

  it('includes 12 calendar days with golden Eve, Christmas Day, and New Year Day', () => {
    expect(CHRISTMAS_CALENDAR_DAYS).toHaveLength(12);
    const goldenDates = CHRISTMAS_CALENDAR_DAYS.filter((d) => d.isGolden).map((d) => d.date);
    expect(goldenDates).toEqual(['2026-12-24', '2026-12-25', '2027-01-01']);
  });

  it('formats canonical reward names accurately', () => {
    const txt = formatChristmasRewardText({
      exoticCrystal: 1,
      mythicCrystal: 2,
      furnaceCarbon: 20,
      lighthouseDraws: 3,
      avatarFrameId: 'snow_wreath',
      titleId: 'winter_giftbearer',
    });
    expect(txt).toContain('奇异结晶 ×1');
    expect(txt).toContain('神话结晶 ×2');
    expect(txt).toContain('炉岩碳 ×20');
    expect(txt).toContain('灯塔免费抽奖 ×3');
    expect(txt).toContain('光环边框「星雪花环」');
    expect(txt).toContain('限定称号「冬夜赠礼人」');
  });
});
