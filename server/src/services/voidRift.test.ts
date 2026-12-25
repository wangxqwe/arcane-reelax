import { describe, it, expect } from 'vitest';
import {
  VOID_RIFT_DEPTHS,
  VOID_RIFT_FISH,
  VOID_RIFT_THEMES,
  VOID_TRUE_GOD_FISH,
  computeRiftCatchScore,
  computeRiftCatchStardust,
  computeVoidFishpediaResonance,
  getScaledThemeEffects,
  getVoidRiftWeekWindow,
  higherRiftTrophyTier,
  isIconicDraconicSpeciesName,
  isRiftDepthUnlocked,
  maxUnlockedRiftDepth,
  rollRiftFishMutation,
  weeklyRankStardustReward,
} from './voidRift.js';

describe('voidRift service', () => {
  it('defines 3 depths, 6 rotating themes, and 21 unique rift special fish (18 theme + 3 true gods)', () => {
    expect(VOID_RIFT_DEPTHS).toHaveLength(3);
    expect(VOID_RIFT_THEMES).toHaveLength(6);
    expect(VOID_RIFT_FISH).toHaveLength(21);
    expect(VOID_TRUE_GOD_FISH).toHaveLength(3);

    const ids = new Set(VOID_RIFT_FISH.map((f) => f.id));
    expect(ids.size).toBe(21);

    for (const theme of VOID_RIFT_THEMES) {
      const matching = VOID_RIFT_FISH.filter((f) => f.themeId === theme.id);
      expect(matching).toHaveLength(3);
      expect(matching.map((f) => f.rarity).sort()).toEqual(['arcane', 'exotic', 'mythic']);
    }
  });

  it('enforces exact 3转/5转/8转 Lv.5000 (or +1转 any level) unlock thresholds', () => {
    // Depth 1: 3转 Lv.5000 or 4转 any
    expect(isRiftDepthUnlocked(1, 2, 9999)).toBe(false);
    expect(isRiftDepthUnlocked(1, 3, 4999)).toBe(false);
    expect(isRiftDepthUnlocked(1, 3, 5000)).toBe(true);
    expect(isRiftDepthUnlocked(1, 4, 1)).toBe(true);

    // Depth 2: 5转 Lv.5000 or 6转 any
    expect(isRiftDepthUnlocked(2, 4, 9999)).toBe(false);
    expect(isRiftDepthUnlocked(2, 5, 4999)).toBe(false);
    expect(isRiftDepthUnlocked(2, 5, 5000)).toBe(true);
    expect(isRiftDepthUnlocked(2, 6, 1)).toBe(true);

    // Depth 3: 8转 Lv.5000 or 9转 any
    expect(isRiftDepthUnlocked(3, 7, 9999)).toBe(false);
    expect(isRiftDepthUnlocked(3, 8, 4999)).toBe(false);
    expect(isRiftDepthUnlocked(3, 8, 5000)).toBe(true);
    expect(isRiftDepthUnlocked(3, 9, 1)).toBe(true);

    expect(maxUnlockedRiftDepth(2, 5000)).toBe(0);
    expect(maxUnlockedRiftDepth(3, 5000)).toBe(1);
    expect(maxUnlockedRiftDepth(5, 5000)).toBe(2);
    expect(maxUnlockedRiftDepth(8, 5000)).toBe(3);
  });

  it('rotates themes deterministically across consecutive Beijing weeks', () => {
    const w0 = getVoidRiftWeekWindow(new Date('2026-12-14T00:00:01+08:00')); // Monday 00:00:01 CST
    const w1 = getVoidRiftWeekWindow(new Date('2026-12-21T00:00:01+08:00')); // Next Monday
    expect(w0.weekKey).toBe('2026-12-14');
    expect(w1.weekKey).toBe('2026-12-21');
    expect(w1.theme.id).toBe(w0.nextTheme.id);
    expect(w0.weekEndsAt.getTime() - w0.weekStartsAt.getTime()).toBe(7 * 24 * 3600_000);
  });

  it('guarantees mutation on pity limits (4 mythic, 3 exotic, 2 arcane) and upgrades to True God at Depth III', () => {
    const emptySet = new Set<string>();
    // Non-mutating roll increments pity
    const miss = rollRiftFishMutation({
      rarity: 'mythic',
      depth: 1,
      themeId: 'abyssal_gravity',
      pity: { mythic: 0, exotic: 0, arcane: 0 },
      discoveredFishIds: emptySet,
      rng: () => 0.99,
    });
    expect(miss.mutatedFish).toBeNull();
    expect(miss.nextPity.mythic).toBe(1);

    // 5th mythic (pity === 4) guarantees mutation even with rng = 0.99
    const hitPity = rollRiftFishMutation({
      rarity: 'mythic',
      depth: 1,
      themeId: 'abyssal_gravity',
      pity: { mythic: 4, exotic: 0, arcane: 0 },
      discoveredFishIds: emptySet,
      rng: () => 0.99,
    });
    expect(hitPity.triggeredByPity).toBe(true);
    expect(hitPity.mutatedFish?.id).toBe('rift_001');
    expect(hitPity.nextPity.mythic).toBe(0);

    // Depth III arcane upgrades to True God when rng < 0.20
    const trueGodRoll = rollRiftFishMutation({
      rarity: 'arcane',
      depth: 3,
      themeId: 'abyssal_gravity',
      pity: { mythic: 0, exotic: 0, arcane: 2 },
      discoveredFishIds: emptySet,
      rng: () => 0.05,
    });
    expect(trueGodRoll.mutatedFish?.isTrueGod).toBe(true);
    expect(trueGodRoll.nextPity.arcane).toBe(0);
  });

  it('computes Void Fishpedia Resonance tiers, scaled effects, scores, stardust, and weekly rank rewards', () => {
    expect(computeVoidFishpediaResonance(5).riftScoreBonusBp).toBe(0);
    expect(computeVoidFishpediaResonance(6).riftScoreBonusBp).toBe(1000);
    expect(computeVoidFishpediaResonance(12).riftStardustBonusBp).toBe(1000);
    const r18 = computeVoidFishpediaResonance(18);
    expect(r18.globalXpBonusBp).toBe(300);
    expect(r18.globalWeightBonusBp).toBe(300);
    expect(r18.globalHighRarityWeightBp).toBe(0);
    const r21 = computeVoidFishpediaResonance(21);
    expect(r21.globalHighRarityWeightBp).toBe(300);

    const gravityD3 = getScaledThemeEffects(VOID_RIFT_THEMES[0]!, 3);
    expect(gravityD3.weightBonusBp).toBe(2700);
    expect(gravityD3.trophyRateMultBonus).toBe(1.2);

    const trueGod = VOID_TRUE_GOD_FISH[0]!;
    expect(computeRiftCatchScore('arcane', 3, r21, trueGod)).toBeGreaterThan(2000);
    expect(computeRiftCatchStardust('arcane', 3, r21, trueGod)).toBeGreaterThan(300);

    expect(isIconicDraconicSpeciesName('苍穹古龙鱼')).toBe(true);
    expect(isIconicDraconicSpeciesName('普通小鲤鱼')).toBe(false);
    expect(weeklyRankStardustReward(1)).toBe(800);
    expect(weeklyRankStardustReward(3)).toBe(500);
    expect(weeklyRankStardustReward(10)).toBe(250);
    expect(weeklyRankStardustReward(11)).toBe(0);

    // Trophy tier must never downgrade when catching a heavier lower-tier fish
    expect(higherRiftTrophyTier('legendary_trophy', 'normal')).toBe('legendary_trophy');
    expect(higherRiftTrophyTier('trophy', 'plump')).toBe('trophy');
    expect(higherRiftTrophyTier('plump', 'trophy')).toBe('trophy');
    expect(higherRiftTrophyTier('normal', 'legendary_trophy')).toBe('legendary_trophy');
  });
});
