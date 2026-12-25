import { describe, expect, it } from 'vitest';
import {
  DEFAULT_HIDDEN_GOLD_MULTIPLIER,
  DEFAULT_HIDDEN_XP_MULTIPLIER,
  MAX_HIDDEN_RATE_MULTIPLIER,
  MIN_HIDDEN_RATE_MULTIPLIER,
  normalizeHiddenRatesConfig,
} from './hiddenRatesConfig.js';

describe('hiddenRatesConfig', () => {
  it('defaults to 1x for invalid or empty input', () => {
    expect(normalizeHiddenRatesConfig(null)).toEqual({
      xpMultiplier: DEFAULT_HIDDEN_XP_MULTIPLIER,
      goldMultiplier: DEFAULT_HIDDEN_GOLD_MULTIPLIER,
    });
    expect(normalizeHiddenRatesConfig({})).toEqual({ xpMultiplier: 1, goldMultiplier: 1 });
    expect(normalizeHiddenRatesConfig({ xpMultiplier: 'abc', goldMultiplier: NaN })).toEqual({
      xpMultiplier: 1,
      goldMultiplier: 1,
    });
  });

  it('clamps multipliers within safe bounds and rounds cleanly', () => {
    expect(normalizeHiddenRatesConfig({ xpMultiplier: 0, goldMultiplier: -5 })).toEqual({
      xpMultiplier: MIN_HIDDEN_RATE_MULTIPLIER,
      goldMultiplier: MIN_HIDDEN_RATE_MULTIPLIER,
    });
    expect(normalizeHiddenRatesConfig({ xpMultiplier: 500, goldMultiplier: 999 })).toEqual({
      xpMultiplier: MAX_HIDDEN_RATE_MULTIPLIER,
      goldMultiplier: MAX_HIDDEN_RATE_MULTIPLIER,
    });
    expect(normalizeHiddenRatesConfig({ xpMultiplier: 1.25556, goldMultiplier: 0.85 })).toEqual({
      xpMultiplier: 1.2556,
      goldMultiplier: 0.85,
    });
  });
});
