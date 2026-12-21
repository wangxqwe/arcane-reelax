import { describe, expect, it } from 'vitest';
import {
  DEFAULT_RELEASE_NOTICE_CONFIG,
  loadReleaseNoticeConfig,
  RELEASE_NOTICE_CONFIG_KEY,
  saveReleaseNoticeConfig,
  type ReleaseNoticeConfig,
} from './releaseNotice.js';

function createFakeConn(initialValue?: ReleaseNoticeConfig) {
  let stored: ReleaseNoticeConfig | undefined = initialValue;
  let writeCount = 0;

  const conn = {
    select: () => ({
      from: () => ({
        where: async () => (stored ? [{ key: RELEASE_NOTICE_CONFIG_KEY, value: stored }] : []),
      }),
    }),
    insert: () => ({
      values: (row: { value: ReleaseNoticeConfig }) => ({
        onConflictDoUpdate: async () => {
          writeCount += 1;
          stored = row.value;
        },
      }),
    }),
  };

  return {
    conn,
    getWriteCount: () => writeCount,
    setStored: (val: ReleaseNoticeConfig) => {
      stored = val;
    },
  };
}

describe('releaseNotice service', () => {
  it('does not bump updatedAt or write to DB when saving identical content', async () => {
    const initial: ReleaseNoticeConfig = {
      ...DEFAULT_RELEASE_NOTICE_CONFIG,
      version: '0.8.1',
      releasedAt: '2026-12-19',
      title: '圣诞冬潮祭即将启幕与称号系统全面修复',
      summary: '测试摘要',
      changes: [{ kind: 'feature', description: '圣诞活动预热上线' }],
      updatePolicy: 'optional',
      popupEnabled: true,
      updatedAt: '2026-12-19T15:00:00.000Z',
    };
    const fake = createFakeConn(initial);

    const saved = await saveReleaseNoticeConfig({ version: '0.8.1' }, fake.conn);
    expect(saved.updatedAt).toBe(initial.updatedAt);
    expect(fake.getWriteCount()).toBe(0);
  });

  it('updates updatedAt and persists when substantive content changes', async () => {
    const initial: ReleaseNoticeConfig = {
      ...DEFAULT_RELEASE_NOTICE_CONFIG,
      version: '0.8.1',
      title: '旧标题',
      updatedAt: '2026-12-19T15:00:00.000Z',
    };
    const fake = createFakeConn(initial);

    const saved = await saveReleaseNoticeConfig({ title: '新标题' }, fake.conn);
    expect(saved.title).toBe('新标题');
    expect(saved.updatedAt).not.toBe(initial.updatedAt);
    expect(fake.getWriteCount()).toBe(1);
  });

  it('always reads latest DB state without stale cross-worker cache', async () => {
    const v1: ReleaseNoticeConfig = {
      ...DEFAULT_RELEASE_NOTICE_CONFIG,
      version: '0.8.1',
      updatedAt: '2026-12-19T15:00:00.000Z',
    };
    const v2: ReleaseNoticeConfig = {
      ...v1,
      version: '0.8.2',
      updatedAt: '2026-12-21T06:00:00.000Z',
    };
    const fake = createFakeConn(v1);

    const first = await loadReleaseNoticeConfig(fake.conn);
    expect(first.version).toBe('0.8.1');

    fake.setStored(v2);
    const second = await loadReleaseNoticeConfig(fake.conn);
    expect(second.version).toBe('0.8.2');
    expect(second.updatedAt).toBe('2026-12-21T06:00:00.000Z');
  });
});
