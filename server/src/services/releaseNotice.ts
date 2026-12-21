import { eq } from 'drizzle-orm';
import { db } from '../db/client.js';
import * as schema from '../db/schema.js';

export const RELEASE_NOTICE_CONFIG_KEY = 'release-notice:config';

export type ReleaseChangeKind = 'feature' | 'improvement' | 'fix';
export type ReleaseUpdatePolicy = 'none' | 'optional' | 'required';

export interface ReleaseChangeItem {
  kind: ReleaseChangeKind;
  description: string;
}

export interface ReleaseNoticeConfig {
  version: string;
  releasedAt: string;
  title: string;
  summary: string;
  changes: ReleaseChangeItem[];
  updatePolicy: ReleaseUpdatePolicy;
  popupEnabled: boolean;
  updatedAt: string;
}

const VALID_KINDS: readonly ReleaseChangeKind[] = ['feature', 'improvement', 'fix'];
const VALID_POLICIES: readonly ReleaseUpdatePolicy[] = ['none', 'optional', 'required'];

export const DEFAULT_RELEASE_NOTICE_CONFIG: ReleaseNoticeConfig = {
  version: '0.26.1',
  releasedAt: '2026-12-11',
  title: '版本更新公告',
  summary: '',
  changes: [],
  updatePolicy: 'none',
  popupEnabled: false,
  updatedAt: '2026-12-11T00:00:00.000Z',
};

export function invalidateReleaseNoticeCache() {
  // No-op: release notice is read directly from global_settings by primary key
  // so multi-worker deployments never serve stale/flapping updatedAt values.
}

function isSameReleaseNoticeContent(a: ReleaseNoticeConfig, b: ReleaseNoticeConfig): boolean {
  if (
    a.version !== b.version
    || a.releasedAt !== b.releasedAt
    || a.title !== b.title
    || a.summary !== b.summary
    || a.updatePolicy !== b.updatePolicy
    || a.popupEnabled !== b.popupEnabled
    || a.changes.length !== b.changes.length
  ) {
    return false;
  }
  for (let i = 0; i < a.changes.length; i += 1) {
    if (a.changes[i]!.kind !== b.changes[i]!.kind || a.changes[i]!.description !== b.changes[i]!.description) {
      return false;
    }
  }
  return true;
}

export function normalizeReleaseNoticeConfig(raw: any): ReleaseNoticeConfig {
  if (!raw || typeof raw !== 'object') {
    return { ...DEFAULT_RELEASE_NOTICE_CONFIG, changes: [] };
  }
  const version = typeof raw.version === 'string' && raw.version.trim()
    ? raw.version.trim().slice(0, 32)
    : DEFAULT_RELEASE_NOTICE_CONFIG.version;
  const releasedAt = typeof raw.releasedAt === 'string' && raw.releasedAt.trim()
    ? raw.releasedAt.trim().slice(0, 32)
    : new Date().toISOString().slice(0, 10);
  const title = typeof raw.title === 'string' && raw.title.trim()
    ? raw.title.trim().slice(0, 80)
    : DEFAULT_RELEASE_NOTICE_CONFIG.title;
  const summary = typeof raw.summary === 'string'
    ? raw.summary.trim().slice(0, 400)
    : '';
  const updatePolicy: ReleaseUpdatePolicy = VALID_POLICIES.includes(raw.updatePolicy)
    ? raw.updatePolicy
    : 'none';
  const popupEnabled = Boolean(raw.popupEnabled);
  const rawChanges = Array.isArray(raw.changes) ? raw.changes : [];
  const changes: ReleaseChangeItem[] = rawChanges
    .map((entry: any) => {
      if (!entry || typeof entry !== 'object') return null;
      const description = typeof entry.description === 'string' ? entry.description.trim().slice(0, 300) : '';
      if (!description) return null;
      const kind: ReleaseChangeKind = VALID_KINDS.includes(entry.kind) ? entry.kind : 'improvement';
      return { kind, description };
    })
    .filter((entry: ReleaseChangeItem | null): entry is ReleaseChangeItem => entry !== null)
    .slice(0, 30);
  const updatedAt = typeof raw.updatedAt === 'string' && raw.updatedAt.trim()
    ? raw.updatedAt.trim()
    : new Date().toISOString();

  return {
    version,
    releasedAt,
    title,
    summary,
    changes,
    updatePolicy,
    popupEnabled,
    updatedAt,
  };
}

export async function loadReleaseNoticeConfig(conn: any = db): Promise<ReleaseNoticeConfig> {
  const row = (await conn
    .select()
    .from(schema.globalSettings)
    .where(eq(schema.globalSettings.key, RELEASE_NOTICE_CONFIG_KEY)))[0];
  return normalizeReleaseNoticeConfig(row?.value);
}

export async function saveReleaseNoticeConfig(patch: any, conn: any = db): Promise<ReleaseNoticeConfig> {
  const prev = await loadReleaseNoticeConfig(conn);
  const candidate = normalizeReleaseNoticeConfig({
    ...prev,
    ...(patch && typeof patch === 'object' ? patch : {}),
    updatedAt: prev.updatedAt,
  });
  if (isSameReleaseNoticeContent(prev, candidate)) {
    return prev;
  }
  const next: ReleaseNoticeConfig = {
    ...candidate,
    updatedAt: new Date().toISOString(),
  };
  await conn
    .insert(schema.globalSettings)
    .values({ key: RELEASE_NOTICE_CONFIG_KEY, value: next })
    .onConflictDoUpdate({
      target: schema.globalSettings.key,
      set: { value: next, updatedAt: new Date() },
    });
  invalidateReleaseNoticeCache();
  return next;
}
