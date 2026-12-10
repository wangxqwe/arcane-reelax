import { describe, expect, it } from 'vitest';
import {
  pickBalancedRandomWeeklyGroup,
  WEEKLY_GROUP_MAX_SIZE,
  type WeeklyGroupOccupancy,
} from './tournamentScoring.js';

function simulateArrivals(order: Array<'human' | 'bot'>, totalEligible: number) {
  const targetGroupCount = Math.max(1, Math.ceil(totalEligible / WEEKLY_GROUP_MAX_SIZE));
  const map = new Map<number, WeeklyGroupOccupancy>();
  let seed = 42;
  const rng = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 0x100000000;
  };
  for (const kind of order) {
    const gid = pickBalancedRandomWeeklyGroup({
      isBot: kind === 'bot',
      groups: [...map.values()],
      targetGroupCount,
      rng,
    });
    const cur = map.get(gid) ?? { groupPublicId: gid, total: 0, bots: 0, humans: 0 };
    cur.total += 1;
    if (kind === 'bot') cur.bots += 1;
    else cur.humans += 1;
    map.set(gid, cur);
  }
  return [...map.values()];
}

describe('pickBalancedRandomWeeklyGroup', () => {
  it('mixes humans and bots even when all 400 bots arrive before any human', () => {
    const order: Array<'human' | 'bot'> = [
      ...Array<'bot'>(400).fill('bot'),
      ...Array<'human'>(39).fill('human'),
    ];
    const groups = simulateArrivals(order, 439);
    expect(groups.length).toBe(44);
    for (const g of groups) {
      expect(g.total).toBeLessThanOrEqual(WEEKLY_GROUP_MAX_SIZE);
      expect(g.humans).toBeLessThanOrEqual(1);
      if (g.humans > 0) expect(g.bots).toBeGreaterThanOrEqual(9);
    }
  });

  it('mixes humans and bots even when all 39 humans arrive before any bot', () => {
    const order: Array<'human' | 'bot'> = [
      ...Array<'human'>(39).fill('human'),
      ...Array<'bot'>(400).fill('bot'),
    ];
    const groups = simulateArrivals(order, 439);
    expect(groups.length).toBe(44);
    for (const g of groups) {
      expect(g.total).toBeLessThanOrEqual(WEEKLY_GROUP_MAX_SIZE);
      expect(g.humans).toBeLessThanOrEqual(1);
      if (g.humans > 0) expect(g.bots).toBeGreaterThanOrEqual(9);
    }
  });

  it('distributes 60 humans and 400 bots evenly without any all-human group', () => {
    const order: Array<'human' | 'bot'> = [
      ...Array<'bot'>(200).fill('bot'),
      ...Array<'human'>(30).fill('human'),
      ...Array<'bot'>(200).fill('bot'),
      ...Array<'human'>(30).fill('human'),
    ];
    const groups = simulateArrivals(order, 460);
    expect(groups.length).toBe(46);
    for (const g of groups) {
      expect(g.total).toBe(WEEKLY_GROUP_MAX_SIZE);
      expect(g.humans).toBeGreaterThanOrEqual(1);
      expect(g.humans).toBeLessThanOrEqual(2);
      expect(g.bots).toBeGreaterThanOrEqual(8);
    }
  });
});
