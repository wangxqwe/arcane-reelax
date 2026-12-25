import { eq } from 'drizzle-orm';
import { db } from '../db/client.js';
import * as schema from '../db/schema.js';

export const HIDDEN_RATES_SETTING_KEY = 'game.hiddenRates';
export const DEFAULT_HIDDEN_XP_MULTIPLIER = 1;
export const DEFAULT_HIDDEN_GOLD_MULTIPLIER = 1;
export const MIN_HIDDEN_RATE_MULTIPLIER = 0.1;
export const MAX_HIDDEN_RATE_MULTIPLIER = 100;

export interface HiddenRatesConfig {
  xpMultiplier: number;
  goldMultiplier: number;
}

let cached: { value: HiddenRatesConfig; expiresAt: number } | null = null;
const CACHE_TTL_MS = 10_000;

export function invalidateHiddenRatesConfigCache() {
  cached = null;
}

function clampMultiplier(raw: unknown, fallback: number): number {
  const num = Number(raw);
  if (!Number.isFinite(num)) return fallback;
  const clamped = Math.max(MIN_HIDDEN_RATE_MULTIPLIER, Math.min(MAX_HIDDEN_RATE_MULTIPLIER, num));
  return Math.round(clamped * 10_000) / 10_000;
}

export function normalizeHiddenRatesConfig(raw: unknown): HiddenRatesConfig {
  if (!raw || typeof raw !== 'object') {
    return {
      xpMultiplier: DEFAULT_HIDDEN_XP_MULTIPLIER,
      goldMultiplier: DEFAULT_HIDDEN_GOLD_MULTIPLIER,
    };
  }
  const obj = raw as Record<string, unknown>;
  return {
    xpMultiplier: clampMultiplier(obj.xpMultiplier, DEFAULT_HIDDEN_XP_MULTIPLIER),
    goldMultiplier: clampMultiplier(obj.goldMultiplier, DEFAULT_HIDDEN_GOLD_MULTIPLIER),
  };
}

export async function loadHiddenRatesConfig(conn: any = db): Promise<HiddenRatesConfig> {
  const now = Date.now();
  if (conn === db && cached && cached.expiresAt > now) {
    return cached.value;
  }
  try {
    const row = (await conn
      .select()
      .from(schema.globalSettings)
      .where(eq(schema.globalSettings.key, HIDDEN_RATES_SETTING_KEY)))[0];
    const cfg = normalizeHiddenRatesConfig(row?.value);
    if (conn === db) {
      cached = { value: cfg, expiresAt: now + CACHE_TTL_MS };
    }
    return cfg;
  } catch {
    return {
      xpMultiplier: DEFAULT_HIDDEN_XP_MULTIPLIER,
      goldMultiplier: DEFAULT_HIDDEN_GOLD_MULTIPLIER,
    };
  }
}
