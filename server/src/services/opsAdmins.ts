import { eq } from 'drizzle-orm';
import { db } from '../db/client.js';
import * as schema from '../db/schema.js';
import { AppError } from '../util/errors.js';
import { purgePlayerCompetitionData, setLeaderboardExcluded } from './leaderboardExclusion.js';

export type AdminRole = 'super' | 'ops';

export interface OpsAdminRecord {
  playerId: string;
  accountId: string;
  email: string;
  publicId: number;
  nickname: string;
  note: string;
  addedAt: string;
  addedBy: string;
}

const OPS_ADMINS_KEY = 'admin.opsAccounts';
const BOT_EMAIL_DOMAIN = '@bot.reelax.local';
const SYSTEM_EMAIL_DOMAIN = '@system.reelax.local';

/**
 * Strict allowlist of keys returned by GET /api/admin/settings.
 * Prevents internal runtime/player state keys from polluting "其他运行参数".
 */
export const ADMIN_VISIBLE_SETTING_KEYS = new Set<string>([
  'site.branding',
  'security.registration',
  'security.qqWhitelist',
  'security.sameIpTrade',
  'game.levelProgression',
  'mail.smtp',
  'weeklyTournamentActive',
]);

export function filterVisibleAdminSettings<T extends { key: string }>(rows: T[]): T[] {
  return rows.filter((row) => ADMIN_VISIBLE_SETTING_KEYS.has(row.key));
}

export function matchOpsAdminLoginIdentifier(records: OpsAdminRecord[], identifier: string): OpsAdminRecord | null {
  const needle = identifier.trim().toLowerCase();
  if (!needle) return null;
  for (const rec of records) {
    if (rec.email.trim().toLowerCase() === needle) return rec;
    if (rec.nickname.trim().toLowerCase() === needle) return rec;
    if (String(rec.publicId) === needle) return rec;
  }
  return null;
}

export async function loadOpsAdmins(conn: any = db): Promise<OpsAdminRecord[]> {
  const row = (await conn.select().from(schema.globalSettings).where(eq(schema.globalSettings.key, OPS_ADMINS_KEY)))[0];
  if (Array.isArray(row?.value)) {
    return row.value as OpsAdminRecord[];
  }
  return [];
}

async function saveOpsAdmins(records: OpsAdminRecord[], conn: any = db): Promise<void> {
  await conn.insert(schema.globalSettings).values({
    key: OPS_ADMINS_KEY,
    value: records,
    updatedAt: new Date(),
  }).onConflictDoUpdate({
    target: schema.globalSettings.key,
    set: { value: records, updatedAt: new Date() },
  });
}

export async function isOpsAdminPlayer(playerId: string): Promise<boolean> {
  const list = await loadOpsAdmins();
  return list.some((r) => r.playerId === playerId);
}

export async function addOpsAdminByPlayerId(
  playerId: string,
  addedBy: string,
  note = '',
): Promise<OpsAdminRecord> {
  const rows = await db
    .select({
      playerId: schema.players.id,
      accountId: schema.players.accountId,
      publicId: schema.players.publicId,
      nickname: schema.players.nickname,
      email: schema.accounts.email,
    })
    .from(schema.players)
    .innerJoin(schema.accounts, eq(schema.players.accountId, schema.accounts.id))
    .where(eq(schema.players.id, playerId))
    .limit(1);

  const target = rows[0];
  if (!target) {
    throw new AppError('PLAYER_NOT_FOUND', '目标玩家不存在。', 404);
  }
  if (target.email.endsWith(BOT_EMAIL_DOMAIN) || target.email.endsWith(SYSTEM_EMAIL_DOMAIN)) {
    throw new AppError('INVALID_OPS_TARGET', '不能将人机或系统账号指定为运营管理员。', 400);
  }

  const existing = await loadOpsAdmins();
  const cleanNote = note.trim().slice(0, 80);
  const record: OpsAdminRecord = {
    playerId: target.playerId,
    accountId: target.accountId,
    email: target.email,
    publicId: Number(target.publicId ?? 0),
    nickname: target.nickname,
    note: cleanNote,
    addedAt: new Date().toISOString(),
    addedBy,
  };

  const next = existing.filter((r) => r.playerId !== target.playerId);
  next.push(record);
  await saveOpsAdmins(next);

  // Automatically exclude designated ops admin player from all leaderboards & active competitions
  await setLeaderboardExcluded(target.playerId, true);
  await purgePlayerCompetitionData(target.playerId);

  return record;
}

export async function removeOpsAdminByPlayerId(
  playerId: string,
  restoreLeaderboard = false,
): Promise<{ removed: boolean }> {
  const existing = await loadOpsAdmins();
  const next = existing.filter((r) => r.playerId !== playerId);
  if (next.length === existing.length) {
    return { removed: false };
  }
  await saveOpsAdmins(next);
  if (restoreLeaderboard) {
    await setLeaderboardExcluded(playerId, false);
  }
  return { removed: true };
}
