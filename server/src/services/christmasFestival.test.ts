import { describe, it, expect } from 'vitest';
import { drawFestivalRewards, newFestivalRecord, rollKings, SUPER_POOL, wishPool } from './christmasFestival.js';

describe('Christmas festival', () => {
  it('matches the published pool and caps guidance across multi-draws', () => {
    for (const pool of [wishPool(false), wishPool(true), SUPER_POOL]) {
      expect(pool.reduce((sum, d) => sum + d.bp, 0)).toBe(10000);
    }
    let hits = 0;
    for (let i = 0; i < 10000; i++) {
      hits += drawFestivalRewards(newFestivalRecord(), 1, false, () => (i + 0.5) / 10000).arcaneGuidance ?? 0;
    }
    expect(hits).toBe(30);
    const record = newFestivalRecord();
    expect(drawFestivalRewards(record, 10, false, () => .989).arcaneGuidance).toBe(1);
    expect(drawFestivalRewards(record, 10, false, () => .989).arcaneGuidance).toBeUndefined();
    expect(drawFestivalRewards(record, 3, true, () => .999)).toEqual({ exoticCrystal: 3 });
    expect(record.wishes).toBe(20);
  });

  it('carries pity between batches, fills missing species and honors the Shanghai boundary', () => {
    const record = newFestivalRecord();
    const before = new Date('2026-12-30T15:59:59.999Z');
    const after = new Date('2026-12-30T16:00:00Z');
    expect(rollKings(record, 49, before, () => .99)).toHaveLength(0);
    expect(rollKings(record, 101, before, () => .99)).toHaveLength(3);
    expect(Object.keys(record.kings)).toHaveLength(3);
    expect(rollKings(record, 50, before, () => .99)).not.toContain('时间圣龙');
    expect(rollKings(record, 50, after, () => .99)).toEqual(['时间圣龙']);
    expect(record.pity).toBe(0);
    const best = record.kings.dragon.bestGrams;
    const rolls = [0.019, 0.52, 0, 0.02];
    expect(rollKings(record, 2, after, () => rolls.shift()!)).toEqual(['永夜圣辉龙']);
    expect(record.kings.dragon.bestGrams).toBe(best);
    expect(record.pity).toBe(1);
  });
});
