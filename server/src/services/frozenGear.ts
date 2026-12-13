import { eq } from 'drizzle-orm';
import { db } from '../db/client.js';
import * as schema from '../db/schema.js';
import { AppError } from '../util/errors.js';

export const FROZEN_GEAR_IDS_KEY = 'admin.frozenGearIds';

let cachedSet: { ids: Set<string>; expiresAt: number } | null = null;
const CACHE_TTL_MS = 5_000;

export function invalidateFrozenGearCache() {
  cachedSet = null;
}

export async function loadFrozenGearIdSet(conn: any = db): Promise<Set<string>> {
  const now = Date.now();
  if (conn === db && cachedSet && cachedSet.expiresAt > now) {
    return new Set(cachedSet.ids);
  }
  const row = (await conn
    .select()
    .from(schema.globalSettings)
    .where(eq(schema.globalSettings.key, FROZEN_GEAR_IDS_KEY)))[0];
  const ids = new Set<string>(
    Array.isArray(row?.value)
      ? row.value.filter((v: unknown): v is string => typeof v === 'string' && v.length > 0)
      : [],
  );
  if (conn === db) {
    cachedSet = { ids, expiresAt: now + CACHE_TTL_MS };
  }
  return new Set(ids);
}

export async function isGearFrozen(gearId: string, conn: any = db): Promise<boolean> {
  if (!gearId) return false;
  const set = await loadFrozenGearIdSet(conn);
  return set.has(gearId);
}

export async function setGearFrozenTx(tx: any, gearId: string, frozen: boolean): Promise<boolean> {
  const set = await loadFrozenGearIdSet(tx);
  if (frozen) set.add(gearId);
  else set.delete(gearId);
  const list = [...set];
  await tx
    .insert(schema.globalSettings)
    .values({ key: FROZEN_GEAR_IDS_KEY, value: list })
    .onConflictDoUpdate({
      target: schema.globalSettings.key,
      set: { value: list, updatedAt: new Date() },
    });
  invalidateFrozenGearCache();
  return frozen;
}

export async function assertGearNotFrozen(gearId: string, conn: any = db): Promise<void> {
  if (await isGearFrozen(gearId, conn)) {
    throw new AppError('GEAR_FROZEN', '该装备属性已被后台固化，无法进行强化、重铸、破限、出售给商店、分解或回收操作。', 400);
  }
}
