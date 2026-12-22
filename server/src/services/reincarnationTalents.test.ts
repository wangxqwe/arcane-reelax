import { describe, expect, it } from 'vitest';
import { REINCARNATION_TALENTS } from '../config/reincarnationTalents.js';
import { computeBiomeNextMasteryTargetFishByRarity } from './mastery.js';
import {
  computePartyFleetXpBonusBasisPoints,
  maybeRerollMasteryTargetFish,
  reincarnationEffectiveLevel,
  reincarnationLevelPoints,
  reincarnationTalentCost,
  reincarnationTalentEffects,
  rollDailyCheckInTalentArtifacts,
  rollDailyCheckInTalentFish,
  validateReincarnationRanks,
} from './reincarnationTalents.js';

describe('live reincarnation talent parity', () => {
  it('uses segmented level multipliers', () => {
    expect(reincarnationEffectiveLevel(15_000)).toBe(15_000);
    expect(reincarnationEffectiveLevel(16_500)).toBe(17_000);
    expect(reincarnationEffectiveLevel(17_500)).toBe(19_500);
    expect(reincarnationEffectiveLevel(18_500)).toBe(23_500);
    expect(reincarnationLevelPoints(16_500)).toBe(4);
    expect(reincarnationLevelPoints(17_500)).toBe(9);
  });

  it('charges the per-node live point costs', () => {
    expect(reincarnationTalentCost({ origin: 1, strength_1: 1 })).toBe(2);
    expect(reincarnationTalentCost({ origin: 1, strength_1: 2 })).toBe(4);
  });

  it('validates prerequisites only for selected nodes', () => {
    expect(validateReincarnationRanks({ origin: 1 })).toEqual({ origin: 1 });
    expect(validateReincarnationRanks({ origin: 1, strength_1: 1 })).toEqual({ origin: 1, strength_1: 1 });
    expect(() => validateReincarnationRanks({ origin: 1, strength_base_2: 1 })).toThrow();
  });

  it('marks all 64 talent nodes available including all 10 hybrid combination talents', () => {
    const unavailable = REINCARNATION_TALENTS.nodes.filter((n) => !n.available);
    expect(unavailable).toHaveLength(0);
    expect(REINCARNATION_TALENTS.nodes.length).toBe(64);
  });

  it('allows learning and computes effects for newly enabled hybrid talents', () => {
    const ranks = validateReincarnationRanks({
      origin: 1,
      strength_1: 3,
      intelligence_1: 3,
      luck_1: 3,
      stamina_1: 3,
      strength_percent_right_1: 3,
      intelligence_percent_left_1: 3,
      intelligence_percent_right_1: 3,
      luck_percent_left_1: 3,
      luck_percent_right_1: 3,
      stamina_percent_left_1: 3,
      stamina_percent_right_1: 3,
      strength_percent_left_1: 3,
      strength_intelligence_1: 2,
      intelligence_luck_strange: 3,
      luck_stamina_pity: 5,
      stamina_strength_floor: 3,
    });
    const effects = reincarnationTalentEffects(ranks);
    expect(effects.fish_xp_per_fish).toBe(2);
    expect(effects.fish_xp_cap).toBe(50);
    expect(effects.strange_mastery_reroll).toBe(30);
    expect(effects.pity_reduction).toBe(15);
    expect(effects.low_fish_floor).toBe(3);
  });

  it('sums party fleet_xp bonus across effective crew members', () => {
    expect(computePartyFleetXpBonusBasisPoints([{ fleet_xp: 5 }, { fleet_xp: 3 }, undefined])).toBe(800);
    expect(computePartyFleetXpBonusBasisPoints([{}, null])).toBe(0);
  });

  it('rerolls non-target exotic/arcane fish once based on mastery reroll talent', () => {
    const pool = [{ id: 'f_exotic_1' }, { id: 'f_exotic_2' }];
    const alreadyTarget = maybeRerollMasteryTargetFish({
      rarity: 'exotic',
      rolledFish: pool[0]!,
      fishPool: pool,
      masteryTargetFishId: 'f_exotic_1',
      strangeMasteryRerollPct: 100,
      random: () => 0.99,
    });
    expect(alreadyTarget.rerolled).toBe(false);
    expect(alreadyTarget.fish.id).toBe('f_exotic_1');

    let calls = 0;
    const seq = [0.2, 0.0];
    const triggered = maybeRerollMasteryTargetFish({
      rarity: 'exotic',
      rolledFish: pool[1]!,
      fishPool: pool,
      masteryTargetFishId: 'f_exotic_1',
      strangeMasteryRerollPct: 50,
      random: () => seq[calls++] ?? 0,
    });
    expect(triggered.rerolled).toBe(true);
    expect(triggered.fish.id).toBe('f_exotic_1');

    const arcaneMissed = maybeRerollMasteryTargetFish({
      rarity: 'arcane',
      rolledFish: pool[1]!,
      fishPool: pool,
      masteryTargetFishId: 'f_exotic_1',
      mysteryMasteryRerollPct: 30,
      random: () => 0.8,
    });
    expect(arcaneMissed.rerolled).toBe(false);
    expect(arcaneMissed.fish.id).toBe('f_exotic_2');
  });

  it('resolves next biome mastery target fish with uncapped deterministic fallback', () => {
    const targets = [
      { id: 'b_001_exotic_lv0', biomeId: 'b_001', rarity: 'exotic', levelIndex: 0, fishId: 'e1' },
      { id: 'b_001_exotic_lv1', biomeId: 'b_001', rarity: 'exotic', levelIndex: 1, fishId: 'e2' },
    ];
    const fishByRarity = new Map<string, Array<{ id: string }>>([
      ['exotic', [{ id: 'e2' }, { id: 'e1' }, { id: 'e3' }]],
    ]);
    const next1 = computeBiomeNextMasteryTargetFishByRarity({
      biomeId: 'b_001',
      targets,
      completedTargetIds: new Set(['b_001_exotic_lv0']),
      fishByRarity,
      rarities: ['exotic'],
    });
    expect(next1.get('exotic')).toBe('e2');

    const nextFallback = computeBiomeNextMasteryTargetFishByRarity({
      biomeId: 'b_001',
      targets,
      completedTargetIds: new Set(['b_001_exotic_lv0', 'b_001_exotic_lv1']),
      fishByRarity,
      rarities: ['exotic'],
    });
    expect(nextFallback.get('exotic')).toBe('e3');
  });

  it('rolls daily check-in talent fish uniformly across rarities and species', () => {
    const biomeFish = [
      { id: 'c1', rarity: 'common' },
      { id: 'c2', rarity: 'common' },
      { id: 'a1', rarity: 'arcane' },
    ];
    let idx = 0;
    const rolls = [0.75, 0.0]; // picks 2nd rarity ('arcane'), 1st fish ('a1')
    const picked = rollDailyCheckInTalentFish(biomeFish, 1, () => rolls[idx++] ?? 0);
    expect(picked).toHaveLength(1);
    expect(picked[0]!.id).toBe('a1');
  });

  it('rolls daily check-in talent artifacts excluding maxed ones and unlocking unowned ones', () => {
    const defs = [
      { id: 'art_maxed', maxLevel: 500 },
      { id: 'art_new', maxLevel: 500 },
    ];
    const owned = new Map<string, number>([['art_maxed', 500]]);
    const results = rollDailyCheckInTalentArtifacts(defs, owned, 3, () => 0);
    expect(results).toHaveLength(3);
    expect(results.map((r) => ({ id: r.artifact.id, level: r.newLevel, existed: r.existed }))).toEqual([
      { id: 'art_new', level: 1, existed: false },
      { id: 'art_new', level: 2, existed: true },
      { id: 'art_new', level: 3, existed: true },
    ]);
  });
});
