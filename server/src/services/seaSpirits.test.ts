import { describe, expect, it } from 'vitest';
import {
  applySpiritExpProgress,
  applyStarShardsProgress,
  computeCompanionModifiers,
  computeDispatchFishingProfile,
  computeEffectiveDispatchDurationMs,
  computeEffectiveDispatchRations,
  DISPATCH_DURATIONS,
  expRequiredForSpiritLevel,
  maxTraitSlotsForSpirit,
  NORMAL_EGG_HARD_PITY,
  RATION_GOLD_PER_POINT,
  rollSpiritEggDrop,
  rollTrophyCastSpiritBonus,
  SEA_SPIRIT_SPECIES,
  simulateDispatchFishing,
  SPIRIT_MAX_LEVEL,
} from './seaSpirits.js';

describe('seaSpirits service', () => {
  it('defines 8 core species spanning all 4 ecological variants across fine and legendary tiers', () => {
    expect(SEA_SPIRIT_SPECIES).toHaveLength(8);
    const fine = SEA_SPIRIT_SPECIES.filter((s) => s.tier === 'fine');
    const legendary = SEA_SPIRIT_SPECIES.filter((s) => s.tier === 'legendary');
    expect(fine).toHaveLength(4);
    expect(legendary).toHaveLength(4);
    expect(new Set(fine.map((s) => s.affinityVariant)).size).toBe(4);
    expect(new Set(legendary.map((s) => s.affinityVariant)).size).toBe(4);
  });

  it('enforces egg hard pity and high-biome rare egg eligibility', () => {
    const hit = rollSpiritEggDrop({
      eggDryCasts: NORMAL_EGG_HARD_PITY - 1,
      biomeId: 'b_001',
      rng: () => 0.9999,
    });
    expect(hit.normalEggDropped).toBe(true);
    expect(hit.rareEggDropped).toBe(false);
    expect(hit.nextEggDryCasts).toBe(0);

    const lowBiomeRare = rollSpiritEggDrop({
      eggDryCasts: 0,
      biomeId: 'b_001',
      rng: () => 0.000001,
    });
    expect(lowBiomeRare.normalEggDropped).toBe(true);
    expect(lowBiomeRare.rareEggDropped).toBe(false);

    const highBiomeRare = rollSpiritEggDrop({
      eggDryCasts: 0,
      biomeId: 'b_015',
      rng: () => 0.000001,
    });
    expect(highBiomeRare.rareEggDropped).toBe(true);
  });

  it('upgrades stars with duplicate shards and converts 5-star overflow into spirit marks', () => {
    const up1 = applyStarShardsProgress(0, 0, 1, 'fine');
    expect(up1.stars).toBe(1);
    expect(up1.starShards).toBe(0);
    expect(up1.overflowMarks).toBe(0);

    const upFull = applyStarShardsProgress(0, 0, 1 + 2 + 3 + 4 + 6 + 2, 'legendary');
    expect(upFull.stars).toBe(5);
    expect(upFull.starShards).toBe(0);
    expect(upFull.overflowMarks).toBe(80);
  });

  it('stops level progression at breakthrough gates (Lv.10/20/30/40/50) without losing cap detection', () => {
    const hugeXp = 10_000_000;
    const res = applySpiritExpProgress(1, 0, hugeXp);
    expect(res.level).toBe(10);
    expect(res.cappedAtBreakthrough).toBe(true);
    expect(res.exp).toBe(expRequiredForSpiritLevel(10));

    const maxRes = applySpiritExpProgress(51, 0, hugeXp);
    expect(maxRes.level).toBe(SPIRIT_MAX_LEVEL);
    expect(maxRes.exp).toBe(0);
    expect(maxRes.cappedAtBreakthrough).toBe(false);
  });

  it('computes trait slots, companion modifiers, and dispatch reductions accurately', () => {
    expect(maxTraitSlotsForSpirit('fine', 0, false)).toBe(1);
    expect(maxTraitSlotsForSpirit('fine', 3, false)).toBe(2);
    expect(maxTraitSlotsForSpirit('fine', 3, true)).toBe(3);
    expect(maxTraitSlotsForSpirit('legendary', 0, false)).toBe(2);
    expect(maxTraitSlotsForSpirit('legendary', 0, true)).toBe(3);

    const mods = computeCompanionModifiers({
      id: 'sp-1',
      speciesId: 'astral_whale',
      nickname: null,
      isShiny: true,
      level: 60,
      stars: 5,
      traits: [
        { id: 'variant_scent', tier: 'legendary', value: 35 },
        { id: 'giant_buddy', tier: 'epic', value: 3.5 },
      ],
    });
    expect(mods.affinityVariant).toBe('starlight');
    expect(mods.variantRateMult).toBeCloseTo(1.73, 2);
    expect(mods.weightMult).toBeCloseTo(1.035, 3);
    expect(mods.trophyRateMult).toBeCloseTo(1.48, 2); // 0.22 + 0.05 shiny + 0.21 giant_buddy
    expect(mods.extraPityChanceByWeather('arcane_surge')).toBe(0.25);
    expect(mods.extraPityChanceByWeather('rain')).toBe(0);

    const trophyBonus = rollTrophyCastSpiritBonus({ trophyTier: 'trophy', biomeId: 'b_005', rng: () => 0.01 });
    expect(trophyBonus.spiritDewAdded).toBe(2);
    expect(trophyBonus.eggPityAdvance).toBe(15);
    expect(trophyBonus.normalEggDropped).toBe(true);

    const legBonus = rollTrophyCastSpiritBonus({ trophyTier: 'legendary_trophy', biomeId: 'b_016', rng: () => 0.1 });
    expect(legBonus.spiritDewAdded).toBe(12);
    expect(legBonus.phantomGleamAdded).toBe(120);
    expect(legBonus.rareEggDropped).toBe(true);

    const reducedMs = computeEffectiveDispatchDurationMs(8, 'amber_turtle', [
      { id: 'swift_voyage', tier: 'legendary', value: 18 },
    ]);
    // 15% + 18% = 33% reduction on 8h
    expect(reducedMs).toBe(Math.round(8 * 3600_000 * 0.67));

    const rations = computeEffectiveDispatchRations(100, [
      { id: 'light_rations', tier: 'epic', value: 25 },
    ]);
    expect(rations).toBe(75);
  });

  it('computes realistic time-based dispatch casts and inherited luck profile', () => {
    expect(RATION_GOLD_PER_POINT).toBe(2000);
    expect(DISPATCH_DURATIONS.map((d) => d.variantRolls)).toEqual([2, 4, 6]);

    // Lv.1 0★ non-preferred non-shiny: 18s/cast, 20% luck inheritance
    const rookie = computeDispatchFishingProfile({
      durationHours: 12,
      level: 1,
      stars: 0,
      isShiny: false,
      isPreferredBiome: false,
      playerTotalLuck: 10_000,
    });
    expect(rookie.castIntervalSec).toBe(18);
    expect(rookie.totalCasts).toBe(2400);
    expect(rookie.luckInheritPct).toBe(20);
    expect(rookie.inheritedLuck).toBe(2000);

    // Lv.60 5★ preferred shiny: capped at 12s/cast (3600 casts/12h), 65% luck inheritance
    const maxed = computeDispatchFishingProfile({
      durationHours: 12,
      level: 60,
      stars: 5,
      isShiny: true,
      isPreferredBiome: true,
      playerTotalLuck: 20_000,
    });
    expect(maxed.castIntervalSec).toBe(12);
    expect(maxed.totalCasts).toBe(3600);
    expect(maxed.luckInheritPct).toBe(65);
    expect(maxed.inheritedLuck).toBe(13_000);
  });

  it('simulates 1-fish-per-cast dispatch fishing with inherited luck, catch-up bias, and trophies', () => {
    const biomeFish = [
      { id: 'f_common_1', name: '普通鱼1', rarity: 'common' },
      { id: 'f_common_2', name: '普通鱼2', rarity: 'common' },
      { id: 'f_rare_1', name: '稀有鱼1', rarity: 'rare' },
      { id: 'f_legend_1', name: '传说鱼1', rarity: 'legendary' },
      { id: 'f_exotic_1', name: '奇异鱼1', rarity: 'exotic' },
      { id: 'f_arcane_1', name: '奥秘鱼1', rarity: 'arcane' },
    ];
    let seed = 123456;
    const rng = () => {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      return seed / 4294967296;
    };
    const res = simulateDispatchFishing({
      totalCasts: 2400,
      inheritedLuck: 15_000,
      biomeFish,
      discoveredFishIds: new Set(['f_common_1']),
      neededMasteryFishIds: new Set(['f_common_2']),
      masteryHunterPct: 25,
      biomeOrderIndex: 10,
      weightMult: 1.05,
      trophyRateMult: 2.0,
      rng,
    });
    const sumQty = Array.from(res.fishAgg.values()).reduce((s, x) => s + x.qty, 0);
    expect(sumQty).toBe(2400);
    // f_common_2 has catch-up bias vs f_common_1
    expect((res.fishAgg.get('f_common_2')?.qty ?? 0)).toBeGreaterThan(res.fishAgg.get('f_common_1')?.qty ?? 0);
    expect(res.rarityCounts.legendary ?? 0).toBeGreaterThan(0);
    expect(res.trophiesFound.length).toBeGreaterThan(0);
  });
});
