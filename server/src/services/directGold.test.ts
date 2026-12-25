import { describe, expect, it } from 'vitest';
import { stackedBuffs } from './buffs.js';
import { directGoldTerms, goldPreview, rollDirectGold } from './directGold.js';

const defaults = {
  biome: { directGoldMin: 50, directGoldMax: 100, valueMultiplier: 1 },
  weatherId: 'clear', intelligence: 0, endurance: 0, effects: {}, reincarnation: {},
  bonuses: stackedBuffs({ playerBuffs: [], globalBuffs: [] }, 1),
  fortuneBait: false, compassMult: 1, bondPct: 0, aquariumMult: 1,
};
const global = { buffType: 'gold', bonusBasisPoints: 5000, startsAt: new Date(0), endsAt: new Date(20), eventMeta: null };
const event = { ...global, eventMeta: { mode: 'manual' } };
function check(changes: Partial<Parameters<typeof goldPreview>[0]>, low: number, high: number) {
  const input = { ...defaults, ...changes };
  const terms = directGoldTerms(input);
  const preview = goldPreview(input);
  expect(preview.directGoldMin).toBe(low);
  expect(preview.directGoldMax).toBe(high);
  expect(rollDirectGold(terms, 0)).toBe(low);
  expect(rollDirectGold(terms, 1 - Number.EPSILON)).toBe(high);
  return preview;
}

describe('direct gold preview and cast settlement', () => {
  it('floors biome scaling before flat character bonuses', () => {
    check({ biome: { ...defaults.biome, valueMultiplier: 1.8 } }, 90, 180);
    check({ biome: { ...defaults.biome, valueMultiplier: 1.05 }, endurance: 151, intelligence: 149 }, 57, 105);
  });
  it('multiplies map mastery separately from tree, global and aquarium buffs', () => {
    const bonuses = stackedBuffs({ globalBuffs: [global], playerBuffs: [] }, 1, { goldBonusBp: 2000 });
    check({ effects: { mapDirectGoldBonusBasisPoints: 1000 }, bonuses, aquariumMult: 2 }, 187, 374);
  });
  it('adds the tree to regular boosts and keeps events separate', () => {
    const bonuses = stackedBuffs({ globalBuffs: [global, event], playerBuffs: [] }, 1, { goldBonusBp: 2000 });
    const p = check({
      biome: { ...defaults.biome, valueMultiplier: 1.3 }, weatherId: 'gilded_current', weatherBonus: [300, 500],
      intelligence: 3000, endurance: 180, effects: { mapDirectGoldBonusBasisPoints: 1000 }, bonuses, aquariumMult: 2,
    }, 2075, 4095);
    expect([p.intelligence, p.weatherMax, p.max]).toEqual([100, 500, 730]);
    expect([p.regular, p.event, p.multiplier]).toEqual([1.7, 1.5, 5.61]);
  });
  it('uses rift floors instead of map scaling for each depth', () => {
    for (const riftMult of [1.85, 1.9, 2.05]) {
      check({ biome: { ...defaults.biome, valueMultiplier: 1.8 }, riftMult },
        Math.floor(580 * riftMult), Math.floor(880 * riftMult));
    }
  });
  it('combines the fixed bonuses and clamps an inverted range', () => {
    const effects = { directGoldMinBonus: 20, directGoldMaxBonus: 40, gildedGoldMinBonus: 10, gildedGoldMaxBonus: 50 };
    const reincarnation = { gold_floor: 30, gold_ceiling: 60 };
    check({ effects, reincarnation }, 100, 200);
    check({ effects, reincarnation, weatherBonus: [300, 500] }, 410, 750);
    check({ effects: { directGoldMinBonus: 90 } }, 140, 140);
  });
  it('applies variant fishpedia multiplier as an independent zone', () => {
    const p = check({ aquariumMult: 2, variantMult: 1.5 }, 150, 300);
    expect(p.variant).toBe(1.5);
    expect(p.multiplier).toBeCloseTo(3, 6);
  });
  it('preserves the original floating point order for every value in the interval', () => {
    const bonuses = stackedBuffs({ globalBuffs: [global, event], playerBuffs: [] }, 1);
    const t = directGoldTerms({ ...defaults, bonuses, fortuneBait: true, compassMult: 0.95, bondPct: 12,
      aquariumMult: 1.625, effects: { mapDirectGoldBonusBasisPoints: 4750 } });
    for (let i = 0; i <= 50; i++) {
      const expected = Math.floor((50 + i) * 1.475 * 2.25 * 1.2 * (0.95 * 1.12 * 1.625));
      expect(rollDirectGold(t, (i + 0.5) / 51)).toBe(expected);
    }
  });
});
