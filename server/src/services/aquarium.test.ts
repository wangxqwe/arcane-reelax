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
  selectOptimalAquariumArrangement,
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

  it('auto-arrange prioritizes activating all 7 synergies (+117%) over pure high-score fish when feasible', () => {
    const pool = [
      // 4 high-score "distractor" normal fish from scattered biomes that do NOT form synergies well
      { key: 'n:d1', biomeId: 'b_010', rarity: 'legendary', source: 'normal' as const, variantType: null, bestTrophyTier: 'normal' as const, estimatedScore: 950 },
      { key: 'n:d2', biomeId: 'b_011', rarity: 'legendary', source: 'normal' as const, variantType: null, bestTrophyTier: 'normal' as const, estimatedScore: 940 },
      { key: 'n:d3', biomeId: 'b_012', rarity: 'legendary', source: 'normal' as const, variantType: null, bestTrophyTier: 'normal' as const, estimatedScore: 930 },
      { key: 'n:d4', biomeId: 'b_013', rarity: 'legendary', source: 'normal' as const, variantType: null, bestTrophyTier: 'normal' as const, estimatedScore: 920 },
      // 4 fish in biome b_001 (native_biome), including 2 starlight variants (spirit_affinity) + legendary giant + giant + apex
      { key: 'v:b1_1', biomeId: 'b_001', rarity: 'arcane', source: 'variant' as const, variantType: 'starlight' as const, bestTrophyTier: 'legendary_trophy' as const, estimatedScore: 600 },
      { key: 'v:b1_2', biomeId: 'b_001', rarity: 'exotic', source: 'variant' as const, variantType: 'starlight' as const, bestTrophyTier: 'trophy' as const, estimatedScore: 550 },
      { key: 'n:b1_3', biomeId: 'b_001', rarity: 'epic', source: 'normal' as const, variantType: null, bestTrophyTier: 'trophy' as const, estimatedScore: 300 },
      { key: 'n:b1_4', biomeId: 'b_001', rarity: 'rare', source: 'normal' as const, variantType: null, bestTrophyTier: 'normal' as const, estimatedScore: 200 },
      // 4 fish from 4 other biomes covering the remaining 3 variant hues (four_hue_symphony + diverse_waters = 5 biomes)
      { key: 'v:b2', biomeId: 'b_002', rarity: 'mythic', source: 'variant' as const, variantType: 'glaze' as const, bestTrophyTier: 'normal' as const, estimatedScore: 500 },
      { key: 'v:b3', biomeId: 'b_003', rarity: 'epic', source: 'variant' as const, variantType: 'gilded_tide' as const, bestTrophyTier: 'normal' as const, estimatedScore: 420 },
      { key: 'v:b4', biomeId: 'b_004', rarity: 'rare', source: 'variant' as const, variantType: 'abyss_shade' as const, bestTrophyTier: 'normal' as const, estimatedScore: 380 },
      { key: 'n:b5', biomeId: 'b_005', rarity: 'fine', source: 'normal' as const, variantType: null, bestTrophyTier: 'normal' as const, estimatedScore: 180 },
      // 2 Void Rift fish (void_sanctuary)
      { key: 'r:1', biomeId: 'void_rift', rarity: 'mythic', source: 'rift' as const, variantType: null, bestTrophyTier: 'normal' as const, estimatedScore: 460 },
      { key: 'r:2', biomeId: 'void_rift', rarity: 'exotic', source: 'rift' as const, variantType: null, bestTrophyTier: 'normal' as const, estimatedScore: 480 },
    ];

    const res = selectOptimalAquariumArrangement({
      available: pool,
      capacity: 12,
      fixedGuardian: null,
      idleGuardians: [
        { id: 'sp-glaze', affinityVariant: 'glaze', score: 900 },
        { id: 'sp-starlight', affinityVariant: 'starlight', score: 650 },
      ],
    });

    // Must choose the starlight spirit to activate spirit_affinity (+16%) and hit all 7/7 synergies (+117%)
    expect(res.guardianId).toBe('sp-starlight');
    expect(res.activeSynergyCount).toBe(7);
    expect(res.totalSynergyBonusPct).toBe(117);
    expect(res.chosen).toHaveLength(12);
    // Remaining 2 slots + biome-5 slot should have upgraded to highest-score distractors via 1-swap refinement
    const keys = new Set(res.chosen.map((c) => c.key));
    expect(keys.has('n:d1')).toBe(true);
    expect(keys.has('n:d2')).toBe(true);
    expect(keys.has('n:d3')).toBe(true);
  });

  it('auto-arrange picks optimal synergy subset under tight 6-slot capacity and respects fixed guardian', () => {
    const pool = [
      { key: 'v:1', biomeId: 'b_001', rarity: 'arcane', source: 'variant' as const, variantType: 'glaze' as const, bestTrophyTier: 'legendary_trophy' as const, estimatedScore: 800 },
      { key: 'v:2', biomeId: 'b_002', rarity: 'exotic', source: 'variant' as const, variantType: 'glaze' as const, bestTrophyTier: 'trophy' as const, estimatedScore: 700 },
      { key: 'v:3', biomeId: 'b_003', rarity: 'mythic', source: 'variant' as const, variantType: 'starlight' as const, bestTrophyTier: 'trophy' as const, estimatedScore: 650 },
      { key: 'v:4', biomeId: 'b_004', rarity: 'epic', source: 'variant' as const, variantType: 'gilded_tide' as const, bestTrophyTier: 'normal' as const, estimatedScore: 400 },
      { key: 'v:5', biomeId: 'b_005', rarity: 'rare', source: 'variant' as const, variantType: 'abyss_shade' as const, bestTrophyTier: 'normal' as const, estimatedScore: 350 },
      { key: 'r:1', biomeId: 'void_rift', rarity: 'mythic', source: 'rift' as const, variantType: null, bestTrophyTier: 'normal' as const, estimatedScore: 900 },
      { key: 'r:2', biomeId: 'void_rift', rarity: 'arcane', source: 'rift' as const, variantType: null, bestTrophyTier: 'normal' as const, estimatedScore: 950 },
    ];

    // With 6 slots and fixed glaze guardian:
    // 5 variants give: giant_parade(+28) + four_hue(+22) + spirit_affinity(+16) + apex(+14) + diverse_waters(+10) = +90% (5/7)
    // Plus 1 free slot takes r:2 (950 score)
    const res = selectOptimalAquariumArrangement({
      available: pool,
      capacity: 6,
      fixedGuardian: { id: 'sp-fixed', affinityVariant: 'glaze', score: 500 },
      idleGuardians: [],
    });

    expect(res.guardianId).toBe('sp-fixed');
    expect(res.activeSynergyCount).toBe(5);
    expect(res.totalSynergyBonusPct).toBe(90);
    expect(res.chosen).toHaveLength(6);
    expect(res.chosen.some((c) => c.key === 'r:2')).toBe(true);

    // If current guardian cannot activate spirit_affinity but an idle guardian can, auto-arrange switches to unlock +16%
    const switched = selectOptimalAquariumArrangement({
      available: pool,
      capacity: 6,
      fixedGuardian: { id: 'sp-unmatched', affinityVariant: 'abyss_shade', score: 900 },
      idleGuardians: [{ id: 'sp-idle-glaze', affinityVariant: 'glaze', score: 450 }],
    });
    expect(switched.guardianId).toBe('sp-idle-glaze');
    expect(switched.totalSynergyBonusPct).toBe(90);
  });

  it('grants Four-Hue Grand Slam variant specimens +25% score, +15% bonuses, 4-theme matching, and full-hue wildcard synergies', () => {
    // Score +25% and bonuses +15% on variant specimen (normal fish unaffected)
    const regularScore = computeAquariumFishScore({
      rarity: 'legendary',
      source: 'variant',
      trophyTier: 'normal',
      themeMatch: false,
      weightGrams: 0,
      isFourHueGrandSlam: false,
    });
    const gsScore = computeAquariumFishScore({
      rarity: 'legendary',
      source: 'variant',
      trophyTier: 'normal',
      themeMatch: false,
      weightGrams: 0,
      isFourHueGrandSlam: true,
    });
    expect(gsScore).toBe(Math.round(regularScore * 1.25));

    const regularBonuses = computeAquariumFishBonuses({
      rarity: 'mythic',
      weightGrams: 20_000,
      source: 'variant',
      trophyTier: 'trophy',
      themeMatch: true,
      isFourHueGrandSlam: false,
    });
    const gsBonuses = computeAquariumFishBonuses({
      rarity: 'mythic',
      weightGrams: 20_000,
      source: 'variant',
      trophyTier: 'trophy',
      themeMatch: true,
      isFourHueGrandSlam: true,
    });
    expect(gsBonuses.xpPct).toBeCloseTo(regularBonuses.xpPct * 1.15, 1);
    expect(gsBonuses.variantRatePct).toBeCloseTo(regularBonuses.variantRatePct * 1.15, 1);

    // Matches all 4 variant-affinity themes regardless of displayed hue
    const gsFish = {
      biomeId: 'b_001',
      rarity: 'rare',
      name: '普通鱼',
      source: 'variant' as const,
      variantType: 'starlight' as const,
      trophyTier: 'normal' as const,
      isFourHueGrandSlam: true,
    };
    expect(doesFishMatchAquariumTheme(gsFish, 'starlight_sanctuary')).toBe(true);
    expect(doesFishMatchAquariumTheme(gsFish, 'glaze_rainforest')).toBe(true);
    expect(doesFishMatchAquariumTheme(gsFish, 'gilded_palace')).toBe(true);
    expect(doesFishMatchAquariumTheme(gsFish, 'void_starfield')).toBe(true);

    // 1 Grand Slam fish alone activates four_hue_symphony (+22%), and 2 activate spirit_affinity (+16%) for ANY guardian!
    const synRes = evaluateTankSynergies({
      guardianAffinityVariant: 'abyss_shade',
      guardianScore: 300,
      entries: [
        { biomeId: 'b_001', rarity: 'epic', source: 'variant', variantType: 'starlight', trophyTier: 'normal', itemScore: 400, isFourHueGrandSlam: true },
        { biomeId: 'b_002', rarity: 'epic', source: 'variant', variantType: 'glaze', trophyTier: 'normal', itemScore: 400, isFourHueGrandSlam: true },
      ],
    });
    const active = new Set(synRes.synergies.filter((s) => s.active).map((s) => s.id));
    expect(active.has('four_hue_symphony')).toBe(true);
    expect(active.has('spirit_affinity')).toBe(true);

    // Auto-arrange leverages a single Grand Slam fish to unlock four_hue_symphony + spirit_affinity even without all 4 individual hues
    const arranged = selectOptimalAquariumArrangement({
      capacity: 6,
      fixedGuardian: { id: 'sp-abyss', affinityVariant: 'abyss_shade', score: 500 },
      idleGuardians: [],
      available: [
        { key: 'v:gs1', biomeId: 'b_001', rarity: 'legendary', source: 'variant', variantType: 'starlight', bestTrophyTier: 'legendary_trophy', estimatedScore: 700, isFourHueGrandSlam: true },
        { key: 'v:ab1', biomeId: 'b_002', rarity: 'epic', source: 'variant', variantType: 'abyss_shade', bestTrophyTier: 'trophy', estimatedScore: 500, isFourHueGrandSlam: false },
        { key: 'n:1', biomeId: 'b_003', rarity: 'arcane', source: 'normal', variantType: null, bestTrophyTier: 'trophy', estimatedScore: 900 },
        { key: 'n:2', biomeId: 'b_004', rarity: 'exotic', source: 'normal', variantType: null, bestTrophyTier: 'normal', estimatedScore: 850 },
        { key: 'n:3', biomeId: 'b_005', rarity: 'mythic', source: 'normal', variantType: null, bestTrophyTier: 'normal', estimatedScore: 800 },
        { key: 'n:4', biomeId: 'b_006', rarity: 'legendary', source: 'normal', variantType: null, bestTrophyTier: 'normal', estimatedScore: 750 },
        { key: 'n:5', biomeId: 'b_007', rarity: 'legendary', source: 'normal', variantType: null, bestTrophyTier: 'normal', estimatedScore: 740 },
      ],
    });
    expect(arranged.chosen.some((c) => c.key === 'v:gs1')).toBe(true);
    expect(arranged.chosen.some((c) => c.key === 'v:ab1')).toBe(true);
    // giant_parade(+28) + four_hue(+22) + spirit_affinity(+16) + apex(+14) + diverse_waters(+10) = +90%
    expect(arranged.totalSynergyBonusPct).toBe(90);
    expect(arranged.activeSynergyCount).toBe(5);
  });
});
