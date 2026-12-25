import { describe, expect, it } from 'vitest';
import { experienceToNextLevel, levelMultiplier, xpForCast } from './playerState.js';
import {
  LEVEL_BAND_EXP_MULTIPLIER,
  LEVEL_EXP_FORMULA,
  REINCARNATION_EXP_DIFFICULTY_MULTIPLIER,
} from '../constants.js';

describe('progression formulas', () => {
  it('computes increasing level requirements and applies 16k+ band scaling', () => {
    expect(experienceToNextLevel(1)).toBe(LEVEL_EXP_FORMULA(1));
    expect(experienceToNextLevel(100)).toBeGreaterThan(experienceToNextLevel(10));
    expect(experienceToNextLevel(1000)).toBeGreaterThan(experienceToNextLevel(999));
    expect(LEVEL_BAND_EXP_MULTIPLIER(15999)).toBe(1);
    expect(LEVEL_BAND_EXP_MULTIPLIER(16000)).toBe(2);
    expect(LEVEL_BAND_EXP_MULTIPLIER(17000)).toBe(3);
    expect(LEVEL_BAND_EXP_MULTIPLIER(18000)).toBe(5);
    expect(experienceToNextLevel(16000)).toBeGreaterThan(experienceToNextLevel(15999) * 1.9);
  });

  it('increases required XP linearly after each reincarnation round while leaving round 0 unchanged', () => {
    expect(REINCARNATION_EXP_DIFFICULTY_MULTIPLIER(0)).toBe(1);
    expect(REINCARNATION_EXP_DIFFICULTY_MULTIPLIER(1)).toBe(1.25);
    expect(REINCARNATION_EXP_DIFFICULTY_MULTIPLIER(2)).toBe(1.5);
    expect(REINCARNATION_EXP_DIFFICULTY_MULTIPLIER(3)).toBe(1.75);
    expect(REINCARNATION_EXP_DIFFICULTY_MULTIPLIER(8)).toBe(3);

    const r0 = experienceToNextLevel(5000, 0);
    const r1 = experienceToNextLevel(5000, 1);
    const r2 = experienceToNextLevel(5000, 2);
    const r3 = experienceToNextLevel(5000, 3);
    expect(r0).toBe(experienceToNextLevel(5000));
    expect(r1).toBe(Math.floor(r0 * 1.25));
    expect(r2).toBe(Math.floor(r0 * 1.5));
    expect(r3).toBe(Math.floor(r0 * 1.75));
  });

  it('keeps the post-1000 level multiplier monotonic', () => {
    expect(levelMultiplier(1000)).toBe(1000);
    expect(levelMultiplier(1250)).toBeGreaterThan(levelMultiplier(1000));
    expect(levelMultiplier(10000)).toBeGreaterThan(levelMultiplier(9000));
  });

  it('returns positive cast xp for every rarity', () => {
    for (const rarity of ['common','uncommon','fine','rare','epic','legendary','mythic','exotic','arcane']) {
      const xp = xpForCast({ rarity, level: 1, masteryMultiplier: 1, weatherXpMultiplier: 1, intelligence: 0, guildMultiplier: 1, shopMultiplier: 1, activityMultiplier: 1 });
      expect(xp).toBeGreaterThan(0);
    }
  });
});
