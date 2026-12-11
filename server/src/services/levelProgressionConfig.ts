import { eq } from 'drizzle-orm';
import { db } from '../db/client.js';
import * as schema from '../db/schema.js';

export const LEVEL_PROGRESSION_SETTING_KEY = 'game.levelProgression';
export const DEFAULT_STAT_POINTS_PER_LEVEL = 3;

export interface LevelProgressionConfig {
  statPointsPerLevel: number;
}

let cached: { value: LevelProgressionConfig; expiresAt: number } | null = null;
const CACHE_TTL_MS = 15_000;

export function invalidateLevelProgressionConfigCache() {
  cached = null;
}

export function normalizeLevelProgressionConfig(raw: any): LevelProgressionConfig {
  const rawPts = raw && typeof raw === 'object' ? Number(raw.statPointsPerLevel) : Number(raw);
  const statPointsPerLevel = Number.isFinite(rawPts)
    ? Math.max(1, Math.min(1000, Math.floor(rawPts)))
    : DEFAULT_STAT_POINTS_PER_LEVEL;
  return { statPointsPerLevel };
}

export async function loadLevelProgressionConfig(conn: any = db): Promise<LevelProgressionConfig> {
  const now = Date.now();
  if (conn === db && cached && cached.expiresAt > now) {
    return cached.value;
  }
  const row = (await conn
    .select()
    .from(schema.globalSettings)
    .where(eq(schema.globalSettings.key, LEVEL_PROGRESSION_SETTING_KEY)))[0];
  const cfg = normalizeLevelProgressionConfig(row?.value);
  if (conn === db) {
    cached = { value: cfg, expiresAt: now + CACHE_TTL_MS };
  }
  return cfg;
}

export async function loadStatPointsPerLevel(conn: any = db): Promise<number> {
  const cfg = await loadLevelProgressionConfig(conn);
  return cfg.statPointsPerLevel;
}
