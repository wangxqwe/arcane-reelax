import { describe, expect, it } from 'vitest';
import {
  ARCANE_SURGE_DURATION_MS,
  computeArcaneSacrificeTarget,
  computeStackedSurgeEndsAtFromExisting,
  DEFAULT_ARCANE_SACRIFICE_SCHEDULE,
  distributeBotSacrificeShares,
  getScheduledSacrificeFillTime,
  getScheduledSacrificeOpenTime,
  isWithinPrePersonalTournamentWindow,
  shouldBotAutoFillSacrificeRound,
  shouldOpenNextSacrificeRound,
} from './arcaneSacrificeTarget.js';

describe('arcaneSacrificeTarget', () => {
  it('computes server-wide targets based on total player count (real + bots) with floor', () => {
    expect(computeArcaneSacrificeTarget('fish', 440)).toBe(4_400_000);
    expect(computeArcaneSacrificeTarget('gold', 440)).toBe(176_000_000);
    expect(computeArcaneSacrificeTarget('relic', 440)).toBe(220_000);

    // Small server respects minimum floors
    expect(computeArcaneSacrificeTarget('fish', 3)).toBe(100_000);
    expect(computeArcaneSacrificeTarget('gold', 3)).toBe(4_000_000);
    expect(computeArcaneSacrificeTarget('relic', 3)).toBe(5_000);
  });

  it('detects the 10-minute window before personal tournament start', () => {
    const start = new Date('2026-12-06T10:00:00+08:00');
    expect(isWithinPrePersonalTournamentWindow(new Date('2026-12-06T09:49:59+08:00'), start)).toBe(false);
    expect(isWithinPrePersonalTournamentWindow(new Date('2026-12-06T09:50:00+08:00'), start)).toBe(true);
    expect(isWithinPrePersonalTournamentWindow(new Date('2026-12-06T09:59:30+08:00'), start)).toBe(true);
    expect(isWithinPrePersonalTournamentWindow(new Date('2026-12-06T10:00:00+08:00'), start)).toBe(false);
  });

  it('distributes remaining sacrifice contribution across bots to exact total', () => {
    const bots = Array.from({ length: 20 }, (_, i) => `bot-${i + 1}`);
    const shares = distributeBotSacrificeShares(1_000_007, bots);
    expect(shares).toHaveLength(20);
    expect(shares.reduce((sum, s) => sum + s.amount, 0)).toBe(1_000_007);
    expect(Math.min(...shares.map((s) => s.amount))).toBe(50_000);
    expect(Math.max(...shares.map((s) => s.amount))).toBe(50_001);
  });

  it('stacks Arcane Surge duration on top of active surge instead of overwriting', () => {
    const t1 = new Date('2026-12-06T10:00:00+08:00');
    // First round with no active surge -> 14:00
    const end1 = computeStackedSurgeEndsAtFromExisting(t1, null, ARCANE_SURGE_DURATION_MS);
    expect(end1.toISOString()).toBe(new Date('2026-12-06T14:00:00+08:00').toISOString());

    // Second round completed 30 minutes later while first is still active -> 18:00 (not 14:30!)
    const t2 = new Date('2026-12-06T10:30:00+08:00');
    const end2 = computeStackedSurgeEndsAtFromExisting(t2, end1, ARCANE_SURGE_DURATION_MS);
    expect(end2.toISOString()).toBe(new Date('2026-12-06T18:00:00+08:00').toISOString());

    // Round completed after previous surge expired -> starts fresh from now
    const t3 = new Date('2026-12-06T19:00:00+08:00');
    const end3 = computeStackedSurgeEndsAtFromExisting(t3, end2, ARCANE_SURGE_DURATION_MS);
    expect(end3.toISOString()).toBe(new Date('2026-12-06T23:00:00+08:00').toISOString());
  });

  it('opens daily sacrifice rounds at 09:00 / 14:00 and triggers bot auto-fill at 09:50 / 14:50', () => {
    const config = { ...DEFAULT_ARCANE_SACRIFICE_SCHEDULE };
    const dayDate = '2026-12-07';

    expect(getScheduledSacrificeOpenTime(dayDate, 1, config).toISOString())
      .toBe(new Date('2026-12-07T09:00:00+08:00').toISOString());
    expect(getScheduledSacrificeFillTime(dayDate, 1, config).toISOString())
      .toBe(new Date('2026-12-07T09:50:00+08:00').toISOString());
    expect(getScheduledSacrificeOpenTime(dayDate, 2, config).toISOString())
      .toBe(new Date('2026-12-07T14:00:00+08:00').toISOString());
    expect(getScheduledSacrificeFillTime(dayDate, 2, config).toISOString())
      .toBe(new Date('2026-12-07T14:50:00+08:00').toISOString());

    // Before 09:00: do not open Round 1
    expect(shouldOpenNextSacrificeRound({
      now: new Date('2026-12-07T08:59:59+08:00'),
      dayDate,
      existingRounds: [],
      config,
    })?.shouldOpen).toBe(false);

    // At 09:00: open Round 1
    const r1 = shouldOpenNextSacrificeRound({
      now: new Date('2026-12-07T09:00:00+08:00'),
      dayDate,
      existingRounds: [],
      config,
    });
    expect(r1?.shouldOpen).toBe(true);
    expect(r1?.roundNumber).toBe(1);

    // Round 1 bot auto-fill: false at 09:49:59, true at 09:50:00
    const r1Open = { status: 'open', roundNumber: 1, opensAt: new Date('2026-12-07T09:00:00+08:00') };
    expect(shouldBotAutoFillSacrificeRound({
      now: new Date('2026-12-07T09:49:59+08:00'),
      dayDate,
      round: r1Open,
      config,
    })).toBe(false);
    expect(shouldBotAutoFillSacrificeRound({
      now: new Date('2026-12-07T09:50:00+08:00'),
      dayDate,
      round: r1Open,
      config,
    })).toBe(true);

    // After Round 1 completes at 09:50: do NOT open Round 2 until 14:00
    expect(shouldOpenNextSacrificeRound({
      now: new Date('2026-12-07T13:59:59+08:00'),
      dayDate,
      existingRounds: [{ status: 'completed', roundNumber: 1 }],
      config,
    })?.shouldOpen).toBe(false);

    // At 14:00: open Round 2
    const r2 = shouldOpenNextSacrificeRound({
      now: new Date('2026-12-07T14:00:00+08:00'),
      dayDate,
      existingRounds: [{ status: 'completed', roundNumber: 1 }],
      config,
    });
    expect(r2?.shouldOpen).toBe(true);
    expect(r2?.roundNumber).toBe(2);

    // Round 2 bot auto-fill: false at 14:49:59, true at 14:50:00
    const r2Open = { status: 'open', roundNumber: 2, opensAt: new Date('2026-12-07T14:00:00+08:00') };
    expect(shouldBotAutoFillSacrificeRound({
      now: new Date('2026-12-07T14:49:59+08:00'),
      dayDate,
      round: r2Open,
      config,
    })).toBe(false);
    expect(shouldBotAutoFillSacrificeRound({
      now: new Date('2026-12-07T14:50:00+08:00'),
      dayDate,
      round: r2Open,
      config,
    })).toBe(true);

    // Manual admin 3rd round is never auto-filled by bots
    expect(shouldBotAutoFillSacrificeRound({
      now: new Date('2026-12-07T16:00:00+08:00'),
      dayDate,
      round: { status: 'open', roundNumber: 3, opensAt: new Date('2026-12-07T15:30:00+08:00') },
      config,
    })).toBe(false);

    // If an open round exists, never open another
    expect(shouldOpenNextSacrificeRound({
      now: new Date('2026-12-07T15:00:00+08:00'),
      dayDate,
      existingRounds: [{ status: 'open', roundNumber: 1 }],
      config,
    })).toBeNull();
  });
});
