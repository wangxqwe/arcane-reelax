import { describe, expect, it } from 'vitest';
import { canRecycleGear, computeGearRecycleRefund, isRecyclableGearLevel } from './gearRecycle.js';
import { gearCumulativeUpgradeCost } from './gearGeneration.js';

describe('gearRecycle', () => {
  it('only allows unequipped, unlocked, unlisted non-magic-stone gear with upgrade or limit break', () => {
    expect(isRecyclableGearLevel({ upgradeLevel: 0, limitBreakPercent: 0 })).toBe(false);
    expect(isRecyclableGearLevel({ upgradeLevel: 1, limitBreakPercent: 0 })).toBe(true);
    expect(isRecyclableGearLevel({ upgradeLevel: 0, limitBreakPercent: 1 })).toBe(true);

    expect(canRecycleGear({ slot: 'head', upgradeLevel: 5, limitBreakPercent: 0, isEquipped: false, isLocked: false, isMarketListed: false })).toBe(true);
    expect(canRecycleGear({ slot: 'head', upgradeLevel: 0, limitBreakPercent: 0, isEquipped: false, isLocked: false, isMarketListed: false })).toBe(false);
    expect(canRecycleGear({ slot: 'magic_stone', upgradeLevel: 10, limitBreakPercent: 10, isEquipped: false, isLocked: false, isMarketListed: false })).toBe(false);
    expect(canRecycleGear({ slot: 'head', upgradeLevel: 5, limitBreakPercent: 0, isEquipped: true, isLocked: false, isMarketListed: false })).toBe(false);
    expect(canRecycleGear({ slot: 'head', upgradeLevel: 5, limitBreakPercent: 0, isEquipped: false, isLocked: true, isMarketListed: false })).toBe(false);
    expect(canRecycleGear({ slot: 'head', upgradeLevel: 5, limitBreakPercent: 0, isEquipped: false, isLocked: false, isMarketListed: true })).toBe(false);
  });

  it('refunds 80% of cumulative upgrade gold only (excludes relics, fragments, and base sell value)', () => {
    const spentLv5 = gearCumulativeUpgradeCost('epic', 5);
    expect(computeGearRecycleRefund({ rarity: 'epic', upgradeLevel: 5, limitBreakPercent: 0 })).toEqual({
      gold: Math.floor(spentLv5 * 0.8),
      relics: 0,
      fragments: 0,
      crystals: { legendary: 0, mythic: 0, exotic: 0 },
    });
  });

  it('refunds 80% of upgrade gold plus limit-break gold and crystals floored', () => {
    const spentLv3 = gearCumulativeUpgradeCost('arcane', 3);
    // lb = 1 => +5,000,000 gold, 2 legendary crystals, 1 mythic crystal -> 80% gives 1 legendary, 0 mythic
    expect(computeGearRecycleRefund({ rarity: 'arcane', upgradeLevel: 3, limitBreakPercent: 1 })).toEqual({
      gold: Math.floor((spentLv3 + 5_000_000) * 0.8),
      relics: 0,
      fragments: 0,
      crystals: { legendary: 1, mythic: 0, exotic: 0 },
    });

    // lb = 5 => +25,000,000 gold, 10 legendary, 5 mythic -> 80% gives 8 legendary, 4 mythic
    expect(computeGearRecycleRefund({ rarity: 'arcane', upgradeLevel: 3, limitBreakPercent: 5 })).toEqual({
      gold: Math.floor((spentLv3 + 25_000_000) * 0.8),
      relics: 0,
      fragments: 0,
      crystals: { legendary: 8, mythic: 4, exotic: 0 },
    });
  });
});
