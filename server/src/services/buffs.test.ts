import { describe, expect, it } from 'vitest';
import { stackedBuffs } from './buffs.js';

const start = new Date('2026-12-01T00:00:00Z');
const end = new Date('2026-12-01T02:00:00Z');
const now = start.getTime() + 1000;
const regular = { buffType: 'experience', bonusBasisPoints: 5000, startsAt: start, endsAt: end, eventMeta: null };
const event = { ...regular, eventMeta: { mode: 'manual' } };
const calculate = (globalBuffs: Parameters<typeof stackedBuffs>[0]['globalBuffs'], at = now) =>
  stackedBuffs({ globalBuffs, playerBuffs: [] }, at);

describe('independent event and global bonuses', () => {
  it('stacks across sources in either order, and either source can remain alone', () => {
    expect(calculate([regular, event]).experience).toBe(2.25);
    expect(calculate([event, regular]).experience).toBe(2.25);
    expect(calculate([event]).experience).toBe(1.5);
    expect(calculate([regular]).experience).toBe(1.5);
    expect(calculate([]).experience).toBe(1);
  });

  it('keeps personal deduplication and same-group addition for scheduled and manual buffs', () => {
    const personal = { ...regular, source: 'personal_shop', bonusBasisPoints: 1000 };
    const result = stackedBuffs({
      playerBuffs: [personal, { ...personal, source: 'player_shop' }],
      globalBuffs: [regular, event, { ...event, eventMeta: { mode: 'auto' }, bonusBasisPoints: 2500 }],
    }, now);
    expect(result.experience).toBe(2.8);
  });

  it('checks the half-open active window for each cast, including offline settlement', () => {
    const later = { ...event, startsAt: new Date(now), endsAt: new Date(now + 100) };
    const both = [regular, later];
    expect(calculate(both, now - 1).experience).toBe(1.5);
    expect(calculate(both, now).experience).toBe(2.25);
    expect(calculate(both, now + 100).experience).toBe(1.5);
    expect(calculate(both, end.getTime()).experience).toBe(1);
  });

  it('applies gold and all stats independently and rounds stats only at the end', () => {
    const rows = ['strength', 'luck', 'intelligence', 'endurance', 'gold'].flatMap(buffType =>
      [{ ...regular, buffType }, { ...event, buffType }]);
    const result = calculate(rows);
    expect(result.gold).toBe(2.25);
    expect(result.experience).toBe(1);
    for (const key of ['strength', 'luck', 'intelligence', 'endurance'] as const) {
      expect(result.stat(key, 100)).toBe(225);
      expect(result.stat(key, 3)).toBe(6);
    }
  });
});
