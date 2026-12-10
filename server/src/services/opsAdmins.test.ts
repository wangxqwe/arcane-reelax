import { describe, expect, it } from 'vitest';
import {
  filterVisibleAdminSettings,
  matchOpsAdminLoginIdentifier,
  type OpsAdminRecord,
} from './opsAdmins.js';

describe('opsAdmins and settings allowlist', () => {
  const sampleOps: OpsAdminRecord[] = [
    {
      playerId: 'p-1',
      accountId: 'a-1',
      email: 'ops1@qq.com',
      publicId: 10023,
      nickname: '运营小鱼',
      note: '活动运营',
      addedAt: '2026-12-06T00:00:00.000Z',
      addedBy: 'admin',
    },
  ];

  it('matches ops admin login identifier by email, nickname, or publicId', () => {
    expect(matchOpsAdminLoginIdentifier(sampleOps, 'OPS1@qq.com')?.playerId).toBe('p-1');
    expect(matchOpsAdminLoginIdentifier(sampleOps, '运营小鱼')?.playerId).toBe('p-1');
    expect(matchOpsAdminLoginIdentifier(sampleOps, '10023')?.playerId).toBe('p-1');
    expect(matchOpsAdminLoginIdentifier(sampleOps, 'unknown')).toBeNull();
  });

  it('filters out all internal/useless runtime keys from admin settings', () => {
    const rows = [
      { key: 'site.branding', value: {} },
      { key: 'security.registration', value: {} },
      { key: 'weeklyTournamentActive', value: true },
      { key: 'cdk-idemp:abc', value: 1 },
      { key: 'player-pity:uuid', value: {} },
      { key: 'arcane-sacrifice-settlement:uuid', value: {} },
      { key: 'arcane-trophies:uuid', value: {} },
      { key: 'wb-collections:uuid', value: {} },
      { key: 'lighthouse-lottery-state', value: {} },
      { key: 'event.buff.meta', value: {} },
      { key: 'event.buff.schedules', value: [] },
      { key: 'admin.opsAccounts', value: [] },
      { key: 'bot.config', value: {} },
    ];
    const visible = filterVisibleAdminSettings(rows).map((r) => r.key);
    expect(visible).toEqual(['site.branding', 'security.registration', 'weeklyTournamentActive']);
  });
});
