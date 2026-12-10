import { gearCumulativeUpgradeCost } from './gearGeneration.js';

export const GEAR_RECYCLE_REFUND_RATE = 0.8;
export const LIMIT_BREAK_GOLD_PER_LEVEL = 5_000_000;
export const LIMIT_BREAK_LEGENDARY_CRYSTAL_PER_LEVEL = 2;
export const LIMIT_BREAK_MYTHIC_CRYSTAL_PER_LEVEL = 1;

export interface GearRecycleLevelInput {
  upgradeLevel?: number | null;
  limitBreakPercent?: number | null;
}

export interface GearRecycleEligibilityInput extends GearRecycleLevelInput {
  slot: string;
  isEquipped: boolean;
  isLocked: boolean;
  isMarketListed: boolean;
}

export interface GearRecycleRefundResult {
  gold: number;
  relics: number;
  fragments: number;
  crystals: {
    legendary: number;
    mythic: number;
    exotic: number;
  };
}

export function isRecyclableGearLevel(gear: GearRecycleLevelInput): boolean {
  return (Number(gear.upgradeLevel ?? 0) > 0) || (Number(gear.limitBreakPercent ?? 0) > 0);
}

export function canRecycleGear(gear: GearRecycleEligibilityInput): boolean {
  return (
    gear.slot !== 'magic_stone'
    && !gear.isEquipped
    && !gear.isLocked
    && !gear.isMarketListed
    && isRecyclableGearLevel(gear)
  );
}

/**
 * Compute the 80% refund for gear enhancement (upgrade levels +1..+10 and limit-break 1%..20%).
 * Quality reroll, stat/affix reroll, slot reroll costs, and base gear sell value are excluded.
 */
export function computeGearRecycleRefund(gear: {
  rarity: string;
  upgradeLevel?: number | null;
  limitBreakPercent?: number | null;
}): GearRecycleRefundResult {
  const upgradeLevel = Math.max(0, Math.min(10, Math.floor(Number(gear.upgradeLevel ?? 0))));
  const limitBreak = Math.max(0, Math.min(20, Math.floor(Number(gear.limitBreakPercent ?? 0))));

  const upgradeGoldSpent = gearCumulativeUpgradeCost(gear.rarity, upgradeLevel);
  const limitBreakGoldSpent = limitBreak * LIMIT_BREAK_GOLD_PER_LEVEL;

  return {
    gold: Math.floor((upgradeGoldSpent + limitBreakGoldSpent) * GEAR_RECYCLE_REFUND_RATE),
    relics: 0,
    fragments: 0,
    crystals: {
      legendary: Math.floor(limitBreak * LIMIT_BREAK_LEGENDARY_CRYSTAL_PER_LEVEL * GEAR_RECYCLE_REFUND_RATE),
      mythic: Math.floor(limitBreak * LIMIT_BREAK_MYTHIC_CRYSTAL_PER_LEVEL * GEAR_RECYCLE_REFUND_RATE),
      exotic: 0,
    },
  };
}
