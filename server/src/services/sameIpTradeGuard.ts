import { eq, inArray, sql } from 'drizzle-orm';
import { db } from '../db/client.js';
import * as schema from '../db/schema.js';
import { AppError } from '../util/errors.js';

export const SAME_IP_TRADE_SETTING_KEY = 'security.sameIpTrade';

export interface SameIpTradeConfig {
  enabled: boolean;
  /** Lookback window in hours for shared login IP detection (default 168h = 7 days). Always also checks each player's latest public login IP. */
  lookbackHours: number;
  /** Public IPs explicitly whitelisted from same-IP trade restriction (e.g. shared dorm/office). */
  whitelistIps: string[];
}

export const DEFAULT_SAME_IP_TRADE_CONFIG: SameIpTradeConfig = {
  enabled: true,
  lookbackHours: 168,
  whitelistIps: [],
};

/**
 * Normalizes an IP string (strips IPv4-mapped IPv6 prefix `::ffff:`, trims whitespace, takes first XFF hop)
 * and returns `null` for empty, loopback, link-local, or RFC1918 private/proxy gateway IPs (such as `172.18.0.1`).
 */
export function normalizePublicLoginIp(raw: string | null | undefined): string | null {
  if (!raw) return null;
  let ip = String(raw).split(',')[0]?.trim().toLowerCase() ?? '';
  if (!ip) return null;
  if (ip.startsWith('::ffff:')) ip = ip.slice(7);

  // IPv6 loopback / link-local / unique-local
  if (ip === '::1' || ip === '::' || ip.startsWith('fe80:') || ip.startsWith('fc') || ip.startsWith('fd')) {
    return null;
  }

  // IPv4 private / loopback / CGNAT / link-local
  const m = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(ip);
  if (m) {
    const a = Number(m[1]);
    const b = Number(m[2]);
    const c = Number(m[3]);
    const d = Number(m[4]);
    if (a > 255 || b > 255 || c > 255 || d > 255) return null;
    if (a === 0 || a === 10 || a === 127) return null;
    if (a === 169 && b === 254) return null;
    if (a === 172 && b >= 16 && b <= 31) return null;
    if (a === 192 && b === 168) return null;
    if (a === 100 && b >= 64 && b <= 127) return null;
    return `${a}.${b}.${c}.${d}`;
  }

  // Other public IPv6
  if (ip.includes(':')) return ip;
  return null;
}

export function normalizeSameIpTradeConfig(raw: any): SameIpTradeConfig {
  const enabled = raw && typeof raw === 'object' && typeof raw.enabled === 'boolean'
    ? raw.enabled
    : DEFAULT_SAME_IP_TRADE_CONFIG.enabled;
  const rawHours = Number(raw?.lookbackHours);
  const lookbackHours = Number.isFinite(rawHours) && rawHours >= 1 && rawHours <= 24 * 365
    ? Math.round(rawHours)
    : DEFAULT_SAME_IP_TRADE_CONFIG.lookbackHours;
  const rawList: string[] = Array.isArray(raw?.whitelistIps)
    ? raw.whitelistIps.map((x: any) => String(x ?? ''))
    : typeof raw?.whitelistIps === 'string'
      ? raw.whitelistIps.split(/[\s,;\n]+/)
      : [];
  const whitelistSet = new Set<string>();
  for (const entry of rawList) {
    const norm = normalizePublicLoginIp(entry);
    if (norm) whitelistSet.add(norm);
  }
  return {
    enabled,
    lookbackHours,
    whitelistIps: [...whitelistSet],
  };
}

let cachedConfig: { value: SameIpTradeConfig; loadedAt: number } | null = null;
const playerIpCache = new Map<string, { ips: Set<string>; loadedAt: number }>();
const PLAYER_IP_CACHE_TTL_MS = 30_000;

export function invalidateSameIpTradeConfigCache() {
  cachedConfig = null;
  playerIpCache.clear();
}

export async function loadSameIpTradeConfig(conn: any = db): Promise<SameIpTradeConfig> {
  const now = Date.now();
  if (cachedConfig && now - cachedConfig.loadedAt < 15_000) {
    return cachedConfig.value;
  }
  const rows = await conn
    .select({ value: schema.globalSettings.value })
    .from(schema.globalSettings)
    .where(eq(schema.globalSettings.key, SAME_IP_TRADE_SETTING_KEY))
    .limit(1);
  const normalized = normalizeSameIpTradeConfig(rows[0]?.value);
  cachedConfig = { value: normalized, loadedAt: now };
  return normalized;
}

export function hasSharedLoginIp(
  ipsA: ReadonlySet<string> | undefined,
  ipsB: ReadonlySet<string> | undefined,
  whitelist?: ReadonlySet<string>,
): string | null {
  if (!ipsA || !ipsB || ipsA.size === 0 || ipsB.size === 0) return null;
  for (const ip of ipsA) {
    if (whitelist?.has(ip)) continue;
    if (ipsB.has(ip)) return ip;
  }
  return null;
}

/**
 * Loads normalized public login IPs for a batch of players:
 * includes all public login IPs within `lookbackHours` PLUS each player's most recent public login IP.
 */
export async function loadPlayerLoginIpSets(
  conn: any,
  playerIds: string[],
  config?: SameIpTradeConfig,
): Promise<{ config: SameIpTradeConfig; ipMap: Map<string, Set<string>>; whitelistSet: Set<string> }> {
  const cfg = config ?? (await loadSameIpTradeConfig(conn));
  const whitelistSet = new Set(cfg.whitelistIps);
  const ipMap = new Map<string, Set<string>>();
  if (!cfg.enabled || playerIds.length === 0) {
    return { config: cfg, ipMap, whitelistSet };
  }

  const uniqueIds = [...new Set(playerIds)];
  const nowMs = Date.now();
  const missingIds: string[] = [];
  for (const id of uniqueIds) {
    const cached = playerIpCache.get(id);
    if (cached && nowMs - cached.loadedAt < PLAYER_IP_CACHE_TTL_MS) {
      if (cached.ips.size > 0) {
        const filtered = new Set<string>();
        for (const ip of cached.ips) {
          if (!whitelistSet.has(ip)) filtered.add(ip);
        }
        if (filtered.size > 0) ipMap.set(id, filtered);
      }
    } else {
      missingIds.push(id);
    }
  }

  if (missingIds.length === 0) {
    return { config: cfg, ipMap, whitelistSet };
  }

  const cutoffIso = new Date(nowMs - cfg.lookbackHours * 3600 * 1000).toISOString();

  // Query recent logs within lookbackHours + latest log per player for cache-missed players only
  const [recentRes, latestRes] = await Promise.all([
    conn.execute(sql`
      SELECT DISTINCT player_id, ip
      FROM player_login_logs
      WHERE player_id IN (${sql.join(missingIds.map((id) => sql`${id}::uuid`), sql`, `)})
        AND ip IS NOT NULL
        AND created_at >= ${cutoffIso}::timestamp
    `),
    conn.execute(sql`
      SELECT DISTINCT ON (player_id) player_id, ip
      FROM player_login_logs
      WHERE player_id IN (${sql.join(missingIds.map((id) => sql`${id}::uuid`), sql`, `)})
        AND ip IS NOT NULL
        AND ip NOT LIKE '172.%'
        AND ip NOT LIKE '10.%'
        AND ip NOT LIKE '192.168.%'
        AND ip NOT LIKE '127.%'
        AND ip <> '::1'
      ORDER BY player_id, created_at DESC
    `),
  ]);

  const freshRawMap = new Map<string, Set<string>>();
  for (const id of missingIds) freshRawMap.set(id, new Set<string>());

  const addRows = (res: any) => {
    const rows: any[] = res?.rows ?? (Array.isArray(res) ? res : []);
    for (const r of rows) {
      const pid = String(r.player_id ?? '');
      const ip = normalizePublicLoginIp(r.ip);
      if (!pid || !ip) continue;
      let rawSet = freshRawMap.get(pid);
      if (!rawSet) {
        rawSet = new Set<string>();
        freshRawMap.set(pid, rawSet);
      }
      rawSet.add(ip);
    }
  };
  addRows(recentRes);
  addRows(latestRes);

  if (playerIpCache.size > 2000) playerIpCache.clear();
  for (const [pid, rawSet] of freshRawMap) {
    playerIpCache.set(pid, { ips: rawSet, loadedAt: nowMs });
    if (rawSet.size > 0) {
      const filtered = new Set<string>();
      for (const ip of rawSet) {
        if (!whitelistSet.has(ip)) filtered.add(ip);
      }
      if (filtered.size > 0) ipMap.set(pid, filtered);
    }
  }

  return { config: cfg, ipMap, whitelistSet };
}

/**
 * Throws `SAME_IP_TRADE_BLOCKED` (403) if two players share a non-whitelisted public login IP.
 */
export async function assertNotSameIpTrade(
  conn: any,
  playerIdA: string,
  playerIdB: string,
): Promise<void> {
  if (!playerIdA || !playerIdB || playerIdA === playerIdB) return;
  const { config, ipMap, whitelistSet } = await loadPlayerLoginIpSets(conn, [playerIdA, playerIdB]);
  if (!config.enabled) return;
  const shared = hasSharedLoginIp(ipMap.get(playerIdA), ipMap.get(playerIdB), whitelistSet);
  if (shared) {
    throw new AppError('SAME_IP_TRADE_BLOCKED', '同 IP 登录账号之间禁止交易。', 403);
  }
}
