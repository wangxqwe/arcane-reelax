import { FastifyReply, FastifyRequest } from 'fastify';
import { db } from '../db/client.js';
import * as schema from '../db/schema.js';
import { eq } from 'drizzle-orm';
import { AppError } from '../util/errors.js';

export const SESSION_COOKIE = 'arcane-reelax-session';

// Cache daily login_days tracking per player per China date so we don't query player_stats on every API request.
let trackedLoginDay = '';
const trackedLoginPlayers = new Set<string>();

export async function requireAuth(req: FastifyRequest, reply: FastifyReply): Promise<typeof schema.players.$inferSelect> {
  const sessionId = req.cookies?.[SESSION_COOKIE];
  if (!sessionId) throw new AppError('UNAUTHENTICATED', '请先登录后再继续。', 401);

  const row = (await db
    .select({
      sessionId: schema.sessions.id,
      sessionExpiresAt: schema.sessions.expiresAt,
      player: schema.players,
    })
    .from(schema.sessions)
    .innerJoin(schema.accounts, eq(schema.accounts.id, schema.sessions.accountId))
    .innerJoin(schema.players, eq(schema.players.accountId, schema.accounts.id))
    .where(eq(schema.sessions.id, sessionId))
    .limit(1))[0];

  const now = new Date();
  if (!row || row.sessionExpiresAt < now) {
    throw new AppError('UNAUTHENTICATED', '登录状态已失效，请重新登录。', 401);
  }
  const player = row.player;

  // track daily login for login_days achievements (at most once per player per China day per process)
  const p = (n: number) => String(n).padStart(2, '0');
  const china = new Date(now.getTime() + 8 * 3600 * 1000);
  const today = `${china.getUTCFullYear()}-${p(china.getUTCMonth() + 1)}-${p(china.getUTCDate())}`;
  if (trackedLoginDay !== today) {
    trackedLoginDay = today;
    trackedLoginPlayers.clear();
  }
  if (!trackedLoginPlayers.has(player.id)) {
    const ps = (await db.select({
      playerId: schema.playerStats.playerId,
      loginDays: schema.playerStats.loginDays,
      lastLoginDate: schema.playerStats.lastLoginDate,
    }).from(schema.playerStats).where(eq(schema.playerStats.playerId, player.id)).limit(1))[0];
    if (!ps) {
      await db.insert(schema.playerStats).values({ playerId: player.id, loginDays: 1, lastLoginDate: today }).onConflictDoNothing();
    } else if (ps.lastLoginDate !== today) {
      await db.update(schema.playerStats).set({ loginDays: ps.loginDays + 1, lastLoginDate: today }).where(eq(schema.playerStats.playerId, player.id));
    }
    if (trackedLoginPlayers.size > 5000) trackedLoginPlayers.clear();
    trackedLoginPlayers.add(player.id);
  }

  // extend session
  const maxAge = 30 * 24 * 60 * 60 * 1000;
  if (row.sessionExpiresAt.getTime() - now.getTime() < maxAge / 2) {
    await db.update(schema.sessions).set({ expiresAt: new Date(now.getTime() + maxAge) }).where(eq(schema.sessions.id, row.sessionId));
  }
  const cookieSecure = process.env.COOKIE_SECURE !== undefined
    ? process.env.COOKIE_SECURE === 'true'
    : process.env.NODE_ENV === 'production';
  reply.setCookie(SESSION_COOKIE, sessionId, {
    httpOnly: true,
    sameSite: 'lax',
    secure: cookieSecure,
    path: '/',
    maxAge: Math.floor(maxAge / 1000),
  });
  return player;
}

export async function requireAuthOrNull(req: FastifyRequest, reply: FastifyReply): Promise<typeof schema.players.$inferSelect | null> {
  try {
    return await requireAuth(req, reply);
  } catch {
    return null;
  }
}
