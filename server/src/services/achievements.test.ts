import { describe, expect, it } from 'vitest';
import { computeAchievementValue, type AchievementEvalCtx } from './achievements.js';

function makeCtx(overrides: Partial<AchievementEvalCtx> = {}): AchievementEvalCtx {
  return {
    player: { totalCasts: 0, level: 1, totalFishCaught: 0 },
    stats: null,
    weatherCasts: new Map(),
    baitCasts: new Map(),
    biomeCasts: new Map(),
    discoveredTotal: 0,
    unlocked: new Map([['b_001', true]]),
    biomeDefMap: new Map(),
    biomeTotalFish: new Map([['b_001', 66]]),
    discoveredByBiome: new Map(),
    discoveredRarities: new Set(),
    completedBiomesCount: 0,
    masteryTotal: 0,
    rodTotalLevels: 0,
    maxRodLevel: 1,
    invMap: new Map(),
    gearUpgrades: 0,
    marketTrades: 0,
    npcSold: 0,
    personalTournaments: 0,
    guildTournaments: 0,
    chestsOpened: 0,
    chestsDropped: 0,
    gearDropped: 0,
    relics: 0,
    onlineCasts: 0,
    offlineCasts: 0,
    loginDays: 0,
    sponsorshipPoints: 0,
    ...overrides,
  };
}

describe('computeAchievementValue fixes', () => {
  it('evaluates moonfall_complete against discovered count (threshold 66)', () => {
    const ctx = makeCtx({ discoveredByBiome: new Map([['b_001', 66]]) });
    expect(computeAchievementValue('moonfall_complete', ctx)).toBe(66);
  });

  it('evaluates all_biomes_complete against completed biomes count (threshold 15)', () => {
    const ctx = makeCtx({ completedBiomesCount: 15 });
    expect(computeAchievementValue('all_biomes_complete', ctx)).toBe(15);
  });

  it('evaluates rod_level_25 with a single level 25 rod (maxRodLevel >= 25)', () => {
    const ctx = makeCtx({ maxRodLevel: 25, rodTotalLevels: 24 });
    expect(computeAchievementValue('rod_level_25', ctx)).toBe(25);
  });

  it('evaluates first_arcane using discoveredRarities fallback when playerStats is null', () => {
    const ctx = makeCtx({ stats: null, discoveredRarities: new Set(['arcane']) });
    expect(computeAchievementValue('first_arcane', ctx)).toBe(1);
    expect(computeAchievementValue('first_exotic', ctx)).toBe(0);
  });

  it('evaluates market_trade_10 using marketTrades count', () => {
    const ctx = makeCtx({ marketTrades: 12 });
    expect(computeAchievementValue('market_trade_10', ctx)).toBe(12);
  });

  it('supports both sponsorship points and totalCasts for sponsorship milestones', () => {
    const castOnly = makeCtx({ player: { totalCasts: 50_000, level: 100, totalFishCaught: 1000 }, sponsorshipPoints: 0 });
    expect(computeAchievementValue('worldline_maintainer', castOnly)).toBe(50_000);
    expect(computeAchievementValue('powering_with_love', castOnly)).toBe(50_000);

    const sponsorOnly = makeCtx({ player: { totalCasts: 500, level: 10, totalFishCaught: 50 }, sponsorshipPoints: 1000 });
    expect(computeAchievementValue('powering_with_love', sponsorOnly)).toBe(100_000);
    expect(computeAchievementValue('lucky_emperors_wish', sponsorOnly)).toBe(100_000);
  });

  it('evaluates bait and weather casts accurately', () => {
    const ctx = makeCtx({
      baitCasts: new Map([['bait_supreme', 100_000]]),
      weatherCasts: new Map([['arcane_surge', 12_345]]),
    });
    expect(computeAchievementValue('bait_supreme_casts_100000', ctx)).toBe(100_000);
    expect(computeAchievementValue('weather_arcane_surge_casts_10000', ctx)).toBe(12_345);
  });
});
