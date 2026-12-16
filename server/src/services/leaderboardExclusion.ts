import { eq } from 'drizzle-orm';
import { db } from '../db/client.js';
import * as schema from '../db/schema.js';

const KEY = 'leaderboard-excluded-players';
let excludedCache: { expiresAt: number; ids: Set<string> } | null = null;

export async function loadLeaderboardExcluded(): Promise<Set<string>> {
  const now = Date.now();
  if (process.env.NODE_ENV !== 'test' && excludedCache && excludedCache.expiresAt > now) {
    return new Set(excludedCache.ids);
  }
  const row = (await db.select().from(schema.globalSettings).where(eq(schema.globalSettings.key, KEY)))[0];
  const ids = (row?.value as any)?.ids;
  const set = new Set<string>(Array.isArray(ids) ? ids.map(String) : []);
  excludedCache = { expiresAt: now + 15_000, ids: set };
  return new Set(set);
}

export async function setLeaderboardExcluded(playerId: string, excluded: boolean): Promise<Set<string>> {
  excludedCache = null;
  const set = await loadLeaderboardExcluded();
  if (excluded) set.add(playerId); else set.delete(playerId);
  const value = { ids: [...set] };
  await db.insert(schema.globalSettings).values({ key: KEY, value })
    .onConflictDoUpdate({ target: schema.globalSettings.key, set: { value, updatedAt: new Date() } });
  excludedCache = { expiresAt: Date.now() + 15_000, ids: new Set(set) };
  return set;
}

export async function isLeaderboardExcluded(playerId: string): Promise<boolean> {
  return (await loadLeaderboardExcluded()).has(playerId);
}

/** Remove an excluded player's in-flight competition data (personal tournaments + current weekly cycle). */
export async function purgePlayerCompetitionData(playerId: string): Promise<void> {
  const { sql } = await import('drizzle-orm');
  const { currentWeeklyCycleSequence } = await import('./tournamentScoring.js');
  const cycle = currentWeeklyCycleSequence(new Date());
  await db.execute(sql`delete from weekly_tournament_player_scores where player_id = ${playerId} and cycle_sequence = ${cycle}`);
  await db.execute(sql`delete from weekly_tournament_catch_events where player_id = ${playerId} and cycle_sequence = ${cycle}`);
  await db.execute(sql`delete from tournament_catch_events where player_id = ${playerId} and tournament_id in (select id from tournaments where type = 'personal' and status in ('active','scheduled'))`);
  await db.execute(sql`delete from tournament_registrations where player_id = ${playerId} and guild_id is null and tournament_id in (select id from tournaments where type = 'personal' and status in ('active','scheduled'))`);
}
