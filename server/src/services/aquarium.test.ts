import { describe, it, expect } from 'vitest';
import {
  AQUARIUM_BONUS_CAPS,
  AQUARIUM_HALL_TIERS,
  AQUARIUM_MAX_HARVEST_HOURS,
  AQUARIUM_THEMES,
  aggregateAquariumTankBonuses,
  aquariumEntryKey,
  buildActiveBonusesSummary,
  computeAquariumFishBonuses,
  computeAquariumFishScore,
  computeAquariumHallTier,
  computeAquariumHarvestPreview,
  computeFishWeightBonusMultiplier,
  computeGuardianSpiritBonusAmp,
  computeGuardianSpiritScore,
  doesFishMatchAquariumTheme,
  evaluateTankSynergies,
} from './aquarium.js';

describe('Arcane Aquarium service pure logic', () => {
  it('computes per-fish direct XP, Gold, Treasure, High-Rarity, Weight, Trophy, and Variant bonuses from fish quality and weight', () => {
    const lightCommon = computeAquariumFishBonuses({
      rarity: 'common',
      weightGrams: 1200,
      source: 'normal',
      trophyTier: 'normal',
      themeMatch: false,
    });
    const heavyCommon = computeAquariumFishBonuses({
      rarity: 'common',
      weightGrams: 12_000,
      source: 'normal',
      trophyTier: 'normal',
      themeMatch: false,
    });
    const heavyArcaneGiant = computeAquariumFishBonuses({
      rarity: 'arcane',
      weightGrams: 540_000,
      source: 'variant',
      trophyTier: 'legendary_trophy',
      themeMatch: true,
    });

    // Weight continuously increases bonuses even for the exact same rarity & tier
    expect(heavyCommon.weightMultiplier).toBeGreaterThan(lightCommon.weightMultiplier);
    expect(heavyCommon.xpPct).toBeGreaterThan(lightCommon.xpPct);
    expect(heavyCommon.goldPct).toBeGreaterThan(lightCommon.goldPct);

    // Quality + heavy weight + variant + legendary giant scales meaningfully
    expect(heavyArcaneGiant.xpPct).toBeGreaterThan(5);
    expect(heavyArcaneGiant.goldPct).toBeGreaterThan(5);
    expect(heavyArcaneGiant.treasurePct).toBeGreaterThan(3);
    expect(heavyArcaneGiant.highRarityPct).toBeGreaterThan(2);
    expect(heavyArcaneGiant.trophyRatePct).toBeGreaterThan(4);
    expect(heavyArcaneGiant.variantRatePct).toBeGreaterThan(3);

    const w0 = computeFishWeightBonusMultiplier(0, 'normal');
    const w500 = computeFishWeightBonusMultiplier(500_000, 'trophy');
    expect(w0.totalMult).toBe(1);
    expect(w500.totalMult).toBeGreaterThan(2.5);
  });

  it('aggregates tank bonuses with synergy + guardian amplification and enforces anti-inflation global caps', () => {
    const f1 = computeAquariumFishBonuses({
      rarity: 'arcane',
      weightGrams: 500_000,
      source: 'variant',
      trophyTier: 'legendary_trophy',
      themeMatch: true,
    });
    const guardianAmp = computeGuardianSpiritBonusAmp({ tier: 'legendary', level: 50, stars: 5, isShiny: true });
    expect(guardianAmp).toBe(0.15);

    const tank = aggregateAquariumTankBonuses(
      Array.from({ length: 12 }, () => ({ bonuses: f1, bestWeightGrams: 500_000 })),
      90,
      guardianAmp,
    );
    expect(tank.ampMult).toBe(1.6); // 1 + 0.45 + 0.15
    expect(tank.totalWeightGrams).toBe(6_000_000);

    // Clamping enforces caps cleanly across 3 full endgame tanks
    const capped = buildActiveBonusesSummary(
      {
        xpBonusPct: tank.xpPct * 3,
        goldBonusPct: tank.goldPct * 3,
        treasureBonusPct: tank.treasurePct * 3,
        highRarityBonusPct: tank.highRarityPct * 3,
        weightBonusPct: tank.weightPct * 3,
        trophyRateBonusPct: tank.trophyRatePct * 3,
        variantRateBonusPct: tank.variantRatePct * 3,
        displayedFishCount: 36,
        totalWeightGrams: tank.totalWeightGrams * 3,
      },
      25_000,
    );
    expect(capped.xpBonusPct).toBe(AQUARIUM_BONUS_CAPS.xpBonusPct);
    expect(capped.goldBonusPct).toBe(AQUARIUM_BONUS_CAPS.goldBonusPct);
    expect(capped.treasureBonusPct).toBe(AQUARIUM_BONUS_CAPS.treasureBonusPct);
    expect(capped.highRarityBonusPct).toBe(AQUARIUM_BONUS_CAPS.highRarityBonusPct);
    expect(capped.weightBonusPct).toBe(AQUARIUM_BONUS_CAPS.weightBonusPct);
    expect(capped.trophyRateBonusPct).toBe(AQUARIUM_BONUS_CAPS.trophyRateBonusPct);
    expect(capped.variantRateBonusPct).toBe(AQUARIUM_BONUS_CAPS.variantRateBonusPct);
    expect(capped.xpMult).toBeCloseTo(1 + AQUARIUM_BONUS_CAPS.xpBonusPct / 100, 5);
    expect(capped.goldMult).toBeCloseTo(1 + AQUARIUM_BONUS_CAPS.goldBonusPct / 100, 5);
  });

  it('computes fish scores scaling across rarity, source (normal/variant/rift), trophy crowns, weight, and theme match', () => {
    const baseNormal = computeAquariumFishScore({
      rarity: 'legendary',
      source: 'normal',
      trophyTier: 'normal',
      themeMatch: false,
      weightGrams: 0,
    });
    const heavierNormal = computeAquariumFishScore({
      rarity: 'legendary',
      source: 'normal',
      trophyTier: 'normal',
      themeMatch: false,
      weightGrams: 80_000,
    });
    const variantTrophy = computeAquariumFishScore({
      rarity: 'legendary',
      source: 'variant',
      trophyTier: 'trophy',
      themeMatch: true,
      weightGrams: 0,
    });
    expect(baseNormal).toBe(150);
    expect(heavierNormal).toBeGreaterThan(baseNormal);
    expect(variantTrophy).toBe(621);
  });

  it('evaluates theme matches across all 6 aquatic themes accurately', () => {
    expect(AQUARIUM_THEMES).toHaveLength(6);
    expect(doesFishMatchAquariumTheme(
      { biomeId: 'b_002', rarity: 'fine', name: '溪鳟', source: 'normal', variantType: null, trophyTier: 'normal' },
      'coral_sunlight',
    )).toBe(true);
    expect(doesFishMatchAquariumTheme(
      { biomeId: 'b_005', rarity: 'rare', name: '碧鳞鱼', source: 'variant', variantType: 'starlight', trophyTier: 'normal' },
      'starlight_sanctuary',
    )).toBe(true);
    expect(doesFishMatchAquariumTheme(
      { biomeId: 'b_003', rarity: 'epic', name: '古鲤', source: 'normal', variantType: null, trophyTier: 'trophy' },
      'gilded_palace',
    )).toBe(true);
    expect(doesFishMatchAquariumTheme(
      { biomeId: 'void_rift', rarity: 'mythic', name: '裂隙幽鲸', source: 'rift', variantType: null, trophyTier: 'normal' },
      'void_starfield',
    )).toBe(true);
  });

  it('scores guardian Sea Spirits by tier, level, stars, and shiny status', () => {
    const baseFine = computeGuardianSpiritScore({ tier: 'fine', level: 1, stars: 0, isShiny: false });
    const shinyLegend = computeGuardianSpiritScore({ tier: 'legendary', level: 50, stars: 5, isShiny: true });
    expect(baseFine).toBe(120);
    expect(shinyLegend).toBe(1285);
  });

  it('activates multiple tank synergies including upgraded Legendary Giant Parade, 4-Hue Symphony, and Spirit Affinity', () => {
    const res = evaluateTankSynergies({
      guardianAffinityVariant: 'starlight',
      guardianScore: 400,
      entries: [
        { biomeId: 'b_001', rarity: 'legendary', source: 'variant', variantType: 'starlight', trophyTier: 'legendary_trophy', itemScore: 900 },
        { biomeId: 'b_002', rarity: 'mythic', source: 'variant', variantType: 'starlight', trophyTier: 'trophy', itemScore: 800 },
        { biomeId: 'b_003', rarity: 'exotic', source: 'variant', variantType: 'glaze', trophyTier: 'trophy', itemScore: 1000 },
        { biomeId: 'b_004', rarity: 'arcane', source: 'variant', variantType: 'gilded_tide', trophyTier: 'normal', itemScore: 1200 },
        { biomeId: 'b_005', rarity: 'rare', source: 'variant', variantType: 'abyss_shade', trophyTier: 'normal', itemScore: 100 },
        { biomeId: 'void_rift', rarity: 'mythic', source: 'rift', variantType: null, trophyTier: 'normal', itemScore: 500 },
        { biomeId: 'void_rift', rarity: 'arcane', source: 'rift', variantType: null, trophyTier: 'normal', itemScore: 1400 },
      ],
    });

    const activeIds = new Set(res.synergies.filter((s) => s.active).map((s) => s.id));
    expect(activeIds.has('giant_parade')).toBe(true);
    expect(res.synergies.find((s) => s.id === 'giant_parade')?.upgraded).toBe(true);
    expect(res.synergies.find((s) => s.id === 'giant_parade')?.bonusPct).toBe(28);
    expect(activeIds.has('four_hue_symphony')).toBe(true);
    expect(activeIds.has('spirit_affinity')).toBe(true);
    expect(activeIds.has('void_sanctuary')).toBe(true);
    expect(activeIds.has('apex_curators')).toBe(true);
    expect(activeIds.has('diverse_waters')).toBe(true);
    expect(activeIds.has('native_biome')).toBe(false);
    expect(res.totalSynergyBonusPct).toBe(105);
    expect(res.baseScore).toBe(6300);
    expect(res.finalScore).toBe(Math.round(6300 * 2.05));
  });

  it('computes hall prestige tiers and caps offline harvest at 24 hours', () => {
    expect(AQUARIUM_HALL_TIERS).toHaveLength(6);
    const lv0 = computeAquariumHallTier(120);
    expect(lv0.level).toBe(0);

    const lv6 = computeAquariumHallTier(35_000);
    expect(lv6.level).toBe(6);
    expect(lv6.nextLevelRequiredScore).toBeNull();

    const now = new Date('2026-12-23T18:00:00Z');
    const longAgo = new Date('2026-12-20T18:00:00Z');
    const harvest = computeAquariumHarvestPreview(16_000, longAgo, now);
    expect(harvest.elapsedMinutes).toBe(AQUARIUM_MAX_HARVEST_HOURS * 60);
    expect(harvest.progressPct).toBe(100);
    expect(harvest.pendingPearl).toBe(harvest.pearlPerHour * 24);
    expect(harvest.pendingGleam).toBe(harvest.gleamPerHour * 24);
    expect(harvest.pendingDew).toBe(36);
    expect(harvest.canHarvest).toBe(true);

    expect(aquariumEntryKey({ source: 'normal', fishId: 'f1' })).not.toBe(
      aquariumEntryKey({ source: 'variant', fishId: 'f1', variantType: 'starlight' }),
    );
  });
});
