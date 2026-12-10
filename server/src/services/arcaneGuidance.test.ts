import { describe, expect, it } from 'vitest';
import {
  ARCANE_GUIDANCE_DROP_CHANCE,
  consumeArcaneGuidanceCharge,
  shouldDropArcaneGuidance,
} from './arcaneGuidance.js';

describe('arcaneGuidance', () => {
  it('only drops during arcane_surge at 1/60,000 probability', () => {
    expect(ARCANE_GUIDANCE_DROP_CHANCE).toBeCloseTo(1 / 60_000, 12);
    expect(shouldDropArcaneGuidance('clear', () => 0)).toBe(false);
    expect(shouldDropArcaneGuidance('tempest', () => 0)).toBe(false);
    expect(shouldDropArcaneGuidance('arcane_surge', () => 0)).toBe(true);
    expect(shouldDropArcaneGuidance('arcane_surge', () => 1 / 60_000 - 1e-9)).toBe(true);
    expect(shouldDropArcaneGuidance('arcane_surge', () => 1 / 60_000)).toBe(false);
  });

  it('consumes stacked charges one per cast only when biome has arcane fish', () => {
    // 3 stacked charges -> consumes 1 per cast
    const c1 = consumeArcaneGuidanceCharge(3, true);
    expect(c1).toEqual({ triggered: true, remainingCharges: 2 });
    const c2 = consumeArcaneGuidanceCharge(c1.remainingCharges, true);
    expect(c2).toEqual({ triggered: true, remainingCharges: 1 });
    const c3 = consumeArcaneGuidanceCharge(c2.remainingCharges, true);
    expect(c3).toEqual({ triggered: true, remainingCharges: 0 });
    const c4 = consumeArcaneGuidanceCharge(c3.remainingCharges, true);
    expect(c4).toEqual({ triggered: false, remainingCharges: 0 });

    // If biome has no arcane fish, preserves charge
    expect(consumeArcaneGuidanceCharge(2, false)).toEqual({ triggered: false, remainingCharges: 2 });
  });
});
