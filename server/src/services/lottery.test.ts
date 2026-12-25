import { describe, expect, it } from 'vitest';
import {
  formatLotteryRewardText,
  normalizeLotteryTiers,
  selectLotteryWinners,
  type LotteryCandidate,
} from './lottery.js';

describe('lottery tier normalization & reward formatting', () => {
  it('normalizes multi-tier lottery rewards and formats readable text', () => {
    const tiers = normalizeLotteryTiers([
      {
        name: '特等奖',
        winnerCount: 1,
        badgeColor: 'gold',
        rewards: {
          gold: 500000,
          relics: 2000,
          fragments: 100,
          chestId: 'arcane_gear_chest',
          chestQuantity: 2,
          itemId: 'arcane_guidance',
          itemQuantity: 1,
          customText: '定制限定礼盒',
        },
      },
      {
        name: '二等奖',
        winnerCount: 3,
        badgeColor: 'violet',
        rewards: {
          gold: 100000,
          itemId: 'event_red_packet',
          itemQuantity: 5,
        },
      },
    ]);

    expect(tiers).toHaveLength(2);
    expect(tiers[0]!.winnerCount).toBe(1);
    expect(tiers[0]!.rewards.chestId).toBe('arcane_gear_chest');
    expect(formatLotteryRewardText(tiers[0]!.rewards)).toBe(
      '500,000 金币 + 2,000 遗物 + 100 奥秘碎片 + 奥术宝箱 ×2 + 奥秘指引 ×1 + 定制限定礼盒',
    );
    expect(formatLotteryRewardText(tiers[1]!.rewards)).toBe('100,000 金币 + 活动红包 ×5');
  });

  it('rejects empty tiers or tiers without any reward', () => {
    expect(() => normalizeLotteryTiers([])).toThrow();
    expect(() => normalizeLotteryTiers([{ name: '空奖', winnerCount: 1, rewards: {} }])).toThrow();
    expect(() => normalizeLotteryTiers([{ name: '零人奖', winnerCount: 0, rewards: { gold: 100 } }])).toThrow();
  });
});

describe('selectLotteryWinners', () => {
  const tiers = normalizeLotteryTiers([
    { id: 't1', name: '一等奖', winnerCount: 1, badgeColor: 'gold', rewards: { relics: 1000 } },
    { id: 't2', name: '二等奖', winnerCount: 2, badgeColor: 'violet', rewards: { relics: 500 } },
    { id: 't3', name: '三等奖', winnerCount: 3, badgeColor: 'cyan', rewards: { gold: 50000 } },
  ]);

  it('draws unique winners without replacement across all tiers', () => {
    const candidates: LotteryCandidate[] = Array.from({ length: 20 }, (_, i) => ({
      playerId: `player_${i + 1}`,
      ticketNo: i + 1,
    }));
    // Include a duplicate candidate to verify deduplication.
    candidates.push({ playerId: 'player_1', ticketNo: 1 });

    let seed = 42;
    const deterministicRand = (max: number) => {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      return seed % max;
    };

    const winners = selectLotteryWinners(candidates, tiers, deterministicRand);
    expect(winners).toHaveLength(6);

    const uniqueIds = new Set(winners.map((w) => w.playerId));
    expect(uniqueIds.size).toBe(6);

    expect(winners.filter((w) => w.tierRank === 1)).toHaveLength(1);
    expect(winners.filter((w) => w.tierRank === 2)).toHaveLength(2);
    expect(winners.filter((w) => w.tierRank === 3)).toHaveLength(3);
  });

  it('prioritizes higher tiers when fewer candidates than total prize slots', () => {
    const candidates: LotteryCandidate[] = [
      { playerId: 'p1', ticketNo: 1 },
      { playerId: 'p2', ticketNo: 2 },
    ];
    const winners = selectLotteryWinners(candidates, tiers, () => 0);
    expect(winners).toHaveLength(2);
    expect(winners[0]!.tierName).toBe('一等奖');
    expect(winners[1]!.tierName).toBe('二等奖');
    expect(new Set(winners.map((w) => w.playerId)).size).toBe(2);
  });

  it('returns empty array when no candidates participated', () => {
    expect(selectLotteryWinners([], tiers)).toEqual([]);
  });
});
