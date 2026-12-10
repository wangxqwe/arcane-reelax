import { describe, expect, it } from 'vitest';
import { evaluateEventBuffScheduleWindow, type EventBuffSchedule } from './eventBuffs.js';

function chinaTime(isoWithoutOffset: string): Date {
  return new Date(`${isoWithoutOffset}+08:00`);
}

describe('eventBuffs schedule evaluation', () => {
  const baseSchedule: EventBuffSchedule = {
    id: 'sched-1',
    name: '晚间双倍经验',
    enabled: true,
    buffType: 'experience',
    bonusBasisPoints: 10000,
    durationMinutes: 120,
    daysOfWeek: [],
    startHour: 20,
    startMinute: 0,
    lastTriggeredKey: null,
  };

  it('triggers inside the active China-time window and avoids duplicate trigger on same slot', () => {
    const now = chinaTime('2026-12-06T20:05:00');
    const res = evaluateEventBuffScheduleWindow(baseSchedule, now);
    expect(res).not.toBeNull();
    expect(res!.shouldTrigger).toBe(true);
    expect(res!.slotKey).toBe('2026-12-06 20:00');
    expect(res!.endsAt.toISOString()).toBe(chinaTime('2026-12-06T22:00:00').toISOString());

    const resDup = evaluateEventBuffScheduleWindow({ ...baseSchedule, lastTriggeredKey: res!.slotKey }, now);
    expect(resDup).not.toBeNull();
    expect(resDup!.shouldTrigger).toBe(false);
  });

  it('does not trigger outside the window or when disabled', () => {
    expect(evaluateEventBuffScheduleWindow(baseSchedule, chinaTime('2026-12-06T19:59:00'))).toBeNull();
    expect(evaluateEventBuffScheduleWindow(baseSchedule, chinaTime('2026-12-06T22:00:00'))).toBeNull();
    expect(evaluateEventBuffScheduleWindow({ ...baseSchedule, enabled: false }, chinaTime('2026-12-06T20:30:00'))).toBeNull();
  });

  it('respects daysOfWeek in China timezone and handles overnight windows', () => {
    // 2026-12-06 is Sunday (0)
    const weekendOnly: EventBuffSchedule = {
      ...baseSchedule,
      daysOfWeek: [0, 6],
      startHour: 23,
      startMinute: 0,
      durationMinutes: 180,
    };
    // Monday 00:30 China time is still within Sunday 23:00 + 3h window
    const res = evaluateEventBuffScheduleWindow(weekendOnly, chinaTime('2026-12-07T00:30:00'));
    expect(res).not.toBeNull();
    expect(res!.shouldTrigger).toBe(true);
    expect(res!.slotKey).toBe('2026-12-06 23:00');

    // Tuesday 00:30 should not match
    expect(evaluateEventBuffScheduleWindow(weekendOnly, chinaTime('2026-12-08T00:30:00'))).toBeNull();
  });
});
