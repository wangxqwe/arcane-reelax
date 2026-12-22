import { beforeEach, describe, expect, it, vi } from 'vitest';
import { grantAdminTitle } from './adminPlayerAssets.js';

const mocks = vi.hoisted(() => ({
  lock: vi.fn(), grant: vi.fn(), audit: vi.fn(), state: vi.fn(),
  player: vi.fn(), transaction: vi.fn(),
}));
vi.mock('../db/client.js', () => ({ db: { transaction: mocks.transaction } }));
vi.mock('./playerLock.js', () => ({ lockPlayerTx: mocks.lock }));
vi.mock('./titles.js', () => ({
  GM_TITLE: { id: 'gm_tu_huang_di' }, ensureCanonicalTitles: vi.fn(),
  getPlayerTitlesState: mocks.state, grantPlayerSpecialTitleTx: mocks.grant,
}));

const player = { id: 'player-1', publicId: 10001, nickname: '试钓员' };
const tx = {
  select: () => ({ from: () => ({ where: mocks.player }) }),
  insert: () => ({ values: mocks.audit }),
};
const request = (titleId: string, reason = ' 活动奖励 ') =>
  grantAdminTitle(player.id, { titleId, reason }, 'admin');

describe('administrator title grants', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.transaction.mockImplementation(fn => fn(tx));
    mocks.player.mockResolvedValue([player]);
    mocks.state.mockResolvedValue({ titles: [
      { id: 'owned', isUnlocked: true }, { id: 'new', name: '守灯人', isUnlocked: false },
    ] });
  });

  it('rejects empty reasons and the GM badge before opening a transaction', async () => {
    await expect(request('new', '   ')).rejects.toThrow();
    await expect(request('gm_tu_huang_di')).rejects.toMatchObject({ status: 403 });
    expect(mocks.transaction).not.toHaveBeenCalled();
  });

  it('does not issue an unknown or previously unlocked title or grant to a missing player', async () => {
    await expect(request('unknown')).rejects.toMatchObject({ code: 'TITLE_NOT_FOUND' });
    await expect(request('owned')).rejects.toMatchObject({ code: 'TITLE_OWNED' });
    mocks.player.mockResolvedValue([]);
    await expect(request('new')).rejects.toMatchObject({ code: 'PLAYER_NOT_FOUND' });
    expect(mocks.grant).not.toHaveBeenCalled();
    expect(mocks.audit).not.toHaveBeenCalled();
  });

  it('checks ownership under the player lock and records the reason in the same transaction', async () => {
    await expect(request('new')).resolves.toEqual({ success: true, titleId: 'new' });
    expect(mocks.lock).toHaveBeenCalledWith(tx, player.id);
    expect(mocks.lock.mock.invocationCallOrder[0]).toBeLessThan(mocks.state.mock.invocationCallOrder[0]);
    expect(mocks.state).toHaveBeenCalledWith(player.id, tx);
    expect(mocks.grant).toHaveBeenCalledWith(tx, player.id, 'new');
    expect(mocks.audit).toHaveBeenCalledWith({
      actor: 'admin', action: 'player.grant_title', targetType: 'player', targetId: player.id,
      details: { publicId: 10001, nickname: '试钓员', titleId: 'new', titleName: '守灯人', reason: '活动奖励' },
    });
  });
});
