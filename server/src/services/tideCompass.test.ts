import { describe, it, expect } from 'vitest';
import {
  TIDE_COMPASS_COOLDOWN_MS,
  TIDE_COMPASS_STANCES,
  computeTideCompassCooldown,
  getTideCompassModifiers,
  isValidTideCompassStance,
  tideCompassSettingKey,
} from './tideCompass.js';

describe('tideCompass service', () => {
  it('exposes balanced default + 4 specialized free stances with valid keys <= 64 chars', () => {
    expect(TIDE_COMPASS_STANCES.length).toBe(5);
    expect(isValidTideCompassStance('balanced')).toBe(true);
    expect(isValidTideCompassStance('enlightenment')).toBe(true);
    expect(isValidTideCompassStance('treasure')).toBe(true);
    expect(isValidTideCompassStance('titan')).toBe(true);
    expect(isValidTideCompassStance('seeker')).toBe(true);
    expect(isValidTideCompassStance('unknown')).toBe(false);
    expect(tideCompassSettingKey('123e4567-e89b-12d3-a456-426614174000').length).toBeLessThanOrEqual(64);
  });

  it('applies balanced tradeoffs for each stance', () => {
    expect(getTideCompassModifiers('balanced')).toMatchObject({ xpMult: 1, goldMult: 1, weightMult: 1 });
    expect(getTideCompassModifiers('enlightenment')).toMatchObject({ xpMult: 1.08, goldMult: 0.95 });
    expect(getTideCompassModifiers('treasure')).toMatchObject({ gearWeightMult: 1.1, chestWeightMult: 1.1, relicWeightMult: 1.1, xpMult: 0.95 });
    expect(getTideCompassModifiers('titan')).toMatchObject({ weightMult: 1.08, trophyRateMult: 1.35, goldMult: 0.95 });
    expect(getTideCompassModifiers('seeker')).toMatchObject({ highRarityWeightMult: 1.08, goldMult: 0.95 });
  });

  it('has zero cooldown from balanced and 10m cooldown after switching to an active stance', () => {
    const now = Date.parse('2026-12-18T12:00:00.000Z');
    expect(computeTideCompassCooldown({ stanceId: 'balanced', switchedAt: null }, now).cooldownRemainingMs).toBe(0);
    const active = computeTideCompassCooldown(
      { stanceId: 'enlightenment', switchedAt: new Date(now - 2 * 60_000).toISOString() },
      now,
    );
    expect(active.cooldownRemainingMs).toBe(TIDE_COMPASS_COOLDOWN_MS - 2 * 60_000);
    expect(active.nextSwitchAt).toBe(new Date(now + 8 * 60_000).toISOString());

    const expired = computeTideCompassCooldown(
      { stanceId: 'enlightenment', switchedAt: new Date(now - 11 * 60_000).toISOString() },
      now,
    );
    expect(expired.cooldownRemainingMs).toBe(0);
    expect(expired.nextSwitchAt).toBeNull();
  });
});
