import { describe, expect, it } from 'vitest';
import { computeGuildTournamentReward, GUILD_TREASURY_GOLD_MULTIPLIER } from './tournamentScoring.js';

describe('computeGuildTournamentReward (3x treasury gold)', () => {
  it('uses 3x multiplier for guild treasury gold across rank tiers at 100 score', () => {
    expect(GUILD_TREASURY_GOLD_MULTIPLIER).toBe(3);
    expect(computeGuildTournamentReward(1, 100, []).treasuryGoldReward).toBe(6_000_000);
    expect(computeGuildTournamentReward(2, 100, []).treasuryGoldReward).toBe(3_600_000);
    expect(computeGuildTournamentReward(3, 100, []).treasuryGoldReward).toBe(2_400_000);
    expect(computeGuildTournamentReward(5, 100, []).treasuryGoldReward).toBe(1_500_000);
    expect(computeGuildTournamentReward(10, 100, []).treasuryGoldReward).toBe(900_000);
    expect(computeGuildTournamentReward(11, 100, []).treasuryGoldReward).toBe(450_000);
  });

  it('scales sub-100 qualifying scores proportionally and excess scores by 3x tiers', () => {
    expect(computeGuildTournamentReward(1, 9, []).qualified).toBe(false);
    expect(computeGuildTournamentReward(1, 50, []).treasuryGoldReward).toBe(3_000_000);
    // 10,000 score = 100 base + 900*4500 + 4000*3600 + 5000*2700 = 6,000,000 + 4,050,000 + 14,400,000 + 13,500,000 = 37,950,000
    expect(computeGuildTournamentReward(1, 10_000, []).treasuryGoldReward).toBe(37_950_000);
  });

  it('keeps member personal gold rewards and trophy bonuses unchanged', () => {
    const res = computeGuildTournamentReward(1, 100, [{ playerId: 'p1', contributionScore: 100 }]);
    expect(res.memberRewards.get('p1')).toBe(Math.floor((20_000 + 100 * 1_500) * 1.5));
    expect(res.trophyType).toBe('diamond');
    expect(res.trophyBonus).toBe(20);
  });
});
