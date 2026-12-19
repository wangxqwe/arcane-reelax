import { asc, eq } from 'drizzle-orm';
import { db } from '../db/client.js';
import * as schema from '../db/schema.js';
import { ensureCanonicalTitles } from './titles.js';

type CacheEntry<T> = {
  expiresAt: number;
  value: T;
};

const DEFAULT_TTL_MS = 60_000;
const cache = new Map<string, CacheEntry<unknown>>();
const inflight = new Map<string, Promise<unknown>>();

async function getCached<T>(key: string, loader: () => Promise<T>, ttlMs = DEFAULT_TTL_MS): Promise<T> {
  if (process.env.NODE_ENV === 'test') {
    return loader();
  }
  const now = Date.now();
  const hit = cache.get(key);
  if (hit && hit.expiresAt > now) {
    return hit.value as T;
  }
  const pending = inflight.get(key);
  if (pending) {
    return pending as Promise<T>;
  }
  const promise = loader()
    .then((value) => {
      cache.set(key, { expiresAt: Date.now() + ttlMs, value });
      return value;
    })
    .finally(() => {
      inflight.delete(key);
    });
  inflight.set(key, promise);
  return promise;
}

export function invalidateStaticCache(key?: string): void {
  if (key) {
    cache.delete(key);
  } else {
    cache.clear();
  }
}

export function getCachedBiomes() {
  return getCached('biomes', () => db.select().from(schema.biomes).orderBy(asc(schema.biomes.orderIndex)));
}

export function getCachedRods() {
  return getCached('rods', () => db.select().from(schema.rods).orderBy(asc(schema.rods.orderIndex)));
}

export function getCachedFish() {
  return getCached('fish', () => db.select().from(schema.fish));
}

export function getCachedActiveArtifacts() {
  return getCached('lighthouseArtifacts:active', () =>
    db.select().from(schema.lighthouseArtifacts).where(eq(schema.lighthouseArtifacts.isActive, true)),
  );
}

export function getCachedTournamentTrophies() {
  return getCached('tournamentTrophies', () => db.select().from(schema.tournamentTrophies));
}

export function getCachedWeeklyTournamentMedals() {
  return getCached('weeklyTournamentMedals', () => db.select().from(schema.weeklyTournamentMedals));
}

export function getCachedAvatars() {
  return getCached('avatars', () => db.select().from(schema.avatars));
}

export async function getCachedTitles() {
  await ensureCanonicalTitles();
  return getCached('titles', () => db.select().from(schema.titles));
}

export function getCachedMasteryTargets() {
  return getCached('masteryTargets', () =>
    db.select().from(schema.masteryTargets).orderBy(asc(schema.masteryTargets.biomeId), asc(schema.masteryTargets.levelIndex)),
  );
}
