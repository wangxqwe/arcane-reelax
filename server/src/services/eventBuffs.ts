import { randomUUID } from 'crypto';
import { and, desc, eq, getTableColumns, gt, isNull, isNotNull, lte, sql } from 'drizzle-orm';
import { AppError } from '../util/errors.js';
import { db } from '../db/client.js';
import * as schema from '../db/schema.js';

export const EVENT_BUFF_TYPES = ['experience', 'gold', 'strength', 'intelligence', 'luck', 'endurance'] as const;
export type EventBuffType = (typeof EVENT_BUFF_TYPES)[number];

export interface EventBuffMeta {
  displayTag: string;
  mode: 'manual' | 'auto';
  scheduleId?: string;
}

export interface EventBuffSchedule {
  id: string;
  name: string;
  enabled: boolean;
  buffType: EventBuffType;
  bonusBasisPoints: number;
  durationMinutes: number;
  /** China timezone day of week: 0 = Sunday, 1 = Monday .. 6 = Saturday. Empty = every day. */
  daysOfWeek: number[];
  /** China timezone start hour (0..23). */
  startHour: number;
  /** China timezone start minute (0..59). */
  startMinute: number;
  lastTriggeredKey?: string | null;
}

const META_KEY = 'event.buff.meta';
const SCHEDULES_KEY = 'event.buff.schedules';

// A null purchaser is shared by plain GM grants and events. Only events
// have metadata. Read both in one snapshot, including for offline casts.
const eventMeta = sql<EventBuffMeta | null>`case when ${schema.globalBuffs.purchaserId} is null
  then (select value from ${schema.globalSettings} where key = ${META_KEY}) -> ${schema.globalBuffs.id}::text end`;
export const globalBuffSelection = { ...getTableColumns(schema.globalBuffs), eventMeta };
export type GlobalBuffRow = typeof schema.globalBuffs.$inferSelect & { eventMeta: EventBuffMeta | null };
export const ordinaryGlobalBuff = isNull(eventMeta);
export function activeGlobalBuff(now: Date) {
  return and(lte(schema.globalBuffs.startsAt, now), gt(schema.globalBuffs.endsAt, now));
}

export function describeGlobalBuff(b: GlobalBuffRow) {
  if (b.purchaserId) return { source: 'player_shop', displayTag: '' } as const;
  return b.eventMeta
    ? { source: 'admin_event', displayTag: b.eventMeta.displayTag || defaultEventBuffTag(b.buffType) } as const
    : { source: 'admin_global', displayTag: defaultEventBuffTag(b.buffType).replace(/^活动/, '全服') } as const;
}

const BUFF_TYPE_LABELS: Record<string, string> = {
  experience: '活动经验加成',
  gold: '活动金币加成',
  strength: '活动力量加成',
  intelligence: '活动智力加成',
  luck: '活动运气加成',
  endurance: '活动耐力加成',
};

export function defaultEventBuffTag(buffType: string): string {
  return BUFF_TYPE_LABELS[buffType] ?? `活动${buffType}加成`;
}

export function chinaParts(now: Date) {
  const china = new Date(now.getTime() + 8 * 3600 * 1000);
  const year = china.getUTCFullYear();
  const month = china.getUTCMonth() + 1;
  const day = china.getUTCDate();
  const dayOfWeek = china.getUTCDay();
  const hour = china.getUTCHours();
  const minute = china.getUTCMinutes();
  const p = (n: number) => String(n).padStart(2, '0');
  const dateStr = `${year}-${p(month)}-${p(day)}`;
  return { year, month, day, dayOfWeek, hour, minute, dateStr };
}

/**
 * Pure helper to determine whether a schedule is currently inside its active window
 * and has not yet triggered for that window.
 */
export function evaluateEventBuffScheduleWindow(
  schedule: EventBuffSchedule,
  now: Date,
): { shouldTrigger: boolean; slotKey: string; startsAt: Date; endsAt: Date } | null {
  if (!schedule.enabled) return null;
  if (schedule.durationMinutes <= 0) return null;

  const durationMs = schedule.durationMinutes * 60_000;
  // Check today and yesterday in China time (in case a schedule started before midnight and spans across midnight)
  const chinaNowMs = now.getTime() + 8 * 3600 * 1000;
  const chinaNow = new Date(chinaNowMs);
  const p = (n: number) => String(n).padStart(2, '0');

  for (const dayOffset of [0, -1]) {
    const base = new Date(Date.UTC(
      chinaNow.getUTCFullYear(),
      chinaNow.getUTCMonth(),
      chinaNow.getUTCDate() + dayOffset,
      schedule.startHour,
      schedule.startMinute,
      0,
      0,
    ));
    const dow = base.getUTCDay();
    if (schedule.daysOfWeek.length > 0 && !schedule.daysOfWeek.includes(dow)) {
      continue;
    }
    const startUtcMs = base.getTime() - 8 * 3600 * 1000;
    const endUtcMs = startUtcMs + durationMs;
    if (now.getTime() >= startUtcMs && now.getTime() < endUtcMs) {
      const slotKey = `${base.getUTCFullYear()}-${p(base.getUTCMonth() + 1)}-${p(base.getUTCDate())} ${p(schedule.startHour)}:${p(schedule.startMinute)}`;
      const shouldTrigger = schedule.lastTriggeredKey !== slotKey;
      return {
        shouldTrigger,
        slotKey,
        startsAt: new Date(startUtcMs),
        endsAt: new Date(endUtcMs),
      };
    }
  }
  return null;
}

export async function loadEventBuffMetaMap(conn: any = db): Promise<Record<string, EventBuffMeta>> {
  const row = (await conn.select().from(schema.globalSettings).where(eq(schema.globalSettings.key, META_KEY)))[0];
  if (row?.value && typeof row.value === 'object') {
    return { ...(row.value as Record<string, EventBuffMeta>) };
  }
  return {};
}

async function saveEventBuffMetaMap(meta: Record<string, EventBuffMeta>, conn: any = db): Promise<void> {
  await conn.insert(schema.globalSettings).values({
    key: META_KEY,
    value: meta,
    updatedAt: new Date(),
  }).onConflictDoUpdate({
    target: schema.globalSettings.key,
    set: { value: meta, updatedAt: new Date() },
  });
}

export async function loadEventBuffSchedules(conn: any = db): Promise<EventBuffSchedule[]> {
  const row = (await conn.select().from(schema.globalSettings).where(eq(schema.globalSettings.key, SCHEDULES_KEY)))[0];
  if (Array.isArray(row?.value)) {
    return row.value as EventBuffSchedule[];
  }
  return [];
}

export async function saveEventBuffSchedules(schedules: EventBuffSchedule[], conn: any = db): Promise<void> {
  await conn.insert(schema.globalSettings).values({
    key: SCHEDULES_KEY,
    value: schedules,
    updatedAt: new Date(),
  }).onConflictDoUpdate({
    target: schema.globalSettings.key,
    set: { value: schedules, updatedAt: new Date() },
  });
}

export async function listActiveEventBuffs(conn: Pick<typeof db, 'select'> = db) {
  const rows = await conn.select(globalBuffSelection).from(schema.globalBuffs)
    .where(and(isNotNull(eventMeta), activeGlobalBuff(new Date())))
    .orderBy(desc(schema.globalBuffs.endsAt));
  return rows.map(b => {
    const meta = b.eventMeta;
    return {
      id: b.id,
      source: 'admin_event' as const,
      buffType: b.buffType,
      bonusBasisPoints: b.bonusBasisPoints,
      displayTag: meta?.displayTag || defaultEventBuffTag(b.buffType),
      mode: meta?.mode ?? 'manual',
      scheduleId: meta?.scheduleId ?? null,
      startsAt: b.startsAt.toISOString(),
      endsAt: b.endsAt.toISOString(),
    };
  });
}

export async function activateEventBuff(input: {
  buffType: EventBuffType;
  bonusBasisPoints: number;
  durationMinutes: number;
  displayTag?: string;
  mode?: 'manual' | 'auto';
  scheduleId?: string;
  startsAt?: Date;
  endsAt?: Date;
}) {
  const now = input.startsAt ?? new Date();
  const endsAt = input.endsAt ?? new Date(now.getTime() + input.durationMinutes * 60_000);
  return db.transaction(async tx => {
    // Serialize updates to the shared event map across API and scheduler processes.
    await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${META_KEY})::bigint)`);
    const [inserted] = await tx.insert(schema.globalBuffs).values({
      buffType: input.buffType,
      bonusBasisPoints: input.bonusBasisPoints,
      purchaserId: null,
      startsAt: now,
      endsAt,
    }).returning();

    const metaMap = await loadEventBuffMetaMap(tx);
    metaMap[inserted.id] = {
      displayTag: (input.displayTag || '').trim() || defaultEventBuffTag(input.buffType),
      mode: input.mode ?? 'manual',
      ...(input.scheduleId ? { scheduleId: input.scheduleId } : {}),
    };
    // Keep recent expired entries for offline settlement.
    if (Object.keys(metaMap).length > 100) {
      const activeRows = await tx.select({ id: schema.globalBuffs.id })
        .from(schema.globalBuffs)
        .where(and(isNull(schema.globalBuffs.purchaserId), gt(schema.globalBuffs.endsAt, new Date(Date.now() - 30 * 86400_000))));
      const activeIds = new Set(activeRows.map((r) => r.id));
      activeIds.add(inserted.id);
      for (const key of Object.keys(metaMap)) {
        if (!activeIds.has(key)) delete metaMap[key];
      }
    }
    await saveEventBuffMetaMap(metaMap, tx);
    return {
      id: inserted.id,
      buffType: inserted.buffType,
      bonusBasisPoints: inserted.bonusBasisPoints,
      displayTag: metaMap[inserted.id]!.displayTag,
      mode: metaMap[inserted.id]!.mode,
      startsAt: inserted.startsAt.toISOString(),
      endsAt: inserted.endsAt.toISOString(),
    };
  });
}

export async function revokeEventBuff(buffId: string) {
  return db.transaction(async tx => {
    await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${META_KEY})::bigint)`);
    const [deleted] = await tx.delete(schema.globalBuffs)
      .where(and(eq(schema.globalBuffs.id, buffId), isNotNull(eventMeta))).returning({ id: schema.globalBuffs.id });
    if (!deleted) throw new AppError('EVENT_BUFF_NOT_FOUND', '该活动增益不存在或已撤销。', 404);
    const metaMap = await loadEventBuffMetaMap(tx);
    delete metaMap[deleted.id];
    await saveEventBuffMetaMap(metaMap, tx);
  });
}

export async function createEventBuffSchedule(input: Omit<EventBuffSchedule, 'id' | 'lastTriggeredKey'>): Promise<EventBuffSchedule> {
  const schedules = await loadEventBuffSchedules();
  const next: EventBuffSchedule = {
    ...input,
    id: randomUUID(),
    daysOfWeek: Array.from(new Set(input.daysOfWeek.filter((d) => Number.isInteger(d) && d >= 0 && d <= 6))).sort((a, b) => a - b),
    lastTriggeredKey: null,
  };
  schedules.push(next);
  await saveEventBuffSchedules(schedules);
  return next;
}

export async function updateEventBuffSchedule(
  id: string,
  patch: Partial<Omit<EventBuffSchedule, 'id'>>,
): Promise<EventBuffSchedule | null> {
  const schedules = await loadEventBuffSchedules();
  const idx = schedules.findIndex((s) => s.id === id);
  if (idx < 0) return null;
  const cur = schedules[idx]!;
  const updated: EventBuffSchedule = {
    ...cur,
    ...patch,
    id: cur.id,
    daysOfWeek: patch.daysOfWeek !== undefined
      ? Array.from(new Set(patch.daysOfWeek.filter((d) => Number.isInteger(d) && d >= 0 && d <= 6))).sort((a, b) => a - b)
      : cur.daysOfWeek,
  };
  schedules[idx] = updated;
  await saveEventBuffSchedules(schedules);
  return updated;
}

export async function deleteEventBuffSchedule(id: string): Promise<boolean> {
  const schedules = await loadEventBuffSchedules();
  const next = schedules.filter((s) => s.id !== id);
  if (next.length === schedules.length) return false;
  await saveEventBuffSchedules(next);
  return true;
}

export async function tickEventBuffSchedules(now = new Date()): Promise<number> {
  const schedules = await loadEventBuffSchedules();
  if (!schedules.length) return 0;

  let changed = false;
  let triggered = 0;

  for (const sched of schedules) {
    const win = evaluateEventBuffScheduleWindow(sched, now);
    if (!win || !win.shouldTrigger) continue;

    await activateEventBuff({
      buffType: sched.buffType,
      bonusBasisPoints: sched.bonusBasisPoints,
      durationMinutes: sched.durationMinutes,
      displayTag: sched.name || defaultEventBuffTag(sched.buffType),
      mode: 'auto',
      scheduleId: sched.id,
      startsAt: now,
      endsAt: win.endsAt,
    });
    sched.lastTriggeredKey = win.slotKey;
    changed = true;
    triggered += 1;
    console.log('[job] auto-activated event buff from schedule:', sched.name, sched.buffType, `+${sched.bonusBasisPoints / 100}%`, 'until', win.endsAt.toISOString());
  }

  if (changed) {
    await saveEventBuffSchedules(schedules);
  }
  return triggered;
}
