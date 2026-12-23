import { describe, expect, it } from 'vitest';
import {
  applySpiritExpProgress,
  applyStarShardsProgress,
  computeCompanionModifiers,
  computeEffectiveDispatchDurationMs,
  computeEffectiveDispatchRations,
  expRequiredForSpiritLevel,
  maxTraitSlotsForSpirit,
  NORMAL_EGG_HARD_PITY,
  rollSpiritEggDrop,
  rollTrophyCastSpiritBonus,
  SEA_SPIRIT_SPECIES,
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
});
