import { inArray } from 'drizzle-orm';
import { db } from '../db/client.js';
import * as schema from '../db/schema.js';

/** Keep the reincarnation badge data present even when the player is at the level cap. */
export function normalizeReincarnationRound(round: unknown): number {
  return typeof round === 'number' && Number.isInteger(round) && round >= 0 ? round : 0;
}

type DbLike = Pick<typeof db, 'select'>;

export async function loadReincarnationRoundMap(
  playerIds?: Iterable<string>,
  conn: DbLike = db,
): Promise<Map<string, number>> {
  const map = new Map<string, number>();
  if (playerIds) {
    const ids = Array.from(new Set(Array.from(playerIds).filter(Boolean)));
    if (ids.length === 0) return map;
    const rows = await conn
      .select({
        playerId: schema.playerReincarnations.playerId,
        round: schema.playerReincarnations.round,
      })
      .from(schema.playerReincarnations)
      .where(inArray(schema.playerReincarnations.playerId, ids));
    for (const row of rows) {
      map.set(row.playerId, normalizeReincarnationRound(row.round));
    }
    return map;
  }

  const rows = await conn
    .select({
      playerId: schema.playerReincarnations.playerId,
      round: schema.playerReincarnations.round,
    })
    .from(schema.playerReincarnations);
  for (const row of rows) {
    map.set(row.playerId, normalizeReincarnationRound(row.round));
  }
  return map;
}
