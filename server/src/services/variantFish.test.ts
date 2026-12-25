import { describe, expect, it } from 'vitest';
import {
  computeEffectiveVariantHardPity,
  computeFourHueGrandSlamFishIds,
  computeTrophyResonance,
  computeUnlockedDispatchSlots,
  computeVariantFishpediaBonuses,
  computeVariantPityReductionPct,
  computeVariantSoftPityMultiplier,
  computeVariantWeights,
  FOUR_HUE_GRAND_SLAM_GLEAM_MULT,
  gleamPerVariantFish,
  pickVariantType,
  rollEcologicalVariant,
  VARIANT_BASE_HARD_PITY,
  VARIANT_GRAND_SLAM_MILESTONES,
  VARIANT_MILESTONES,
  VARIANT_TYPES,
} from './variantFish.js';

describe('variantFish service (Phantom Tide)', () => {
  it('maps all 9 game weathers cleanly across the 4 ecological variant types', () => {
    const allWeathers = VARIANT_TYPES.flatMap((v) => [...v.affinityWeathers]);
    expect(new Set(allWeathers).size).toBe(9);
    for (const w of ['clear', 'rain', 'gale', 'mist', 'heatwave', 'tempest', 'wither_tide', 'gilded_current', 'arcane_surge']) {
      expect(allWeathers).toContain(w);
    }
  });

  it('computes directional variant weights from weather, companion, and elixir', () => {
    const base = computeVariantWeights({});
    expect(base).toEqual({ starlight: 25, glaze: 25, gilded_tide: 25, abyss_shade: 25 });

    const focused = computeVariantWeights({
      weatherId: 'arcane_surge',
      companionAffinity: 'starlight',
      elixirVariantType: 'starlight',
    });
    expect(focused.starlight).toBe(25 + 50 + 50 + 150);
    expect(focused.glaze).toBe(25);
    expect(pickVariantType(focused, () => 0.01)).toBe('starlight');
  });

  it('guarantees a variant trigger on hard pity and resets dryCasts', () => {
    const res = rollEcologicalVariant({
      rarity: 'common',
      dryCasts: 1999,
      hardPity: 2000,
      weatherId: 'rain',
      elixirCharges: 0,
      elixirVariantType: null,
      rng: () => 0.9999,
    });
    expect(res.triggered).toBe(true);
    expect(res.hitHardPity).toBe(true);
    expect(res.variantType).not.toBeNull();
    expect(res.nextDryCasts).toBe(0);
  });

  it('advances dryCasts on miss, consumes elixir charges, and ramps soft pity smoothly', () => {
    expect(computeVariantSoftPityMultiplier(0, 2000)).toBe(1);
    expect(computeVariantSoftPityMultiplier(1400, 2000)).toBe(1);
    expect(computeVariantSoftPityMultiplier(1700, 2000)).toBeCloseTo(2.5, 2);
    expect(computeVariantSoftPityMultiplier(2000, 2000)).toBeCloseTo(4.0, 2);

    const miss = rollEcologicalVariant({
      rarity: 'common',
      dryCasts: 10,
      hardPity: 2000,
      elixirCharges: 2,
      elixirVariantType: 'glaze',
      rng: () => 0.99,
    });
    expect(miss.triggered).toBe(false);
    expect(miss.nextDryCasts).toBe(11);
    expect(miss.elixirConsumed).toBe(true);
    expect(miss.nextElixirCharges).toBe(1);
    expect(miss.nextElixirVariantType).toBe('glaze');

    const lastCharge = rollEcologicalVariant({
      rarity: 'common',
      dryCasts: 11,
      hardPity: 2000,
      elixirCharges: 1,
      elixirVariantType: 'glaze',
      rng: () => 0.99,
    });
    expect(lastCharge.nextElixirCharges).toBe(0);
    expect(lastCharge.nextElixirVariantType).toBeNull();
  });

  it('unlocks dispatch slots and caps pity reduction accurately across milestones', () => {
    expect(computeUnlockedDispatchSlots(0)).toBe(1);
    expect(computeUnlockedDispatchSlots(14)).toBe(1);
    expect(computeUnlockedDispatchSlots(15)).toBe(2);
    expect(computeUnlockedDispatchSlots(59)).toBe(2);
    expect(computeUnlockedDispatchSlots(60)).toBe(3);

    expect(computeVariantPityReductionPct(0)).toBe(0);
    expect(computeEffectiveVariantHardPity(0)).toBe(VARIANT_BASE_HARD_PITY);
    expect(computeEffectiveVariantHardPity(35)).toBe(1900);
    expect(computeEffectiveVariantHardPity(100)).toBe(1800);
    expect(computeEffectiveVariantHardPity(180)).toBe(1700);
    expect(computeEffectiveVariantHardPity(300)).toBe(1600);
    expect(computeEffectiveVariantHardPity(999)).toBe(1600);

    expect(VARIANT_MILESTONES.length).toBeGreaterThanOrEqual(8);
    expect(gleamPerVariantFish('arcane')).toBeGreaterThan(gleamPerVariantFish('common'));
    expect(gleamPerVariantFish('legendary', 'trophy')).toBe(Math.round(150 * 1.5));
    expect(gleamPerVariantFish('legendary', 'legendary_trophy')).toBe(Math.round(150 * 2.5));
  });

  it('amplifies variant odds on trophy fish, guarantees variant on legendary_trophy without resetting pity, and scales Trophy Resonance', () => {
    const legRes = rollEcologicalVariant({
      rarity: 'common',
      trophyTier: 'legendary_trophy',
      dryCasts: 1450,
      hardPity: 2000,
      elixirCharges: 0,
      elixirVariantType: null,
      rng: () => 0.9999,
    });
    expect(legRes.triggered).toBe(true);
    expect(legRes.triggeredByLegendaryTrophy).toBe(true);
    expect(legRes.nextDryCasts).toBe(1450); // preserves pity!

    const trophyMiss = rollEcologicalVariant({
      rarity: 'common',
      trophyTier: 'trophy',
      dryCasts: 100,
      hardPity: 2000,
      elixirCharges: 0,
      elixirVariantType: null,
      rng: () => 0.99,
    });
    expect(trophyMiss.triggered).toBe(false);
    expect(trophyMiss.nextDryCasts).toBe(106); // +1 normal +5 trophy advance

    expect(computeTrophyResonance(0).currentTier).toBe(0);
    expect(computeTrophyResonance(5).trophyRateBonusPct).toBe(5);
    expect(computeTrophyResonance(35).variantRateBonusPct).toBe(15);
    expect(computeTrophyResonance(150).dispatchVariantBonusPct).toBe(20);
    expect(computeTrophyResonance(999).trophyRateBonusPct).toBe(25);
  });

  it('detects Four-Hue Grand Slam species, doubles extraction gleam, and exposes 5 grand slam milestones', () => {
    const grandSlam = computeFourHueGrandSlamFishIds([
      { fishId: 'f_full', variantType: 'starlight', totalCaught: 1 },
      { fishId: 'f_full', variantType: 'glaze', totalCaught: 2 },
      { fishId: 'f_full', variantType: 'gilded_tide', totalCaught: 1 },
      { fishId: 'f_full', variantType: 'abyss_shade', totalCaught: 3 },
      { fishId: 'f_partial', variantType: 'starlight', totalCaught: 1 },
      { fishId: 'f_partial', variantType: 'glaze', totalCaught: 1 },
      { fishId: 'f_partial', variantType: 'gilded_tide', totalCaught: 1 },
      { fishId: 'f_partial', variantType: 'abyss_shade', totalCaught: 0 },
      { fishId: 'f_three', variantType: 'starlight', totalCaught: 4 },
      { fishId: 'f_three', variantType: 'glaze', totalCaught: 4 },
      { fishId: 'f_three', variantType: 'gilded_tide', totalCaught: 4 },
    ]);
    expect(grandSlam.has('f_full')).toBe(true);
    expect(grandSlam.has('f_partial')).toBe(false);
    expect(grandSlam.has('f_three')).toBe(false);
    expect(grandSlam.size).toBe(1);

    expect(FOUR_HUE_GRAND_SLAM_GLEAM_MULT).toBe(2);
    expect(gleamPerVariantFish('legendary', 'normal', true)).toBe(gleamPerVariantFish('legendary', 'normal', false) * 2);
    expect(gleamPerVariantFish('legendary', 'legendary_trophy', true)).toBe(
      gleamPerVariantFish('legendary', 'legendary_trophy', false) * 2,
    );
    expect(VARIANT_GRAND_SLAM_MILESTONES).toHaveLength(5);
    expect(VARIANT_GRAND_SLAM_MILESTONES.map((m) => m.requiredGrandSlams)).toEqual([1, 3, 10, 25, 60]);
  });

  it('computes Variant Fishpedia permanent XP and Gold bonuses with combo and grand slam caps', () => {
    const empty = computeVariantFishpediaBonuses(0, 0);
    expect(empty.xpBonusPct).toBe(0);
    expect(empty.goldBonusPct).toBe(0);
    expect(empty.xpMult).toBe(1);
    expect(empty.goldMult).toBe(1);

    const mid = computeVariantFishpediaBonuses(125, 6);
    expect(mid.comboXpBonusPct).toBe(12.5);
    expect(mid.grandSlamXpBonusPct).toBe(3);
    expect(mid.xpBonusPct).toBe(15.5);
    expect(mid.goldBonusPct).toBe(15.5);
    expect(mid.xpMult).toBeCloseTo(1.155, 6);
    expect(mid.goldMult).toBeCloseTo(1.155, 6);

    const comboCapped = computeVariantFishpediaBonuses(1000, 10);
    expect(comboCapped.comboXpBonusPct).toBe(60);
    expect(comboCapped.grandSlamXpBonusPct).toBe(5);
    expect(comboCapped.xpBonusPct).toBe(65);

    const fullCapped = computeVariantFishpediaBonuses(4488, 200);
    expect(fullCapped.comboXpBonusPct).toBe(60);
    expect(fullCapped.grandSlamXpBonusPct).toBe(40);
    expect(fullCapped.xpBonusPct).toBe(100);
    expect(fullCapped.goldBonusPct).toBe(100);
    expect(fullCapped.xpMult).toBe(2);
    expect(fullCapped.goldMult).toBe(2);
  });
});
