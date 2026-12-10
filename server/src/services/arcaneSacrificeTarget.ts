import { and, asc, desc, eq, gt, sql } from 'drizzle-orm';
import { db } from '../db/client.js';
import * as schema from '../db/schema.js';
import { invalidateArcaneSurgeWeatherCache } from './weather.js';

export type SacrificeResourceType = 'fish' | 'gold' | 'relic';

const SYSTEM_EMAIL_DOMAIN = '@system.reelax.local';
const BOT_EMAIL_DOMAIN = '@bot.reelax.local';

export const SACRIFICE_PER_PLAYER_TARGET: Record<SacrificeResourceType, number> = {
  fish: 10_000,
  gold: 400_000,
  relic: 500,
};

export const SACRIFICE_MIN_TARGET: Record<SacrificeResourceType, number> = {
  fish: 100_000,
  gold: 4_000_000,
  relic: 5_000,
};

export const PRE_TOURNAMENT_FILL_WINDOW_MS = 10 * 60 * 1000;
export const ARCANE_SURGE_DEFAULT_HOURS = 4;
export const ARCANE_SURGE_DURATION_MS = ARCANE_SURGE_DEFAULT_HOURS * 3600 * 1000;
export const ARCANE_SACRIFICE_SCHEDULE_KEY = 'arcane.sacrifice.schedule';

export interface ArcaneSacrificeScheduleConfig {
  /** China timezone (UTC+8) HH:MM for Round 1 opening */
  round1Time: string;
  /** China timezone (UTC+8) HH:MM for Round 1 bot auto-fill deadline */
  round1FillTime: string;
  /** China timezone (UTC+8) HH:MM for Round 2 opening */
  round2Time: string;
  /** China timezone (UTC+8) HH:MM for Round 2 bot auto-fill deadline */
  round2FillTime: string;
  /** Surge duration in hours per completed round (stacks when rounds complete consecutively) */
  surgeHours: number;
}

export const DEFAULT_ARCANE_SACRIFICE_SCHEDULE: ArcaneSacrificeScheduleConfig = {
  round1Time: '09:00',
  round1FillTime: '09:50',
  round2Time: '14:00',
  round2FillTime: '14:50',
  surgeHours: ARCANE_SURGE_DEFAULT_HOURS,
};

export function parseChinaTimeHM(hhmm: string, fallbackH: number, fallbackM: number): { hour: number; minute: number } {
  const m = /^(\d{1,2}):(\d{2})$/.exec(String(hhmm ?? '').trim());
  if (!m) return { hour: fallbackH, minute: fallbackM };
  const hour = Number(m[1]);
  const minute = Number(m[2]);
  if (!Number.isInteger(hour) || !Number.isInteger(minute) || hour < 0 || hour > 23 || minute < 0 || minute > 59) {
    return { hour: fallbackH, minute: fallbackM };
  }
  return { hour, minute };
}

export function formatHM(hour: number, minute: number): string {
  return `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`;
}

export function normalizeArcaneSacrificeSchedule(raw: any): ArcaneSacrificeScheduleConfig {
  const r1 = parseChinaTimeHM(raw?.round1Time, 9, 0);
  const r1Fill = parseChinaTimeHM(raw?.round1FillTime, 9, 50);
  const r2 = parseChinaTimeHM(raw?.round2Time, 14, 0);
  const r2Fill = parseChinaTimeHM(raw?.round2FillTime, 14, 50);
  const rawHours = Number(raw?.surgeHours);
  const surgeHours = Number.isFinite(rawHours) && rawHours >= 1 && rawHours <= 24
    ? Math.round(rawHours)
    : ARCANE_SURGE_DEFAULT_HOURS;
  return {
    round1Time: formatHM(r1.hour, r1.minute),
    round1FillTime: formatHM(r1Fill.hour, r1Fill.minute),
    round2Time: formatHM(r2.hour, r2.minute),
    round2FillTime: formatHM(r2Fill.hour, r2Fill.minute),
    surgeHours,
  };
}

export async function loadArcaneSacrificeSchedule(conn: any = db): Promise<ArcaneSacrificeScheduleConfig> {
  const rows = await conn
    .select({ value: schema.globalSettings.value })
    .from(schema.globalSettings)
    .where(eq(schema.globalSettings.key, ARCANE_SACRIFICE_SCHEDULE_KEY))
    .limit(1);
  return normalizeArcaneSacrificeSchedule(rows[0]?.value);
}

export async function saveArcaneSacrificeSchedule(
  input: Partial<ArcaneSacrificeScheduleConfig>,
  conn: any = db,
): Promise<ArcaneSacrificeScheduleConfig> {
  const normalized = normalizeArcaneSacrificeSchedule(input);
  await conn.insert(schema.globalSettings).values({
    key: ARCANE_SACRIFICE_SCHEDULE_KEY,
    value: normalized,
    updatedAt: new Date(),
  }).onConflictDoUpdate({
    target: [schema.globalSettings.key],
    set: { value: normalized, updatedAt: new Date() },
  });
  return normalized;
}

/**
 * Converts a China-timezone (UTC+8) date string (`YYYY-MM-DD`) and `HH:MM` into a UTC Date.
 */
export function chinaDateTimeToUtc(dayDate: string, hhmm: string, fallbackH: number, fallbackM: number): Date {
  const dm = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dayDate);
  const year = dm ? Number(dm[1]) : 2026;
  const month = dm ? Number(dm[2]) : 1;
  const day = dm ? Number(dm[3]) : 1;
  const { hour, minute } = parseChinaTimeHM(hhmm, fallbackH, fallbackM);
  return new Date(Date.UTC(year, month - 1, day, hour - 8, minute, 0, 0));
}

export function getScheduledSacrificeOpenTime(
  dayDate: string,
  roundNumber: number,
  config: ArcaneSacrificeScheduleConfig = DEFAULT_ARCANE_SACRIFICE_SCHEDULE,
): Date {
  if (roundNumber <= 1) {
    return chinaDateTimeToUtc(dayDate, config.round1Time, 9, 0);
  }
  return chinaDateTimeToUtc(dayDate, config.round2Time, 14, 0);
}

export function getScheduledSacrificeFillTime(
  dayDate: string,
  roundNumber: number,
  config: ArcaneSacrificeScheduleConfig = DEFAULT_ARCANE_SACRIFICE_SCHEDULE,
): Date {
  if (roundNumber <= 1) {
    return chinaDateTimeToUtc(dayDate, config.round1FillTime, 9, 50);
  }
  return chinaDateTimeToUtc(dayDate, config.round2FillTime, 14, 50);
}

/**
 * Determines whether an open scheduled sacrifice round has reached its bot auto-fill deadline
 * (default 09:50 for Round 1, 14:50 for Round 2) without being completed yet.
 */
export function shouldBotAutoFillSacrificeRound(params: {
  now: Date;
  dayDate: string;
  round: { status: string; roundNumber: number; opensAt: Date };
  config: ArcaneSacrificeScheduleConfig;
}): boolean {
  const { now, dayDate, round, config } = params;
  if (round.status !== 'open') return false;
  if (round.roundNumber !== 1 && round.roundNumber !== 2) return false;
  const fillAt = getScheduledSacrificeFillTime(dayDate, round.roundNumber, config);
  if (now.getTime() < fillAt.getTime()) return false;
  // Do not immediately auto-fill a round that an admin manually opened after the deadline
  if (round.opensAt.getTime() > fillAt.getTime()) return false;
  return true;
}

/**
 * Determines whether the next daily Arcane Sacrifice round should open now according to schedule.
 * - At most 1 round may be open at a time.
 * - At most 2 rounds are auto-opened per day (Round 1 at round1Time, Round 2 at round2Time).
 */
export function shouldOpenNextSacrificeRound(params: {
  now: Date;
  dayDate: string;
  existingRounds: Array<{ status: string; roundNumber: number }>;
  config: ArcaneSacrificeScheduleConfig;
}): { shouldOpen: boolean; roundNumber: 1 | 2; scheduledAt: Date } | null {
  const { now, dayDate, existingRounds, config } = params;
  if (existingRounds.some((r) => r.status === 'open')) return null;
  const completedCount = existingRounds.filter((r) => r.status === 'completed').length;
  if (completedCount >= 2) return null;
  const roundNumber = (completedCount + 1) as 1 | 2;
  const scheduledAt = getScheduledSacrificeOpenTime(dayDate, roundNumber, config);
  return {
    shouldOpen: now.getTime() >= scheduledAt.getTime(),
    roundNumber,
    scheduledAt,
  };
}

/**
 * Computes the new Arcane Surge end timestamp, stacking on top of any currently active surge
 * instead of overwriting its remaining duration.
 */
export function computeStackedSurgeEndsAtFromExisting(
  now: Date,
  existingActiveEndsAt: Date | null | undefined,
  durationMs = ARCANE_SURGE_DURATION_MS,
): Date {
  const baseMs = existingActiveEndsAt && existingActiveEndsAt.getTime() > now.getTime()
    ? existingActiveEndsAt.getTime()
    : now.getTime();
  return new Date(baseMs + durationMs);
}

export async function getActiveArcaneSurge(
  conn: any = db,
  now = new Date(),
): Promise<{ startedAt: Date; endsAt: Date } | null> {
  const rows = await conn
    .select({
      completedAt: schema.arcaneSacrificeRounds.completedAt,
      effectEndsAt: schema.arcaneSacrificeRounds.effectEndsAt,
    })
    .from(schema.arcaneSacrificeRounds)
    .where(and(
      eq(schema.arcaneSacrificeRounds.status, 'completed'),
      gt(schema.arcaneSacrificeRounds.effectEndsAt, now),
    ))
    .orderBy(desc(schema.arcaneSacrificeRounds.effectEndsAt))
    .limit(1);
  const active = rows[0];
  if (!active?.effectEndsAt || active.effectEndsAt.getTime() <= now.getTime()) return null;
  return {
    startedAt: active.completedAt ?? now,
    endsAt: active.effectEndsAt,
  };
}

export async function computeStackedSurgeEndsAt(
  conn: any,
  now: Date,
  durationMs?: number,
): Promise<Date> {
  const resolvedDurationMs = durationMs ?? (await loadArcaneSacrificeSchedule(conn)).surgeHours * 3600 * 1000;
  const active = await getActiveArcaneSurge(conn, now);
  return computeStackedSurgeEndsAtFromExisting(now, active?.endsAt ?? null, resolvedDurationMs);
}

export function computeArcaneSacrificeTarget(resourceType: SacrificeResourceType, totalPlayers: number): number {
  const safeCount = Math.max(1, Math.floor(totalPlayers));
  const perPlayer = SACRIFICE_PER_PLAYER_TARGET[resourceType] ?? 10_000;
  const floor = SACRIFICE_MIN_TARGET[resourceType] ?? 100_000;
  return Math.max(floor, safeCount * perPlayer);
}

export async function countServerPlayersForSacrifice(conn: any = db): Promise<{ total: number; real: number; bots: number }> {
  const rows = await conn
    .select({
      email: schema.accounts.email,
    })
    .from(schema.players)
    .innerJoin(schema.accounts, eq(schema.players.accountId, schema.accounts.id));

  let real = 0;
  let bots = 0;
  for (const row of rows) {
    const email = String(row.email ?? '');
    if (email.endsWith(SYSTEM_EMAIL_DOMAIN)) continue;
    if (email.endsWith(BOT_EMAIL_DOMAIN)) bots += 1;
    else real += 1;
  }
  const total = Math.max(1, real + bots);
  return { total, real, bots };
}

export function isWithinPrePersonalTournamentWindow(now: Date, tournamentStartAt: Date): boolean {
  const diff = tournamentStartAt.getTime() - now.getTime();
  return diff > 0 && diff <= PRE_TOURNAMENT_FILL_WINDOW_MS;
}

/**
 * Distributes `remaining` across `botIds` so that the exact sum equals `remaining`.
 */
export function distributeBotSacrificeShares(
  remaining: number,
  botIds: string[],
): Array<{ playerId: string; amount: number }> {
  const rem = Math.max(0, Math.floor(remaining));
  if (rem <= 0 || botIds.length === 0) return [];
  const count = Math.min(botIds.length, rem);
  const selected = botIds.slice(0, count);
  const base = Math.floor(rem / count);
  let leftover = rem - base * count;

  return selected.map((playerId) => {
    const extra = leftover > 0 ? 1 : 0;
    if (leftover > 0) leftover -= 1;
    return { playerId, amount: base + extra };
  });
}

function chinaDate(d = new Date()): string {
  const p = (n: number) => String(n).padStart(2, '0');
  const china = new Date(d.getTime() + 8 * 3600 * 1000);
  return `${china.getUTCFullYear()}-${p(china.getUTCMonth() + 1)}-${p(china.getUTCDate())}`;
}

export async function autoFillSacrificeBeforePersonalTournament(
  settleRound: (roundId: string) => Promise<unknown>,
  now = new Date(),
): Promise<{ filled: boolean; roundId?: string; remaining?: number; contributorCount?: number }> {
  const today = chinaDate(now);
  const [schedule, openRounds] = await Promise.all([
    loadArcaneSacrificeSchedule(),
    db.select({
      id: schema.arcaneSacrificeRounds.id,
      roundNumber: schema.arcaneSacrificeRounds.roundNumber,
      status: schema.arcaneSacrificeRounds.status,
      opensAt: schema.arcaneSacrificeRounds.opensAt,
    })
      .from(schema.arcaneSacrificeRounds)
      .where(and(
        eq(schema.arcaneSacrificeRounds.dayDate, today),
        eq(schema.arcaneSacrificeRounds.status, 'open'),
      ))
      .orderBy(asc(schema.arcaneSacrificeRounds.roundNumber))
      .limit(1),
  ]);

  const candidate = openRounds[0];
  if (!candidate || !shouldBotAutoFillSacrificeRound({ now, dayDate: today, round: candidate, config: schedule })) {
    return { filled: false };
  }

  const botRows = await db
    .select({ id: schema.players.id })
    .from(schema.players)
    .innerJoin(schema.accounts, eq(schema.players.accountId, schema.accounts.id))
    .where(sql`${schema.accounts.email} LIKE ${'%' + BOT_EMAIL_DOMAIN}`);

  if (botRows.length === 0) {
    return { filled: false };
  }

  // Pick up to 20 random bots to share the remaining contribution evenly
  const shuffledBots = [...botRows].sort(() => Math.random() - 0.5).slice(0, 20).map((b) => b.id);

  const txResult = await db.transaction(async (tx) => {
    const lockedRes = await tx.execute(sql`
      SELECT id, round_number, resource_type, target, progress, status, opens_at
      FROM "arcane_sacrifice_rounds"
      WHERE id = ${candidate.id} AND status = 'open'
      FOR UPDATE
    `);
    const roundRow: any = (lockedRes as any).rows?.[0] ?? (Array.isArray(lockedRes) ? lockedRes[0] : null);
    if (!roundRow) return null;

    const target = Number(roundRow.target ?? 0);
    const progress = Number(roundRow.progress ?? 0);
    const remaining = Math.max(0, target - progress);
    const resourceType = String(roundRow.resource_type) as SacrificeResourceType;

    const stackedEndsAt = await computeStackedSurgeEndsAt(tx, now);

    if (remaining > 0) {
      const shares = distributeBotSacrificeShares(remaining, shuffledBots);
      for (const s of shares) {
        await tx.insert(schema.arcaneSacrificeContributions).values({
          roundId: roundRow.id,
          playerId: s.playerId,
          resourceType,
          amount: s.amount,
          inputQuantity: s.amount,
          idempotencyKey: `bot-prefill:${roundRow.id}:${s.playerId}`,
        }).onConflictDoNothing();
      }
      await tx.update(schema.arcaneSacrificeRounds).set({
        progress: target,
        status: 'completed',
        completedAt: now,
        effectEndsAt: stackedEndsAt,
      }).where(eq(schema.arcaneSacrificeRounds.id, roundRow.id));
      return { roundId: String(roundRow.id), remaining, contributorCount: shares.length };
    }

    await tx.update(schema.arcaneSacrificeRounds).set({
      status: 'completed',
      completedAt: now,
      effectEndsAt: stackedEndsAt,
    }).where(eq(schema.arcaneSacrificeRounds.id, roundRow.id));
    return { roundId: String(roundRow.id), remaining: 0, contributorCount: 0 };
  });

  if (!txResult) {
    return { filled: false };
  }

  invalidateArcaneSurgeWeatherCache();
  await settleRound(txResult.roundId);
  console.log('[job] bots auto-filled arcane sacrifice before personal tournament:', txResult);
  return { filled: true, ...txResult };
}
