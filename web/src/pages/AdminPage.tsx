import { useState, useEffect, useRef } from 'react';
import { api, apiGet, apiPost, apiPut } from '../lib/api';
import { fmt } from '../lib/ui';
import AdminPlayerInspector from './AdminPlayerInspector';
import { AdminContentTab, AdminAnnouncementsTab, AdminSettingsTab, AdminMarketTab, AdminRmtTab, AdminSocialTab, AdminAuditTab, AdminBotsTab, AdminOpsAdminsTab } from './AdminExtended';

const WEATHER_LABELS: Record<string, string> = {
  clear: '晴朗 (clear)',
  rain: '雨幕 (rain)',
  gale: '强风 (gale)',
  mist: '浓雾 (mist)',
  heatwave: '热浪 (heatwave)',
  tempest: '雷暴 (tempest)',
  wither_tide: '枯潮 (wither_tide)',
  gilded_current: '金风 (gilded_current)',
  arcane_surge: '奥秘涌流 (arcane_surge)',
};

const BUFF_LABELS: Record<string, string> = {
  experience: '经验加成',
  gold: '金币加成',
  strength: '力量加成',
  intelligence: '智力加成',
  luck: '运气加成',
  endurance: '耐力加成',
};

const CHEST_OPTIONS = [
  { id: '', label: '不发放宝箱' },
  { id: 'rusted_gear_chest', label: '锈蚀宝箱' },
  { id: 'mysterious_gear_chest', label: '神话宝箱' },
  { id: 'arcane_gear_chest', label: '奥术宝箱' },
];

const ITEM_OPTIONS = [
  { id: '', label: '不发放材料' },
  { id: 'furnace_carbon', label: '炉岩碳' },
  { id: 'legendary_gear_crystal', label: '传说结晶' },
  { id: 'mythic_gear_crystal', label: '神话结晶' },
  { id: 'exotic_gear_crystal', label: '奇异结晶' },
  { id: 'relic_fragment_gift_box', label: '遗物碎片礼盒' },
  { id: 'arcane_guidance', label: '奥秘指引' },
  { id: 'event_red_packet', label: '活动红包' },
];

function fmtCnDateTime(iso?: string | null) {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return String(iso).slice(0, 16).replace('T', ' ');
  const parts = new Intl.DateTimeFormat('zh-CN', {
    timeZone: 'Asia/Shanghai',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).formatToParts(d);
  const get = (t: string) => parts.find((x) => x.type === t)?.value ?? '';
  return `${get('year')}-${get('month')}-${get('day')} ${get('hour')}:${get('minute')}`;
}

const OPS_ALLOWED_TABS = new Set(['overview', 'cdk', 'events', 'announcements', 'market', 'rmt', 'social']);

export default function AdminPage() {
  const [loggedIn, setLoggedIn] = useState<boolean | null>(null);
  const [adminRole, setAdminRole] = useState<'super' | 'ops'>('super');
  const [adminUser, setAdminUser] = useState('');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [tab, setTab] = useState<'overview' | 'players' | 'bots' | 'ops' | 'cdk' | 'events' | 'content' | 'announcements' | 'settings' | 'probability' | 'market' | 'rmt' | 'social' | 'logs' | 'audit'>('overview');
  const [overview, setOverview] = useState<any>(null);
  const [players, setPlayers] = useState<any[]>([]);
  const [playerQuery, setPlayerQuery] = useState('');
  const [playerSort, setPlayerSort] = useState('level_desc');
  const [cdks, setCdks] = useState<any[]>([]);
  const [logs, setLogs] = useState<any>(null);
  const [toasts, setToasts] = useState<Array<{ id: number; text: string; kind: 'success' | 'error' }>>([]);
  const nextToastId = useRef(1);

  const [allGold, setAllGold] = useState('');
  const [allRelics, setAllRelics] = useState('');
  const [allFragments, setAllFragments] = useState('');
  const [allReason, setAllReason] = useState('维护补偿');

  const dismissToast = (id: number) => {
    setToasts((prev) => prev.filter((item) => item.id !== id));
  };

  const toast = (msg: string, kind?: 'success' | 'error') => {
    const text = String(msg ?? '').trim();
    if (!text) return;
    const resolvedKind: 'success' | 'error' = kind
      ?? (/失败|错误|必须|不能|不足|无效|请填写|请输入|请检查|不存在|超限|禁止|异常|冲突|拒绝|未找到|Error/i.test(text) ? 'error' : 'success');
    const id = nextToastId.current++;
    setToasts((prev) => [...prev.slice(-4), { id, text, kind: resolvedKind }]);
    window.setTimeout(() => dismissToast(id), resolvedKind === 'error' ? 5500 : 3500);
  };

  useEffect(() => {
    apiGet<any>('/api/admin/me')
      .then((me) => {
        setAdminRole(me?.role === 'ops' ? 'ops' : 'super');
        setAdminUser(String(me?.username ?? ''));
        setLoggedIn(true);
      })
      .catch(() => setLoggedIn(false));
  }, []);

  useEffect(() => {
    if (adminRole === 'ops' && !OPS_ALLOWED_TABS.has(tab)) {
      setTab('overview');
    }
  }, [adminRole, tab]);

  useEffect(() => {
    if (!loggedIn) return;
    refresh();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loggedIn, tab, playerSort]);

  const refresh = async () => {
    if (tab === 'overview') setOverview(await apiGet('/api/admin/overview').catch(() => null));
    if (tab === 'players') {
      const r = await apiGet<any>(`/api/admin/players?q=${encodeURIComponent(playerQuery)}&sort=${encodeURIComponent(playerSort)}&limit=100`).catch(() => null);
      setPlayers(r?.players ?? []);
    }
    if (tab === 'cdk') setCdks((await apiGet<any>('/api/admin/cdks').catch(() => null))?.items ?? []);
    if (tab === 'logs') setLogs(await apiGet('/api/admin/logs').catch(() => null));
  };

  if (loggedIn === null) return <div className="page-loading"><span className="spin">◌</span>正在验证管理员身份</div>;

  if (!loggedIn) {
    return (
      <div className="standard-page admin-page" style={{ maxWidth: 420 }}>
        <header className="page-heading"><div><h1>管理后台</h1><p>Arcane Reelax Admin</p></div></header>
        <section className="auth-form" style={{ border: '1px solid var(--border)', padding: 24, borderRadius: 4 }}>
          <label style={{ display: 'block', marginTop: 10 }}>管理员账号（或运营玩家邮箱 / 昵称）
            <input style={{ width: '100%', marginTop: 6, border: '1px solid var(--border)', borderRadius: 3, padding: '10px 12px' }} value={username} onChange={(e) => setUsername(e.target.value)} />
          </label>
          <label style={{ display: 'block', marginTop: 10 }}>密码
            <input type="password" style={{ width: '100%', marginTop: 6, border: '1px solid var(--border)', borderRadius: 3, padding: '10px 12px' }} value={password} onChange={(e) => setPassword(e.target.value)} />
          </label>
          {error && <p className="operation-error">{error}</p>}
          <button className="primary-button" style={{ width: '100%', marginTop: 16 }} type="button" onClick={async () => {
            try {
              const r = await apiPost<any>('/api/admin/login', { username, password });
              setAdminRole(r?.role === 'ops' ? 'ops' : 'super');
              setAdminUser(String(r?.username ?? username));
              setTab('overview');
              setError('');
              setLoggedIn(true);
            } catch (e: any) { setError(e.message); }
          }}>登录管理后台</button>
        </section>
      </div>
    );
  }

  const isSuper = adminRole === 'super';

  return (
    <div className="standard-page admin-page" style={{ maxWidth: 1280 }}>
      <header className="page-heading">
        <div>
          <h1>{isSuper ? '管理后台' : `运营管理后台 · ${adminUser.replace(/^ops:/, '')}`}</h1>
          <p>{isSuper ? '玩家管理 · 运营人员 · 资源与道具发放 · CDK · 事件与增益 · 白名单与审计' : '游戏运营控制台 · 总览 · CDK 礼包码 · 事件与活动 Buff · 公告 · 市场 · 倒金审查 · 社交'}</p>
        </div>
        <div style={{ display: 'flex', gap: 8 }}>
          <button className="secondary-button" type="button" onClick={refresh}>刷新</button>
          <button className="secondary-button" type="button" onClick={async () => { await apiPost('/api/admin/logout', {}); setLoggedIn(false); }}>退出管理</button>
        </div>
      </header>
      {toasts.length > 0 && (
        <div className="admin-toast-stack" aria-live="polite">
          {toasts.map((item) => (
            <div key={item.id} className={`admin-toast admin-toast--${item.kind}`} role={item.kind === 'error' ? 'alert' : 'status'}>
              <span className="admin-toast-icon" aria-hidden="true">{item.kind === 'error' ? '✕' : '✓'}</span>
              <span className="admin-toast-text">{item.text}</span>
              <button className="admin-toast-close" type="button" aria-label="关闭提示" onClick={() => dismissToast(item.id)}>×</button>
            </div>
          ))}
        </div>
      )}

      <div className="segmented-control admin-tabs">
        <button type="button" aria-pressed={tab === 'overview'} onClick={() => setTab('overview')}>总览</button>
        {isSuper && <button type="button" aria-pressed={tab === 'players'} onClick={() => setTab('players')}>玩家</button>}
        {isSuper && <button type="button" aria-pressed={tab === 'ops'} onClick={() => setTab('ops')}>运营人员</button>}
        {isSuper && <button type="button" aria-pressed={tab === 'bots'} onClick={() => setTab('bots')}>人机管理</button>}
        <button type="button" aria-pressed={tab === 'cdk'} onClick={() => setTab('cdk')}>CDK 礼包码</button>
        <button type="button" aria-pressed={tab === 'events'} onClick={() => setTab('events')}>事件控制</button>
        {isSuper && <button type="button" aria-pressed={tab === 'content'} onClick={() => setTab('content')}>内容管理</button>}
        <button type="button" aria-pressed={tab === 'announcements'} onClick={() => setTab('announcements')}>公告</button>
        {isSuper && <button type="button" aria-pressed={tab === 'settings'} onClick={() => setTab('settings')}>参数</button>}
        {isSuper && <button type="button" aria-pressed={tab === 'probability'} onClick={() => setTab('probability')}>爆率</button>}
        <button type="button" aria-pressed={tab === 'market'} onClick={() => setTab('market')}>市场</button>
        <button type="button" aria-pressed={tab === 'rmt'} onClick={() => setTab('rmt')}>倒金审查</button>
        <button type="button" aria-pressed={tab === 'social'} onClick={() => setTab('social')}>公会与船队</button>
        {isSuper && <button type="button" aria-pressed={tab === 'logs'} onClick={() => setTab('logs')}>日志</button>}
        {isSuper && <button type="button" aria-pressed={tab === 'audit'} onClick={() => setTab('audit')}>审计</button>}
      </div>

      {tab === 'overview' && overview && (
        <div className="admin-grid">
          <div className="admin-stat"><span>总玩家</span><b className="mono">{fmt(overview.counts.players)}</b></div>
          <div className="admin-stat"><span>在线玩家</span><b className="mono">{fmt(overview.counts.onlinePlayers ?? 0)}</b></div>
          <div className="admin-stat"><span>人机</span><b className="mono">{fmt(overview.counts.bots ?? 0)}</b></div>
          <div className="admin-stat"><span>在线钓鱼批次</span><b className="mono">{fmt(overview.counts.activeRuns)}</b></div>
          <div className="admin-stat"><span>市场在售订单</span><b className="mono">{fmt(overview.counts.activeOrders)}</b></div>
          <div className="admin-stat"><span>公会</span><b className="mono">{fmt(overview.counts.guilds)}</b></div>
          <div className="admin-stat"><span>组队船</span><b className="mono">{fmt(overview.counts.partyBoats)}</b></div>
          <div className="admin-stat"><span>今日签到</span><b className="mono">{fmt(overview.counts.todayCheckIns)}</b></div>
          <div className="admin-stat"><span>全服金币（真人）</span><b className="gold-text mono">{fmt(overview.economy.gold)}</b></div>
          <div className="admin-stat"><span>全服遗物（真人）</span><b className="mono">{fmt(overview.economy.relics)}</b></div>
          <div className="admin-stat"><span>全服碎片（真人）</span><b className="mono">{fmt(overview.economy.fragments)}</b></div>
        </div>
      )}

      {tab === 'players' && (
        <>
          <details className="admin-panel admin-compensation">
            <summary>全服补偿发放</summary>
            <div className="admin-toolbar">
              <input placeholder="全服金币" value={allGold} onChange={(e) => setAllGold(e.target.value)} />
              <input placeholder="全服遗物" value={allRelics} onChange={(e) => setAllRelics(e.target.value)} />
              <input placeholder="全服碎片" value={allFragments} onChange={(e) => setAllFragments(e.target.value)} />
              <input placeholder="补偿原因" value={allReason} onChange={(e) => setAllReason(e.target.value)} />
              <button className="primary-button" type="button" onClick={async () => {
                if (!confirm(`确认向全服所有玩家发放：金币 ${allGold || 0}、遗物 ${allRelics || 0}、碎片 ${allFragments || 0}？`)) return;
                try {
                  const r = await apiPost<any>('/api/admin/players/grant-all', {
                    gold: Number(allGold || 0), relics: Number(allRelics || 0), fragments: Number(allFragments || 0), reason: allReason,
                  });
                  toast(`全服发放成功，覆盖 ${r.affected} 名玩家`);
                  setAllGold(''); setAllRelics(''); setAllFragments('');
                  refresh();
                } catch (e: any) { toast(`发放失败：${e.message}`); }
              }}>全服发放</button>
            </div>
          </details>

          <div className="admin-toolbar admin-player-search">
            <input aria-label="搜索玩家" placeholder="搜索玩家昵称 / ID / QQ邮箱 / IP" value={playerQuery} onChange={(e) => setPlayerQuery(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') refresh(); }} />
            <select value={playerSort} onChange={(e) => setPlayerSort(e.target.value)} style={{ minWidth: 160 }}>
              <option value="level_desc">按等级降序</option>
              <option value="created_desc">按注册时间最新</option>
              <option value="created_asc">按注册时间最早</option>
              <option value="gold_desc">按金币降序</option>
              <option value="relics_desc">按遗物降序</option>
              <option value="fragments_desc">按碎片降序</option>
              <option value="public_id_asc">按 ID 升序</option>
              <option value="public_id_desc">按 ID 降序</option>
            </select>
            <button className="secondary-button" type="button" onClick={refresh}>搜索</button>
          </div>
          <div className="admin-table-wrap admin-player-table-wrap">
            <table className="admin-table admin-player-table">
              <thead><tr><th>序号</th><th>ID</th><th>昵称 / 邮箱</th><th>IP / 注册时间</th><th>等级</th><th>资产（金/遗/碎）</th><th>状态</th><th>管理操作</th></tr></thead>
              <tbody>
                {players.length === 0 && <tr><td colSpan={8} className="muted" style={{ textAlign: 'center', padding: 28 }}>暂无匹配的玩家，请调整搜索条件。</td></tr>}
                {players.map((p, idx) => (
                  <AdminPlayerRow key={p.id} index={idx + 1} p={p} toast={toast} onChanged={refresh} />
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}

      {isSuper && tab === 'ops' && <AdminOpsAdminsTab toast={toast} />}
      {isSuper && tab === 'bots' && <AdminBotsTab toast={toast} />}
      {tab === 'cdk' && <AdminCdkTab cdks={cdks} toast={toast} onChanged={refresh} />}
      {tab === 'events' && <AdminEventsTab toast={toast} onChanged={refresh} />}
      {isSuper && tab === 'content' && <AdminContentTab toast={toast} />}

      {tab === 'announcements' && <AdminAnnouncementsTab toast={toast} />}
      {isSuper && tab === 'settings' && <AdminSettingsTab toast={toast} />}
      {isSuper && tab === 'probability' && <AdminProbabilityTab toast={toast} />}
      {tab === 'market' && <AdminMarketTab toast={toast} />}
      {tab === 'rmt' && <AdminRmtTab toast={toast} />}
      {tab === 'social' && <AdminSocialTab toast={toast} />}

      {isSuper && tab === 'audit' && <AdminAuditTab />}

      {isSuper && tab === 'logs' && logs && (
        <div className="admin-panels">
          <section className="admin-panel">
            <h3>CDK 兑换记录（{logs.redemptions?.length ?? 0}）</h3>
            <div className="admin-table-wrap">
              <table className="admin-table">
                <thead><tr><th>兑换码</th><th>玩家</th><th>时间</th></tr></thead>
                <tbody>
                  {logs.redemptions?.map((r: any) => (
                    <tr key={r.code + r.redeemedAt}>
                      <td className="mono">{r.code}</td>
                      <td>{r.nickname} <span className="muted mono">#{r.publicId}</span></td>
                      <td className="mono">{r.redeemedAt?.slice(0, 19).replace('T', ' ')}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>

          <section className="admin-panel">
            <h3>最近市场成交记录（{logs.trades?.length ?? 0}）</h3>
            <div className="admin-table-wrap">
              <table className="admin-table">
                <thead><tr><th>类型</th><th>数量</th><th>单价</th><th>卖家 → 买家</th><th>时间</th></tr></thead>
                <tbody>
                  {logs.trades?.map((t: any) => (
                    <tr key={t.id}>
                      <td>{t.assetType}</td>
                      <td className="mono">{fmt(t.quantity)}</td>
                      <td className="gold-text mono">{fmt(t.unitPrice)}</td>
                      <td>{t.sellerNickname} → {t.buyerNickname}</td>
                      <td className="mono">{t.createdAt?.slice(0, 19).replace('T', ' ')}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        </div>
      )}
    </div>
  );
}

type GrantFishOption = { id: string; name: string; rarity: string };

function newFishGrantRequestId() {
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  bytes[6] = (bytes[6] & 0x0f) | 0x40;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

function AdminFishGrant({ p, toast, onChanged }: { p: any; toast: (s: string) => void; onChanged: () => void }) {
  const [open, setOpen] = useState(false);
  const [fish, setFish] = useState<GrantFishOption[] | null>(null);
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState('');
  const [query, setQuery] = useState('');
  const [fishId, setFishId] = useState('');
  const [quantity, setQuantity] = useState('1');
  const [reason, setReason] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [grantError, setGrantError] = useState('');
  const inFlight = useRef(false);
  const request = useRef<{ payload: string; requestId: string } | null>(null);

  const loadFish = async () => {
    setLoading(true); setLoadError('');
    try {
      const data = await apiGet<{ fish: GrantFishOption[] }>('/api/admin/content/overview');
      setFish(data.fish);
    } catch (e: any) { setLoadError(`鱼种加载失败：${e.message}`); }
    finally { setLoading(false); }
  };
  const selected = fish?.find((f) => f.id === fishId);
  const needle = query.trim().toLocaleLowerCase();
  const filtered = (fish ?? []).filter((f) => f.id === fishId || !needle || `${f.name} ${f.id}`.toLocaleLowerCase().includes(needle));
  const amount = Number(quantity);
  const validAmount = Number.isInteger(amount) && amount >= 1 && amount <= 100000;
  const changed = () => { request.current = null; setGrantError(''); };

  const grant = async () => {
    if (inFlight.current || !selected || !validAmount) return;
    if (!confirm(`确认向 ${p.nickname}（玩家 ID：${p.publicId}）发放 ${selected.name}（${selected.id}）× ${fmt(amount)} 条？`)) return;
    inFlight.current = true; setSubmitting(true); setGrantError('');
    try {
      const body = { fishId, quantity: amount, reason: reason.trim() };
      const payload = JSON.stringify(body);
      if (!request.current || request.current.payload !== payload) {
        request.current = { payload, requestId: newFishGrantRequestId() };
      }
      const result = await apiPost<{ inventoryQuantity: number }>(`/api/admin/players/${p.id}/grant-fish`, {
        ...body, requestId: request.current.requestId,
      });
      request.current = null;
      setFishId(''); setQuantity('1'); setReason('');
      toast(`已向 ${p.nickname} 发放 ${selected.name} × ${fmt(amount)}，现持有 ${fmt(result.inventoryQuantity)} 条`);
      onChanged();
    } catch (e: any) {
      const message = `发鱼失败：${e.message}`;
      setGrantError(message); toast(message);
    } finally { inFlight.current = false; setSubmitting(false); }
  };

  return (
    <>
      <button className="secondary-button" type="button" aria-expanded={open} disabled={submitting} onClick={() => {
        setOpen(!open);
        if (!open && fish === null && !loading) void loadFish();
      }}>{open ? '收起发鱼' : '发鱼'}</button>
      {open && (
        <div style={{ flexBasis: '100%', maxWidth: 560, padding: 12, border: '1px solid var(--border)', borderRadius: 6, display: 'grid', gap: 8 }}>
          <b>向 {p.nickname}（ID：{p.publicId}）发放鱼</b>
          {loading && <span className="muted" role="status">正在加载鱼种…</span>}
          {loadError && <div role="alert">{loadError} <button className="secondary-button" type="button" disabled={loading} onClick={() => void loadFish()}>重试</button></div>}
          <label>搜索鱼种名称 / ID
            <input style={{ width: '100%' }} placeholder="输入名称或鱼种 ID" value={query} disabled={submitting} onChange={(e) => setQuery(e.target.value)} />
          </label>
          <label>发放鱼种
            <select style={{ width: '100%' }} value={fishId} disabled={loading || submitting || fish === null} onChange={(e) => { changed(); setFishId(e.target.value); }}>
              <option value="">请选择鱼种</option>
              {filtered.map((f) => <option key={f.id} value={f.id}>{f.name} · {f.id} · {f.rarity}</option>)}
            </select>
          </label>
          {!loading && fish !== null && filtered.length === 0 && <span className="muted">没有匹配的鱼种</span>}
          <label>数量（1–100000 条）
            <input type="number" min={1} max={100000} step={1} style={{ width: '100%' }} value={quantity} disabled={submitting} onChange={(e) => { changed(); setQuantity(e.target.value); }} />
          </label>
          <label>发放原因（选填）
            <input style={{ width: '100%' }} maxLength={120} placeholder="例如：活动奖励、补偿" value={reason} disabled={submitting} onChange={(e) => { changed(); setReason(e.target.value); }} />
          </label>
          <span className="muted" style={{ fontSize: 12 }}>直接加入鱼背包，不计入钓获次数与钓鱼排行榜。</span>
          {grantError && <span role="alert" style={{ color: 'var(--crimson)' }}>{grantError} 如需重试，请保持发放内容不变。</span>}
          <button className="primary-button" type="button" disabled={loading || submitting || !selected || !validAmount} onClick={() => void grant()}>{submitting ? '发放中…' : '确认发鱼'}</button>
        </div>
      )}
    </>
  );
}

function AdminPlayerRow({ index, p, toast, onChanged }: { index: number; p: any; toast: (s: string) => void; onChanged: () => void }) {
  const [gold, setGold] = useState('');
  const [relics, setRelics] = useState('');
  const [fragments, setFragments] = useState('');
  const [level, setLevel] = useState('');
  const [chestId, setChestId] = useState('');
  const [chestQty, setChestQty] = useState('1');
  const [itemId, setItemId] = useState('');
  const [itemQty, setItemQty] = useState('10');
  const [inspectorOpen, setInspectorOpen] = useState(false);

  const isBanned = p.marketAccessStatus === 'banned';
  const marketDisabled = p.marketAccessStatus === 'disabled';

  return (
    <tr>
      <td className="mono muted">{index}</td>
      <td className="mono">{p.publicId}</td>
      <td>
        <div><b>{p.nickname}</b></div>
        <div className="muted mono" style={{ fontSize: 12 }}>{p.email || '—'}</div>
      </td>
      <td className="mono" style={{ fontSize: 12, whiteSpace: 'nowrap' }}>
        <div title={p.lastLoginAt ? `最近活跃：${fmtCnDateTime(p.lastLoginAt)}` : undefined}>IP: {p.lastIp || '—'}</div>
        <div className="muted" title={p.createdAt || undefined}>注册: {fmtCnDateTime(p.createdAt)}</div>
      </td>
      <td className="mono">Lv.{fmt(p.level)}{p.reincarnationRound > 0 ? ` (${p.reincarnationRound}转)` : ''}</td>
      <td className="mono" style={{ fontSize: 12 }}>
        <div className="gold-text">金 {fmt(p.gold)}</div>
        <div>遗 {fmt(p.relics)} · 碎 {fmt(p.fragments)}</div>
      </td>
      <td>
        {isBanned ? <span style={{ color: 'var(--crimson)' }}>已封禁</span> : marketDisabled ? <span style={{ color: 'var(--brass)' }}>禁交易</span> : <span style={{ color: 'var(--reed)' }}>正常</span>}
      </td>
      <td className="admin-player-controls">
        <button className="primary-button admin-inspector-launch" type="button" onClick={() => setInspectorOpen(true)}>装备 / 属性</button>
        {inspectorOpen && <AdminPlayerInspector p={p} toast={toast} onChanged={onChanged} onClose={() => setInspectorOpen(false)} />}
        <details className="admin-player-more">
          <summary>更多管理</summary>
          <div className="admin-actions" style={{ flexWrap: 'wrap', gap: 6 }}>
          <input style={{ width: 84 }} placeholder="金币" value={gold} onChange={(e) => setGold(e.target.value)} />
          <input style={{ width: 68 }} placeholder="遗物" value={relics} onChange={(e) => setRelics(e.target.value)} />
          <input style={{ width: 68 }} placeholder="碎片" value={fragments} onChange={(e) => setFragments(e.target.value)} />
          <button className="primary-button" type="button" onClick={async () => {
            await apiPost(`/api/admin/players/${p.id}/grant`, {
              gold: Number(gold || 0), relics: Number(relics || 0), fragments: Number(fragments || 0),
            });
            setGold(''); setRelics(''); setFragments('');
            toast(`已发放：${p.nickname}`); onChanged();
          }}>发货币</button>

          <select value={chestId} onChange={(e) => setChestId(e.target.value)}>
            {CHEST_OPTIONS.map((o) => <option key={o.id} value={o.id}>{o.label}</option>)}
          </select>
          {chestId && <input style={{ width: 52 }} value={chestQty} onChange={(e) => setChestQty(e.target.value)} />}
          <select value={itemId} onChange={(e) => setItemId(e.target.value)}>
            {ITEM_OPTIONS.map((o) => <option key={o.id} value={o.id}>{o.label}</option>)}
          </select>
          {itemId && <input style={{ width: 52 }} value={itemQty} onChange={(e) => setItemQty(e.target.value)} />}
          {(chestId || itemId) && (
            <button className="primary-button" type="button" onClick={async () => {
              await apiPost(`/api/admin/players/${p.id}/grant-items`, {
                chestId: chestId || null, chestQuantity: chestId ? Number(chestQty || 0) : 0,
                itemId: itemId || null, itemQuantity: itemId ? Number(itemQty || 0) : 0,
              });
              setChestId(''); setItemId('');
              toast(`已发放道具/宝箱：${p.nickname}`); onChanged();
            }}>发道具</button>
          )}

          <AdminFishGrant p={p} toast={toast} onChanged={onChanged} />

          <input style={{ width: 64 }} placeholder="等级" value={level} onChange={(e) => setLevel(e.target.value)} />
          <button className="secondary-button" type="button" onClick={async () => {
            if (!level) return;
            await apiPost(`/api/admin/players/${p.id}/level`, { level: Number(level) });
            setLevel('');
            toast(`已设置等级：${p.nickname}`); onChanged();
          }}>设级</button>

          <button className="secondary-button" type="button" onClick={async () => {
            const nextName = prompt(`输入 ${p.nickname} 的新角色名（2-24字）：`, p.nickname);
            if (!nextName || nextName.trim() === p.nickname) return;
            try {
              await apiPost(`/api/admin/players/${p.id}/rename`, { nickname: nextName.trim() });
              toast(`已改名：${nextName.trim()}`); onChanged();
            } catch (e: any) { toast(`改名失败：${e.message}`); }
          }}>改名</button>

          <button className="secondary-button" type="button" onClick={async () => {
            await apiPost(`/api/admin/players/${p.id}/clear-fishing`, {});
            toast(`已清理 ${p.nickname} 的钓鱼批次`);
          }}>清钓鱼</button>

          <button className="secondary-button" type="button" onClick={async () => {
            const nextStatus = marketDisabled ? 'enabled' : 'disabled';
            await apiPost(`/api/admin/players/${p.id}/market-access`, { status: nextStatus });
            toast(`${p.nickname} 交易权限已${nextStatus === 'enabled' ? '启用' : '禁用'}`); onChanged();
          }}>{marketDisabled ? '启用交易' : '禁交易'}</button>

          <button className="secondary-button" type="button" onClick={async () => {
            const next = !p.leaderboardExcluded;
            try {
              await apiPost(`/api/admin/players/${p.id}/leaderboard-exclude`, { excluded: next });
              toast(`${p.nickname} 已${next ? '排除出' : '恢复进入'}排行榜`); onChanged();
            } catch (e: any) { toast(`操作失败：${e.message}`); }
          }}>{p.leaderboardExcluded ? '恢复排行榜' : '排除排行榜'}</button>

          <button className="secondary-button" type="button" onClick={async () => {
            if (!confirm(`重置 ${p.nickname} 的密码并使全部会话失效？`)) return;
            const result = await apiPost<any>(`/api/admin/players/${p.id}/reset-password`, {});
            toast(`临时密码：${result.temporaryPassword}`);
          }}>重置密码</button>

          {isBanned ? (
            <button className="primary-button" type="button" onClick={async () => {
              await apiPost(`/api/admin/players/${p.id}/unban`, {});
              toast(`已解封：${p.nickname}`); onChanged();
            }}>解封</button>
          ) : (
            <button className="danger-button" type="button" onClick={async () => {
              if (!confirm(`确认封禁 ${p.nickname}？`)) return;
              await apiPost(`/api/admin/players/${p.id}/ban`, { reason: '管理员操作' });
              toast(`已封禁：${p.nickname}`); onChanged();
            }}>封禁</button>
          )}
          </div>
        </details>
      </td>
    </tr>
  );
}

function AdminCdkTab({ cdks, toast, onChanged }: { cdks: any[]; toast: (s: string) => void; onChanged: () => void }) {
  const [gold, setGold] = useState('100000');
  const [relics, setRelics] = useState('0');
  const [fragments, setFragments] = useState('0');
  const [count, setCount] = useState('1');
  const [maxRedemptions, setMaxRedemptions] = useState('1');
  const [expiresDays, setExpiresDays] = useState('');
  const [prefix, setPrefix] = useState('ARC');
  const [customCode, setCustomCode] = useState('');
  const [chestId, setChestId] = useState('');
  const [chestQuantity, setChestQuantity] = useState('1');
  const [itemId, setItemId] = useState('');
  const [itemQuantity, setItemQuantity] = useState('0');
  const [dualRodEarlyAccess, setDualRodEarlyAccess] = useState(false);
  const [allowedPlayersInput, setAllowedPlayersInput] = useState('');
  const [playerSearchQuery, setPlayerSearchQuery] = useState('');
  const [playerSearchResults, setPlayerSearchResults] = useState<any[]>([]);
  const [playerSearchLoading, setPlayerSearchLoading] = useState(false);
  const [selectedPlayers, setSelectedPlayers] = useState<Array<{ publicId: number; nickname?: string }>>([]);
  const [generated, setGenerated] = useState('');

  const runPlayerSearch = async (q: string) => {
    const trimmed = q.trim();
    if (!trimmed) {
      setPlayerSearchResults([]);
      return;
    }
    setPlayerSearchLoading(true);
    try {
      const r = await apiGet<any>(`/api/admin/players/lookup?q=${encodeURIComponent(trimmed)}&limit=10`);
      setPlayerSearchResults(r?.players ?? []);
    } catch {
      setPlayerSearchResults([]);
    } finally {
      setPlayerSearchLoading(false);
    }
  };

  useEffect(() => {
    const trimmed = playerSearchQuery.trim();
    if (!trimmed) {
      setPlayerSearchResults([]);
      return;
    }
    const t = setTimeout(() => { runPlayerSearch(trimmed); }, 250);
    return () => clearTimeout(t);
  }, [playerSearchQuery]);

  const addSelectedPlayer = (p: any) => {
    const publicId = Number(p.publicId);
    if (!Number.isFinite(publicId) || publicId <= 0) return;
    setSelectedPlayers((prev) => {
      if (prev.some((x) => x.publicId === publicId)) return prev;
      const next = [...prev, { publicId, nickname: p.nickname }];
      setAllowedPlayersInput(next.map((x) => String(x.publicId)).join(', '));
      return next;
    });
  };

  const removeSelectedPlayer = (publicId: number) => {
    setSelectedPlayers((prev) => {
      const next = prev.filter((x) => x.publicId !== publicId);
      setAllowedPlayersInput(next.map((x) => String(x.publicId)).join(', '));
      return next;
    });
  };

  return (
    <>
      <section className="admin-panel">
        <h3>生成礼包码</h3>
        <div className="admin-form-card" style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(180px, 1fr))', gap: 10 }}>
          <label>生成数量<input value={count} onChange={(e) => setCount(e.target.value)} disabled={!!customCode.trim()} /></label>
          <label>自定义码名（可选）<input placeholder="如 VIP2026" value={customCode} onChange={(e) => setCustomCode(e.target.value)} /></label>
          <label>前缀<input value={prefix} onChange={(e) => setPrefix(e.target.value)} disabled={!!customCode.trim()} /></label>
          <label>单码最大使用次数<input value={maxRedemptions} onChange={(e) => setMaxRedemptions(e.target.value)} /></label>
          <label>有效天数（留空永不过期）<input placeholder="留空永不过期" value={expiresDays} onChange={(e) => setExpiresDays(e.target.value)} /></label>
          <label>金币<input value={gold} onChange={(e) => setGold(e.target.value)} /></label>
          <label>遗物<input value={relics} onChange={(e) => setRelics(e.target.value)} /></label>
          <label>碎片<input value={fragments} onChange={(e) => setFragments(e.target.value)} /></label>
          <label>附赠宝箱
            <select value={chestId} onChange={(e) => setChestId(e.target.value)}>
              {CHEST_OPTIONS.map((o) => <option key={o.id} value={o.id}>{o.label}</option>)}
            </select>
          </label>
          <label>宝箱数量<input value={chestQuantity} onChange={(e) => setChestQuantity(e.target.value)} disabled={!chestId} /></label>
          <label>附赠材料
            <select value={itemId} onChange={(e) => setItemId(e.target.value)}>
              {ITEM_OPTIONS.map((o) => <option key={o.id} value={o.id}>{o.label}</option>)}
            </select>
          </label>
          <label>材料数量<input value={itemQuantity} onChange={(e) => setItemQuantity(e.target.value)} disabled={!itemId} /></label>
          <div style={{ gridColumn: '1 / -1', border: '1px solid var(--border)', borderRadius: 4, padding: 10, background: 'rgba(255,255,255,0.02)' }}>
            <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
              <input
                style={{ flex: '1 1 240px' }}
                placeholder="输入玩家名字或游戏 ID 搜索并点击添加..."
                value={playerSearchQuery}
                onChange={(e) => setPlayerSearchQuery(e.target.value)}
                onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); runPlayerSearch(playerSearchQuery); } }}
              />
              <button className="secondary-button" type="button" onClick={() => runPlayerSearch(playerSearchQuery)} disabled={playerSearchLoading}>
                {playerSearchLoading ? '搜索中...' : '搜玩家'}
              </button>
              {selectedPlayers.length > 0 && (
                <button className="secondary-button" type="button" onClick={() => { setSelectedPlayers([]); setAllowedPlayersInput(''); }}>清空已选</button>
              )}
            </div>
            {playerSearchResults.length > 0 && (
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginTop: 8 }}>
                {playerSearchResults.map((sp) => {
                  const chosen = selectedPlayers.some((x) => x.publicId === Number(sp.publicId));
                  return (
                    <button
                      key={sp.id}
                      type="button"
                      className={chosen ? 'primary-button' : 'secondary-button'}
                      style={{ fontSize: 12, padding: '4px 10px' }}
                      onClick={() => (chosen ? removeSelectedPlayer(Number(sp.publicId)) : addSelectedPlayer(sp))}
                    >
                      #{sp.publicId} {sp.nickname} (Lv.{fmt(sp.level)}{sp.reincarnationRound > 0 ? ` · ${sp.reincarnationRound}转` : ''}) {chosen ? '✓ 已选' : '+ 添加'}
                    </button>
                  );
                })}
              </div>
            )}
            {selectedPlayers.length > 0 && (
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginTop: 8, alignItems: 'center' }}>
                <span className="muted" style={{ fontSize: 12 }}>已指定玩家：</span>
                {selectedPlayers.map((sp) => (
                  <button
                    key={sp.publicId}
                    type="button"
                    className="secondary-button mono"
                    style={{ fontSize: 12, padding: '2px 8px' }}
                    onClick={() => removeSelectedPlayer(sp.publicId)}
                    title="点击移除"
                  >
                    #{sp.publicId}{sp.nickname ? ` ${sp.nickname}` : ''} ×
                  </button>
                ))}
              </div>
            )}
            <label style={{ display: 'block', marginTop: 8 }}>
              指定兑换玩家 ID（留空不限，多个用逗号/空格分隔）
              <input
                placeholder="例如：10427, 10430（留空则全服玩家可兑换）"
                value={allowedPlayersInput}
                onChange={(e) => {
                  const val = e.target.value;
                  setAllowedPlayersInput(val);
                  const tokens = new Set(val.trim().split(/[\s,，;；]+/).filter((t) => /^\d+$/.test(t)).map(Number));
                  setSelectedPlayers((prev) => prev.filter((x) => tokens.has(x.publicId)));
                }}
              />
            </label>
          </div>
          <label style={{ display: 'flex', alignItems: 'center', gap: 6, gridColumn: 'span 2' }}>
            <input type="checkbox" checked={dualRodEarlyAccess} onChange={(e) => setDualRodEarlyAccess(e.target.checked)} style={{ width: 'auto' }} />
            <span>发放双属性鱼竿购买资格</span>
          </label>
        </div>
        <div className="admin-toolbar" style={{ marginTop: 12 }}>
          <button className="primary-button" type="button" onClick={async () => {
            const rawAllowed = allowedPlayersInput.trim();
            const mergedIds = new Set<number>();
            if (rawAllowed) {
              const tokens = rawAllowed.split(/[\s,，;；]+/).filter(Boolean);
              if (tokens.some((tok) => !/^\d+$/.test(tok) || Number(tok) <= 0)) {
                toast('指定玩家 ID 格式有误，请填写正整数 ID');
                return;
              }
              for (const tok of tokens) mergedIds.add(Number(tok));
            }
            const allowedPlayerPublicIds = [...mergedIds];
            try {
              const r = await apiPost<any>('/api/admin/cdks', {
                count: Number(count || 1),
                gold: Number(gold || 0),
                relics: Number(relics || 0),
                fragments: Number(fragments || 0),
                maxRedemptions: Number(maxRedemptions || 1),
                expiresDays: expiresDays.trim() ? Number(expiresDays) : null,
                prefix: prefix.trim() || 'ARC',
                customCode: customCode.trim() || null,
                chestId: chestId || null,
                chestQuantity: chestId ? Number(chestQuantity || 1) : 0,
                itemId: itemId || null,
                itemQuantity: itemId ? Number(itemQuantity || 0) : 0,
                dualRodEarlyAccess,
                allowedPlayerPublicIds,
              });
              setGenerated(r.codes.join('\n'));
              toast(`已生成 ${r.codes.length} 个礼包码`); onChanged();
            } catch (e: any) { toast(`生成失败：${e.message}`); }
          }}>生成礼包码</button>
          {generated && (
            <button className="secondary-button" type="button" onClick={() => {
              navigator.clipboard?.writeText(generated);
              toast('已复制全部礼包码到剪贴板');
            }}>一键复制</button>
          )}
        </div>
        {generated && (
          <div className="admin-cdk-output">
            <p className="muted">新生成的礼包码（玩家可在 设置 → CDK 兑换 使用）：</p>
            <pre>{generated}</pre>
          </div>
        )}
      </section>
      <section className="admin-panel">
        <h3>已生成礼包码（{cdks.length}）</h3>
        <div className="admin-table-wrap">
          <table className="admin-table">
            <thead><tr><th>兑换码</th><th>奖励</th><th>指定玩家</th><th>已用 / 上限</th><th>过期</th><th>操作</th></tr></thead>
            <tbody>
              {cdks.map((c) => {
                const allowedList: Array<{ publicId: number; nickname?: string }> = Array.isArray(c.payload?.allowedPlayers) && c.payload.allowedPlayers.length > 0
                  ? c.payload.allowedPlayers
                  : Array.isArray(c.payload?.allowedPlayerPublicIds)
                    ? c.payload.allowedPlayerPublicIds.map((id: number) => ({ publicId: id }))
                    : [];
                const allowedSummary = allowedList
                  .map((p) => p.nickname ? `#${p.publicId} ${p.nickname}` : `#${p.publicId}`)
                  .join('、');
                return (
                <tr key={c.code}>
                  <td className="mono">{c.code}</td>
                  <td>
                    {c.payload?.gold ? `金币 ${fmt(c.payload.gold)} ` : ''}
                    {c.payload?.relics ? `遗物 ${fmt(c.payload.relics)} ` : ''}
                    {c.payload?.fragments ? `碎片 ${fmt(c.payload.fragments)} ` : ''}
                    {c.payload?.chestId ? `宝箱 ${c.payload.chestId}×${c.payload.chestQuantity ?? c.payload.quantity ?? 1} ` : ''}
                    {c.payload?.itemId && c.payload?.itemQuantity ? `材料 ${c.payload.itemId}×${c.payload.itemQuantity} ` : ''}
                    {c.payload?.dualRodEarlyAccess ? '双属性鱼竿购买资格' : ''}
                  </td>
                  <td title={allowedSummary || undefined}>
                    {allowedList.length > 0 ? (
                      <>
                        {allowedList.slice(0, 3).map((p) => p.nickname ? `#${p.publicId} ${p.nickname}` : `#${p.publicId}`).join('、')}
                        {allowedList.length > 3 ? ` 等 ${allowedList.length} 人` : ''}
                      </>
                    ) : (
                      <span className="muted">不限</span>
                    )}
                  </td>
                  <td className="mono">{c.redemptions} / {c.maxRedemptions}</td>
                  <td>{c.expiresAt ? c.expiresAt.slice(0, 10) : '永不过期'}</td>
                  <td><button className="danger-button" type="button" onClick={async () => {
                    if (!confirm(`确认撤销礼包码「${c.code}」？`)) return;
                    try {
                      await apiPost(`/api/admin/cdks/${encodeURIComponent(c.code)}/revoke`, {});
                      toast('已撤销'); onChanged();
                    } catch (e: any) { toast(`撤销失败：${e.message}`); }
                  }}>撤销</button></td>
                </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>
    </>
  );
}

const WEEKDAY_LABELS = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'];

function AdminEventsTab({ toast, onChanged }: { toast: (s: string) => void; onChanged: () => void }) {
  const [resourceType, setResourceType] = useState('fish');
  const [target, setTarget] = useState('');
  const [sacrificeInfo, setSacrificeInfo] = useState<any>(null);
  const [sacRound1Time, setSacRound1Time] = useState('09:00');
  const [sacRound1FillTime, setSacRound1FillTime] = useState('09:50');
  const [sacRound2Time, setSacRound2Time] = useState('14:00');
  const [sacRound2FillTime, setSacRound2FillTime] = useState('14:50');
  const [sacSurgeHours, setSacSurgeHours] = useState('4');
  // 千金引潮
  const [goldenTide, setGoldenTide] = useState<any>(null);
  // 活动红包掉落
  const [redPacketStatus, setRedPacketStatus] = useState<any>(null);
  const [rpEnabled, setRpEnabled] = useState(false);
  const [rpRatePct, setRpRatePct] = useState('1');
  const [rpStartsAt, setRpStartsAt] = useState('');
  const [rpEndsAt, setRpEndsAt] = useState('');
  const [gtEnabled, setGtEnabled] = useState(true);
  const [gtTargetGold, setGtTargetGold] = useState('80000000');
  const [gtDurationMin, setGtDurationMin] = useState('15');
  const [gtMinContrib, setGtMinContrib] = useState('500000');
  const [gtChancePct, setGtChancePct] = useState('8');
  const [gtArcaneFish, setGtArcaneFish] = useState('2');
  const [gtExoticFish, setGtExoticFish] = useState('10');
  const [gtGuidance, setGtGuidance] = useState('1');
  const [gtChest, setGtChest] = useState('3');
  const [gtGiftBox, setGtGiftBox] = useState('5');
  // 千金引潮积分与兑换商店
  const [gtRankPts, setGtRankPts] = useState({ rank1: 100, rank2: 70, rank3: 50, rank4: 35, rank5: 25, top10: 15, participation: 10 });
  const [gtShopItems, setGtShopItems] = useState<any[]>([]);
  const [weatherId, setWeatherId] = useState('arcane_surge');
  const [buffType, setBuffType] = useState('experience');
  const [buffPercent, setBuffPercent] = useState('30');
  const [buffHours, setBuffHours] = useState('4');
  const [activeBuffs, setActiveBuffs] = useState<any[]>([]);
  const [lightMinutes, setLightMinutes] = useState('60');
  const [broadcastMsg, setBroadcastMsg] = useState('');
  const [broadcastMin, setBroadcastMin] = useState('30');

  // 活动 Buff（手动 + 自动开启）
  const [eventTag, setEventTag] = useState('活动经验加成');
  const [eventBuffType, setEventBuffType] = useState('experience');
  const [eventBuffPercent, setEventBuffPercent] = useState('50');
  const [eventBuffMinutes, setEventBuffMinutes] = useState('120');
  const [activeEventBuffs, setActiveEventBuffs] = useState<any[]>([]);
  const [eventSchedules, setEventSchedules] = useState<any[]>([]);

  const [schedName, setSchedName] = useState('每日晚间经验活动');
  const [schedType, setSchedType] = useState('experience');
  const [schedPercent, setSchedPercent] = useState('50');
  const [schedDuration, setSchedDuration] = useState('120');
  const [schedTime, setSchedTime] = useState('20:00');
  const [schedDays, setSchedDays] = useState<number[]>([]);

  const loadBuffs = async () => {
    const [r, eb, si, gt, rp, gtShop] = await Promise.all([
      apiGet<any>('/api/admin/global-buffs').catch(() => null),
      apiGet<any>('/api/admin/event-buffs').catch(() => null),
      apiGet<any>('/api/admin/events/sacrifice/info').catch(() => null),
      apiGet<any>('/api/admin/events/golden-tide').catch(() => null),
      apiGet<any>('/api/admin/events/red-packet').catch(() => null),
      apiGet<any>('/api/admin/events/golden-tide/shop').catch(() => null),
    ]);
    setActiveBuffs(r?.items ?? []);
    setActiveEventBuffs(eb?.active ?? []);
    setEventSchedules(eb?.schedules ?? []);
    setSacrificeInfo(si);
    setGoldenTide(gt);
    setRedPacketStatus(rp);
    if (gtShop?.config) {
      if (gtShop.config.rankPoints) setGtRankPts({ ...gtShop.config.rankPoints });
      if (Array.isArray(gtShop.config.items)) setGtShopItems(gtShop.config.items);
    }
    if (rp?.config) {
      setRpEnabled(Boolean(rp.config.enabled));
      setRpRatePct(String(Math.round((Number(rp.config.dropRatePerCast ?? 0.01) * 100) * 1000) / 1000));
      setRpStartsAt(rp.config.startsAt ? String(rp.config.startsAt).slice(0, 16) : '');
      setRpEndsAt(rp.config.endsAt ? String(rp.config.endsAt).slice(0, 16) : '');
    }
    if (gt?.config) {
      setGtEnabled(Boolean(gt.config.enabled));
      setGtTargetGold(String(gt.config.targetGold ?? 80000000));
      setGtDurationMin(String(gt.config.durationMinutes ?? 15));
      setGtMinContrib(String(gt.config.minContributionGold ?? 500000));
      setGtChancePct(String(Math.round((Number(gt.config.triggerChancePerCast ?? 0.08) * 100) * 100) / 100));
      setGtArcaneFish(String(gt.config.pool?.arcaneFish ?? 2));
      setGtExoticFish(String(gt.config.pool?.exoticFish ?? 10));
      setGtGuidance(String(gt.config.pool?.arcaneGuidance ?? 1));
      setGtChest(String(gt.config.pool?.arcaneChest ?? 3));
      setGtGiftBox(String(gt.config.pool?.giftBox ?? 5));
    }
    if (si?.schedule) {
      setSacRound1Time(String(si.schedule.round1Time ?? '09:00'));
      setSacRound1FillTime(String(si.schedule.round1FillTime ?? '09:50'));
      setSacRound2Time(String(si.schedule.round2Time ?? '14:00'));
      setSacRound2FillTime(String(si.schedule.round2FillTime ?? '14:50'));
      setSacSurgeHours(String(si.schedule.surgeHours ?? 4));
    }
  };
  useEffect(() => { loadBuffs(); }, []);

  const toggleSchedDay = (day: number) => {
    setSchedDays((prev) => (prev.includes(day) ? prev.filter((d) => d !== day) : [...prev, day].sort((a, b) => a - b)));
  };

  return (
    <div className="admin-panels">
      <section className="admin-panel">
        <h3>活动 Buff · 手动开启（当前生效 {activeEventBuffs.length} 条）</h3>
        <p className="admin-muted" style={{ marginBottom: 8 }}>
          活动 Buff 将作为「活动加成」对全服生效并展示在商店与钓鱼收益明细中，与个人/玩家全服增益独立乘算。
        </p>
        <div className="admin-toolbar">
          <label>活动名称 <input style={{ width: 150 }} value={eventTag} onChange={(e) => setEventTag(e.target.value)} placeholder="如：周末经验活动" /></label>
          <label>类型
            <select value={eventBuffType} onChange={(e) => setEventBuffType(e.target.value)}>
              {Object.entries(BUFF_LABELS).map(([k, label]) => <option key={k} value={k}>{label}</option>)}
            </select>
          </label>
          <label>幅度（%）<input type="number" step="0.1" min="1" max="1000" style={{ width: 90 }} value={eventBuffPercent} onChange={(e) => setEventBuffPercent(e.target.value)} /></label>
          <label>时长（分钟）<input style={{ width: 80 }} value={eventBuffMinutes} onChange={(e) => setEventBuffMinutes(e.target.value)} /></label>
          <button className="primary-button" type="button" onClick={async () => {
            await apiPost('/api/admin/event-buffs', {
              displayTag: eventTag.trim() || undefined,
              buffType: eventBuffType,
              bonusBasisPoints: Math.round(Number(eventBuffPercent) * 100),
              durationMinutes: Number(eventBuffMinutes),
            });
            toast('已手动开启活动 Buff');
            loadBuffs();
          }}>手动开启</button>
        </div>
        {activeEventBuffs.length > 0 && (
          <div className="admin-table-wrap" style={{ marginTop: 10 }}>
            <table className="admin-table">
              <thead><tr><th>活动名称</th><th>类型</th><th>幅度</th><th>开启方式</th><th>截止时间（北京时间）</th><th>操作</th></tr></thead>
              <tbody>
                {activeEventBuffs.map((b) => (
                  <tr key={b.id}>
                    <td>{b.displayTag}</td>
                    <td>{BUFF_LABELS[b.buffType] ?? b.buffType}</td>
                    <td className="mono">+{Number((b.bonusBasisPoints / 100).toFixed(2))}%</td>
                    <td>{b.mode === 'auto' ? '自动定时' : '手动开启'}</td>
                    <td className="mono">{fmtCnDateTime(b.endsAt)}</td>
                    <td><button className="danger-button" type="button" onClick={async () => {
                      await api(`/api/admin/event-buffs/${b.id}`, { method: 'DELETE' });
                      toast('已撤销活动 Buff'); loadBuffs();
                    }}>撤销</button></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section className="admin-panel">
        <h3>活动 Buff · 自动定时开启（共 {eventSchedules.length} 条规则）</h3>
        <div className="admin-toolbar">
          <label>规则名称 <input style={{ width: 150 }} value={schedName} onChange={(e) => setSchedName(e.target.value)} /></label>
          <label>类型
            <select value={schedType} onChange={(e) => setSchedType(e.target.value)}>
              {Object.entries(BUFF_LABELS).map(([k, label]) => <option key={k} value={k}>{label}</option>)}
            </select>
          </label>
          <label>幅度（%）<input type="number" step="0.1" min="1" max="1000" style={{ width: 85 }} value={schedPercent} onChange={(e) => setSchedPercent(e.target.value)} /></label>
          <label>持续（分钟）<input style={{ width: 75 }} value={schedDuration} onChange={(e) => setSchedDuration(e.target.value)} /></label>
          <label>开始时间（北京时间）<input type="time" value={schedTime} onChange={(e) => setSchedTime(e.target.value)} /></label>
          <button className="primary-button" type="button" onClick={async () => {
            const [hh, mm] = schedTime.split(':').map((x) => Number(x));
            await apiPost('/api/admin/event-buffs/schedules', {
              name: schedName.trim() || '定时活动加成',
              enabled: true,
              buffType: schedType,
              bonusBasisPoints: Math.round(Number(schedPercent) * 100),
              durationMinutes: Number(schedDuration),
              daysOfWeek: schedDays,
              startHour: Number.isFinite(hh) ? hh : 20,
              startMinute: Number.isFinite(mm) ? mm : 0,
            });
            toast('已添加活动 Buff 自动开启规则');
            loadBuffs();
          }}>添加规则</button>
        </div>
        <div className="admin-toolbar" style={{ marginTop: 6, gap: 6 }}>
          <span className="admin-muted">生效星期（不选 = 每天）：</span>
          {WEEKDAY_LABELS.map((label, idx) => (
            <label key={idx} style={{ display: 'inline-flex', alignItems: 'center', gap: 3, cursor: 'pointer' }}>
              <input type="checkbox" checked={schedDays.includes(idx)} onChange={() => toggleSchedDay(idx)} />
              {label}
            </label>
          ))}
        </div>
        {eventSchedules.length > 0 && (
          <div className="admin-table-wrap" style={{ marginTop: 10 }}>
            <table className="admin-table">
              <thead><tr><th>规则名称</th><th>类型</th><th>幅度</th><th>周期</th><th>开始时间</th><th>持续</th><th>状态</th><th>操作</th></tr></thead>
              <tbody>
                {eventSchedules.map((s) => (
                  <tr key={s.id}>
                    <td>{s.name}</td>
                    <td>{BUFF_LABELS[s.buffType] ?? s.buffType}</td>
                    <td className="mono">+{Number((s.bonusBasisPoints / 100).toFixed(2))}%</td>
                    <td>{!s.daysOfWeek?.length ? '每天' : s.daysOfWeek.map((d: number) => WEEKDAY_LABELS[d]).join('、')}</td>
                    <td className="mono">{String(s.startHour).padStart(2, '0')}:{String(s.startMinute).padStart(2, '0')}</td>
                    <td className="mono">{s.durationMinutes} 分钟</td>
                    <td>{s.enabled ? '已启用' : '已停用'}</td>
                    <td style={{ display: 'flex', gap: 6 }}>
                      <button className="secondary-button" type="button" onClick={async () => {
                        await apiPut(`/api/admin/event-buffs/schedules/${s.id}`, { enabled: !s.enabled });
                        toast(s.enabled ? '已停用该规则' : '已启用该规则');
                        loadBuffs();
                      }}>{s.enabled ? '停用' : '启用'}</button>
                      <button className="danger-button" type="button" onClick={async () => {
                        await api(`/api/admin/event-buffs/schedules/${s.id}`, { method: 'DELETE' });
                        toast('已删除该规则');
                        loadBuffs();
                      }}>删除</button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section className="admin-panel">
        <h3>奥术献祭 · 定时与轮次控制</h3>
        {sacrificeInfo && (
          <p className="admin-muted" style={{ marginBottom: 8 }}>
            当前全服人数：<b>{sacrificeInfo.players?.total ?? 0}</b>（真实 {sacrificeInfo.players?.real ?? 0} + 人机 {sacrificeInfo.players?.bots ?? 0}）
            · 自动目标：鱼 {fmt(sacrificeInfo.targets?.fish ?? 0)} / 金币 {fmt(sacrificeInfo.targets?.gold ?? 0)} / 遗物 {fmt(sacrificeInfo.targets?.relic ?? 0)}
            （每日 {sacRound1Time} / {sacRound2Time} 开启捐献，{sacRound1FillTime} / {sacRound2FillTime} 未捐满时由人机自动补齐开启涌流；连续完成多轮时奥秘涌流时长自动叠加）
            {sacrificeInfo.activeSurge?.isActive && (
              <> · 当前涌流生效至 <b className="mono">{new Date(sacrificeInfo.activeSurge.endsAt).toLocaleString('zh-CN')}</b></>
            )}
          </p>
        )}
        <div className="admin-toolbar" style={{ marginBottom: 10 }}>
          <label>第 1 轮开启
            <input type="time" value={sacRound1Time} onChange={(e) => setSacRound1Time(e.target.value)} />
          </label>
          <label>第 1 轮人机补齐
            <input type="time" value={sacRound1FillTime} onChange={(e) => setSacRound1FillTime(e.target.value)} />
          </label>
          <label>第 2 轮开启
            <input type="time" value={sacRound2Time} onChange={(e) => setSacRound2Time(e.target.value)} />
          </label>
          <label>第 2 轮人机补齐
            <input type="time" value={sacRound2FillTime} onChange={(e) => setSacRound2FillTime(e.target.value)} />
          </label>
          <label>单轮涌流（小时）
            <input type="number" min="1" max="24" style={{ width: 68 }} value={sacSurgeHours} onChange={(e) => setSacSurgeHours(e.target.value)} />
          </label>
          <button className="secondary-button" type="button" onClick={async () => {
            await apiPut('/api/admin/events/sacrifice/schedule', {
              round1Time: sacRound1Time,
              round1FillTime: sacRound1FillTime,
              round2Time: sacRound2Time,
              round2FillTime: sacRound2FillTime,
              surgeHours: Number(sacSurgeHours) || 4,
            });
            toast(`已保存奥术献祭定时配置（${sacRound1Time}/${sacRound1FillTime}、${sacRound2Time}/${sacRound2FillTime}，单轮 ${Number(sacSurgeHours) || 4} 小时）`);
            loadBuffs();
          }}>保存定时配置</button>
        </div>
        <div className="admin-toolbar">
          <label>资源
            <select value={resourceType} onChange={(e) => setResourceType(e.target.value)}>
              <option value="fish">鱼</option><option value="gold">金币</option><option value="relic">遗物</option>
            </select>
          </label>
          <label>目标值 <input value={target} onChange={(e) => setTarget(e.target.value)} placeholder="留空按全服人数自动计算" /></label>
          <button className="primary-button" type="button" onClick={async () => {
            const num = Number(target);
            const r = await apiPost<any>('/api/admin/events/sacrifice/round', {
              resourceType,
              ...(target.trim() && Number.isFinite(num) && num > 0 ? { target: num } : {}),
            });
            toast(`已开启新一轮献祭（目标 ${fmt(r?.target ?? 0)}）`);
            loadBuffs();
            onChanged();
          }}>开启</button>
          <button className="secondary-button" type="button" onClick={async () => {
            const r = await apiPost<any>('/api/admin/events/sacrifice/complete', {});
            const endStr = r?.effectEndsAt ? `，涌流至 ${new Date(r.effectEndsAt).toLocaleString('zh-CN')}` : '';
            toast(`已强制完成当前轮${endStr}`);
            loadBuffs();
            onChanged();
          }}>强制完成当前轮</button>
        </div>
      </section>

      <section className="admin-panel">
        <h3>千金引潮 · 配置与监控</h3>
        <p className="admin-muted" style={{ marginBottom: 8 }}>
          全服真实玩家向指定地图撒金打窝，蓄满目标后立即触发限量稀缺鱼潮（仅本场参与撒金的玩家可抢钓），同时发放首席窝主/前 3 名/满百万保底奖励。
        </p>
        <div className="admin-toolbar" style={{ marginBottom: 8 }}>
          <label>状态
            <select value={gtEnabled ? 'true' : 'false'} onChange={(e) => setGtEnabled(e.target.value === 'true')}>
              <option value="true">已开启</option>
              <option value="false">已暂停</option>
            </select>
          </label>
          <label>触发门槛（金币）<input type="number" style={{ width: 120 }} value={gtTargetGold} onChange={(e) => setGtTargetGold(e.target.value)} /></label>
          <label>持续（分钟）<input type="number" style={{ width: 70 }} value={gtDurationMin} onChange={(e) => setGtDurationMin(e.target.value)} /></label>
          <label>最低打窝（金币）<input type="number" style={{ width: 100 }} value={gtMinContrib} onChange={(e) => setGtMinContrib(e.target.value)} /></label>
          <label>单杆抢钓率（%）<input type="number" step="0.5" style={{ width: 72 }} value={gtChancePct} onChange={(e) => setGtChancePct(e.target.value)} /></label>
        </div>
        <div className="admin-toolbar" style={{ marginBottom: 10 }}>
          <label>奥秘鱼<input type="number" min="0" style={{ width: 60 }} value={gtArcaneFish} onChange={(e) => setGtArcaneFish(e.target.value)} /></label>
          <label>奇异鱼<input type="number" min="0" style={{ width: 60 }} value={gtExoticFish} onChange={(e) => setGtExoticFish(e.target.value)} /></label>
          <label>奥秘指引<input type="number" min="0" style={{ width: 60 }} value={gtGuidance} onChange={(e) => setGtGuidance(e.target.value)} /></label>
          <label>奥术宝箱<input type="number" min="0" style={{ width: 60 }} value={gtChest} onChange={(e) => setGtChest(e.target.value)} /></label>
          <label>遗物礼盒<input type="number" min="0" style={{ width: 60 }} value={gtGiftBox} onChange={(e) => setGtGiftBox(e.target.value)} /></label>
          <button className="primary-button" type="button" onClick={async () => {
            await apiPut('/api/admin/events/golden-tide/config', {
              enabled: gtEnabled,
              targetGold: Number(gtTargetGold) || 30000000,
              durationMinutes: Number(gtDurationMin) || 15,
              minContributionGold: Number(gtMinContrib) || 100000,
              triggerChancePerCast: Math.max(0.005, Math.min(1, (Number(gtChancePct) || 8) / 100)),
              pool: {
                arcaneFish: Number(gtArcaneFish) || 0,
                exoticFish: Number(gtExoticFish) || 0,
                arcaneGuidance: Number(gtGuidance) || 0,
                arcaneChest: Number(gtChest) || 0,
                giftBox: Number(gtGiftBox) || 0,
              },
            });
            toast('千金引潮配置已保存');
            loadBuffs();
          }}>保存千金引潮配置</button>
        </div>
        {((goldenTide?.activeTides?.length ?? 0) > 0 || (goldenTide?.chargingRounds?.length ?? 0) > 0) && (
          <div className="admin-table-wrap">
            <table className="admin-table">
              <thead><tr><th>地图</th><th>状态</th><th>进度 / 剩余限量</th><th>参与人数</th><th>操作</th></tr></thead>
              <tbody>
                {[...(goldenTide?.activeTides ?? []), ...(goldenTide?.chargingRounds ?? [])].map((r: any) => (
                  <tr key={r.id}>
                    <td><b>{r.biomeName}</b> <span className="muted mono">({r.biomeId})</span></td>
                    <td>{r.status === 'active' ? '引潮进行中' : '撒金蓄能中'}</td>
                    <td className="mono">
                      {r.status === 'active'
                        ? `剩余 ${r.remainingTotal}/${r.initialTotal}（至 ${r.endsAt ? new Date(r.endsAt).toLocaleTimeString('zh-CN') : '--'}）`
                        : `${fmt(r.progressGold)} / ${fmt(r.targetGold)}`}
                    </td>
                    <td className="mono">{r.contributorCount} 人</td>
                    <td>
                      <button className="danger-button" type="button" onClick={async () => {
                        if (!window.confirm(`确认强制结束/重置【${r.biomeName}】的千金引潮？`)) return;
                        await api(`/api/admin/events/golden-tide/biomes/${encodeURIComponent(r.biomeId)}`, { method: 'DELETE' });
                        toast(`已重置【${r.biomeName}】`);
                        loadBuffs();
                      }}>重置</button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section className="admin-panel">
        <h3>千金引潮 · 积分与兑换商店配置</h3>
        <p className="admin-muted" style={{ marginBottom: 8 }}>
          每场千金引潮开启时，按本场撒金排名（满 100 万入场）自动发放千金积分；下方可自定义排名积分与商店可兑换物品。
        </p>
        <div className="admin-toolbar" style={{ marginBottom: 10 }}>
          <label>第1名<input type="number" min="0" style={{ width: 64 }} value={gtRankPts.rank1} onChange={(e) => setGtRankPts({ ...gtRankPts, rank1: Number(e.target.value) || 0 })} /></label>
          <label>第2名<input type="number" min="0" style={{ width: 64 }} value={gtRankPts.rank2} onChange={(e) => setGtRankPts({ ...gtRankPts, rank2: Number(e.target.value) || 0 })} /></label>
          <label>第3名<input type="number" min="0" style={{ width: 64 }} value={gtRankPts.rank3} onChange={(e) => setGtRankPts({ ...gtRankPts, rank3: Number(e.target.value) || 0 })} /></label>
          <label>第4名<input type="number" min="0" style={{ width: 64 }} value={gtRankPts.rank4} onChange={(e) => setGtRankPts({ ...gtRankPts, rank4: Number(e.target.value) || 0 })} /></label>
          <label>第5名<input type="number" min="0" style={{ width: 64 }} value={gtRankPts.rank5} onChange={(e) => setGtRankPts({ ...gtRankPts, rank5: Number(e.target.value) || 0 })} /></label>
          <label>6–10名<input type="number" min="0" style={{ width: 64 }} value={gtRankPts.top10} onChange={(e) => setGtRankPts({ ...gtRankPts, top10: Number(e.target.value) || 0 })} /></label>
          <label>入场参与<input type="number" min="0" style={{ width: 64 }} value={gtRankPts.participation} onChange={(e) => setGtRankPts({ ...gtRankPts, participation: Number(e.target.value) || 0 })} /></label>
        </div>
        <div className="admin-table-wrap" style={{ marginBottom: 10 }}>
          <table className="admin-table">
            <thead>
              <tr>
                <th>名称</th>
                <th>说明</th>
                <th>奖励类型</th>
                <th>道具 / 宝箱</th>
                <th>数量</th>
                <th>积分价</th>
                <th>日限购</th>
                <th>总限购</th>
                <th>上架</th>
                <th>操作</th>
              </tr>
            </thead>
            <tbody>
              {gtShopItems.map((it, idx) => (
                <tr key={it.id || idx}>
                  <td><input type="text" style={{ width: 120 }} value={it.name ?? ''} onChange={(e) => { const next = [...gtShopItems]; next[idx] = { ...it, name: e.target.value }; setGtShopItems(next); }} /></td>
                  <td><input type="text" style={{ width: 140 }} value={it.description ?? ''} onChange={(e) => { const next = [...gtShopItems]; next[idx] = { ...it, description: e.target.value }; setGtShopItems(next); }} /></td>
                  <td>
                    <select value={it.rewardType ?? 'item'} onChange={(e) => {
                      const rt = e.target.value;
                      const next = [...gtShopItems];
                      next[idx] = { ...it, rewardType: rt, rewardId: rt === 'item' ? 'furnace_carbon' : rt === 'chest' ? 'arcane_gear_chest' : null };
                      setGtShopItems(next);
                    }}>
                      <option value="item">道具</option>
                      <option value="chest">宝箱</option>
                      <option value="gold">金币</option>
                      <option value="relics">遗物</option>
                      <option value="fragments">奥秘碎片</option>
                      <option value="lighthouse_draws">灯塔抽奖</option>
                    </select>
                  </td>
                  <td>
                    {it.rewardType === 'item' ? (
                      <select value={it.rewardId ?? 'furnace_carbon'} onChange={(e) => { const next = [...gtShopItems]; next[idx] = { ...it, rewardId: e.target.value }; setGtShopItems(next); }}>
                        {ITEM_OPTIONS.filter((o) => o.id).map((o) => <option key={o.id} value={o.id}>{o.label}</option>)}
                      </select>
                    ) : it.rewardType === 'chest' ? (
                      <select value={it.rewardId ?? 'arcane_gear_chest'} onChange={(e) => { const next = [...gtShopItems]; next[idx] = { ...it, rewardId: e.target.value }; setGtShopItems(next); }}>
                        {CHEST_OPTIONS.filter((o) => o.id).map((o) => <option key={o.id} value={o.id}>{o.label}</option>)}
                      </select>
                    ) : <span className="muted">—</span>}
                  </td>
                  <td><input type="number" min="1" style={{ width: 72 }} value={it.quantity ?? 1} onChange={(e) => { const next = [...gtShopItems]; next[idx] = { ...it, quantity: Number(e.target.value) || 1 }; setGtShopItems(next); }} /></td>
                  <td><input type="number" min="1" style={{ width: 68 }} value={it.costPoints ?? 50} onChange={(e) => { const next = [...gtShopItems]; next[idx] = { ...it, costPoints: Number(e.target.value) || 1 }; setGtShopItems(next); }} /></td>
                  <td><input type="number" min="0" style={{ width: 60 }} placeholder="不限" value={it.dailyLimit ?? ''} onChange={(e) => { const next = [...gtShopItems]; next[idx] = { ...it, dailyLimit: e.target.value === '' ? null : (Number(e.target.value) || null) }; setGtShopItems(next); }} /></td>
                  <td><input type="number" min="0" style={{ width: 60 }} placeholder="不限" value={it.totalLimit ?? ''} onChange={(e) => { const next = [...gtShopItems]; next[idx] = { ...it, totalLimit: e.target.value === '' ? null : (Number(e.target.value) || null) }; setGtShopItems(next); }} /></td>
                  <td><input type="checkbox" checked={it.enabled !== false} onChange={(e) => { const next = [...gtShopItems]; next[idx] = { ...it, enabled: e.target.checked }; setGtShopItems(next); }} /></td>
                  <td>
                    <button className="danger-button" type="button" onClick={() => setGtShopItems(gtShopItems.filter((_, i) => i !== idx))}>删除</button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="admin-toolbar">
          <button className="secondary-button" type="button" onClick={() => {
            setGtShopItems([
              ...gtShopItems,
              {
                id: `gt-shop-${Date.now().toString(36)}`,
                name: '新兑换物品',
                description: '',
                enabled: true,
                costPoints: 50,
                rewardType: 'item',
                rewardId: 'furnace_carbon',
                quantity: 10,
                dailyLimit: null,
                totalLimit: null,
                sortOrder: (gtShopItems.length + 1) * 10,
              },
            ]);
          }}>+ 新增兑换项</button>
          <button className="primary-button" type="button" onClick={async () => {
            await apiPut('/api/admin/events/golden-tide/shop', {
              rankPoints: gtRankPts,
              items: gtShopItems.map((it, idx) => ({ ...it, sortOrder: (idx + 1) * 10 })),
            });
            toast('千金引潮积分与商店配置已保存');
            loadBuffs();
          }}>保存积分与商店配置</button>
        </div>
      </section>

      <section className="admin-panel">
        <h3>活动红包掉落 · 配置</h3>
        <p className="admin-muted" style={{ marginBottom: 8 }}>
          开启后，真实玩家每次抛竿均有概率钓得「活动红包」（可在道具市场交易；开启后随机获得金币、遗物、奥秘碎片、任意鱼类或稀有道具，越稀有概率越低，开出的鱼不计入图鉴钓获）。
          当前状态：<b>{redPacketStatus?.active ? '活动生效中' : '未生效'}</b>
        </p>
        <div className="admin-toolbar" style={{ marginBottom: 8 }}>
          <label>开关
            <select value={rpEnabled ? 'true' : 'false'} onChange={(e) => setRpEnabled(e.target.value === 'true')}>
              <option value="true">已开启</option>
              <option value="false">已关闭</option>
            </select>
          </label>
          <label>单杆掉落率（%）
            <input type="number" step="0.1" min="0" max="100" style={{ width: 84 }} value={rpRatePct} onChange={(e) => setRpRatePct(e.target.value)} />
          </label>
          <label>开始时间（可选，留空立即生效）
            <input type="datetime-local" value={rpStartsAt} onChange={(e) => setRpStartsAt(e.target.value)} />
          </label>
          <label>结束时间（可选，留空长期有效）
            <input type="datetime-local" value={rpEndsAt} onChange={(e) => setRpEndsAt(e.target.value)} />
          </label>
          <button className="primary-button" type="button" onClick={async () => {
            const pct = Number(rpRatePct);
            const dropRatePerCast = Number.isFinite(pct) ? Math.max(0, Math.min(1, pct / 100)) : 0.01;
            const startsAt = rpStartsAt ? new Date(rpStartsAt).toISOString() : null;
            const endsAt = rpEndsAt ? new Date(rpEndsAt).toISOString() : null;
            await apiPut('/api/admin/events/red-packet/config', {
              enabled: rpEnabled,
              dropRatePerCast,
              startsAt,
              endsAt,
            });
            toast('活动红包配置已保存');
            loadBuffs();
          }}>保存红包配置</button>
        </div>
      </section>

      <section className="admin-panel">
        <h3>天气覆盖</h3>
        <div className="admin-toolbar">
          <label>天气
            <select value={weatherId} onChange={(e) => setWeatherId(e.target.value)}>
              {Object.entries(WEATHER_LABELS).map(([k, label]) => (
                <option key={k} value={k}>{label}</option>
              ))}
            </select>
          </label>
          <button className="primary-button" type="button" onClick={async () => {
            await apiPost('/api/admin/weather/override', { weatherId });
            toast(`已覆盖全服天气为 ${WEATHER_LABELS[weatherId] ?? weatherId}（24 小时）`);
          }}>覆盖全服</button>
          <button className="secondary-button" type="button" onClick={async () => {
            await apiPost('/api/admin/weather/clear-override', {});
            toast('已清除天气覆盖');
          }}>清除覆盖</button>
        </div>
      </section>

      <section className="admin-panel">
        <h3>全服增益（当前生效 {activeBuffs.length} 条）</h3>
        <div className="admin-toolbar">
          <label>类型
            <select value={buffType} onChange={(e) => setBuffType(e.target.value)}>
              {Object.entries(BUFF_LABELS).map(([k, label]) => <option key={k} value={k}>{label}</option>)}
            </select>
          </label>
          <label>幅度（%）<input type="number" step="0.1" value={buffPercent} onChange={(e) => setBuffPercent(e.target.value)} /></label>
          <label>时长（小时）<input value={buffHours} onChange={(e) => setBuffHours(e.target.value)} /></label>
          <button className="primary-button" type="button" onClick={async () => {
            await apiPost('/api/admin/global-buff', { buffType, bonusBasisPoints: Math.round(Number(buffPercent) * 100), durationHours: Number(buffHours) });
            toast('已开启全服增益'); loadBuffs();
          }}>开启</button>
        </div>
        {activeBuffs.length > 0 && (
          <div className="admin-table-wrap" style={{ marginTop: 10 }}>
            <table className="admin-table">
              <thead><tr><th>类型</th><th>幅度</th><th>截止时间</th><th>操作</th></tr></thead>
              <tbody>
                {activeBuffs.map((b) => (
                  <tr key={b.id}>
                    <td>{BUFF_LABELS[b.buffType] ?? b.buffType}</td>
                    <td className="mono">+{Number((b.bonusBasisPoints / 100).toFixed(2))}%</td>
                    <td className="mono">{b.endsAt?.slice(0, 19).replace('T', ' ')}</td>
                    <td><button className="danger-button" type="button" onClick={async () => {
                      await api(`/api/admin/global-buffs/${b.id}`, { method: 'DELETE' });
                      toast('已撤销该全服增益'); loadBuffs();
                    }}>撤销</button></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section className="admin-panel">
        <h3>灯塔照明控制</h3>
        <div className="admin-toolbar">
          <label>延长照明（分钟）<input value={lightMinutes} onChange={(e) => setLightMinutes(e.target.value)} /></label>
          <button className="primary-button" type="button" onClick={async () => {
            const r = await apiPost<any>('/api/admin/lighthouse/light', { minutes: Number(lightMinutes || 60) });
            toast(`已点亮灯塔至 ${r.litUntil?.slice(0, 19).replace('T', ' ')}`);
          }}>点亮灯塔</button>
        </div>
      </section>

      <section className="admin-panel">
        <h3>全服通知播报</h3>
        <div className="admin-toolbar">
          <input style={{ minWidth: 300 }} placeholder="输入全服播报内容…" value={broadcastMsg} onChange={(e) => setBroadcastMsg(e.target.value)} />
          <label>持续（分钟）<input style={{ width: 70 }} value={broadcastMin} onChange={(e) => setBroadcastMin(e.target.value)} /></label>
          <button className="primary-button" type="button" onClick={async () => {
            if (!broadcastMsg.trim()) return;
            await apiPost('/api/admin/broadcast', { message: broadcastMsg.trim(), minutes: Number(broadcastMin || 30) });
            setBroadcastMsg('');
            toast('已发送全服播报');
          }}>发送播报</button>
        </div>
      </section>

      <section className="admin-panel">
        <h3>排行榜</h3>
        <div className="admin-toolbar">
          <button className="primary-button" type="button" onClick={async () => {
            await apiPost('/api/admin/leaderboards/regenerate', {});
            toast('排行榜已重新生成'); onChanged();
          }}>重新生成今日排行榜</button>
        </div>
      </section>

      <AdminTrophyFishPanel toast={toast} />
    </div>
  );
}

function AdminTrophyFishPanel({ toast }: { toast: (s: string) => void }) {
  const [state, setState] = useState<any>(null);
  const [selectedFishId, setSelectedFishId] = useState('');
  const [applyMode, setApplyMode] = useState<'next' | 'current'>('next');
  const [busy, setBusy] = useState(false);

  const load = async () => {
    try {
      const res = await apiGet<any>('/api/admin/events/trophy-fish');
      setState(res);
      if (!selectedFishId && res?.fishOptions?.length) {
        setSelectedFishId(res.nextOverrideFishId || res.current?.fishId || res.fishOptions[0].id);
      }
    } catch (e: any) {
      toast(`读取巨物鱼王周赛失败：${e.message}`);
    }
  };

  useEffect(() => { void load(); }, []);

  return (
    <section className="admin-panel">
      <h3>巨物鱼王周赛管理</h3>
      {state?.current ? (
        <p className="muted" style={{ marginBottom: 10 }}>
          本周目标鱼（{state.current.weekKey}）：<strong>{state.current.fishName}</strong>（{state.current.biomeName} · {state.current.rarity}）
          {state.nextOverrideFishId ? ` ｜ 已预约下周目标鱼：${state.fishOptions?.find((f: any) => f.id === state.nextOverrideFishId)?.name || state.nextOverrideFishId}` : ''}
        </p>
      ) : (
        <p className="muted" style={{ marginBottom: 10 }}>正在加载本周巨物赛状态…</p>
      )}
      <div className="admin-toolbar">
        <select value={selectedFishId} onChange={(e) => setSelectedFishId(e.target.value)} disabled={busy}>
          {(state?.fishOptions ?? []).map((f: any) => (
            <option key={f.id} value={f.id}>{f.biomeName} · {f.name} ({f.rarity})</option>
          ))}
        </select>
        <select value={applyMode} onChange={(e) => setApplyMode(e.target.value as 'next' | 'current')} disabled={busy}>
          <option value="next">下周生效（推荐）</option>
          <option value="current">立即切换本周目标鱼（清空本周参赛榜）</option>
        </select>
        <button className="primary-button" type="button" disabled={busy || !selectedFishId} onClick={async () => {
          if (applyMode === 'current' && !window.confirm('立即切换本周目标鱼将清空本周已记录的参赛重量，确认继续？')) return;
          setBusy(true);
          try {
            const res = await apiPut<any>('/api/admin/events/trophy-fish/weekly-fish', { fishId: selectedFishId, applyMode });
            setState(res);
            toast(applyMode === 'current' ? '已立即切换本周巨物赛目标鱼' : '已预约下周巨物赛目标鱼');
          } catch (e: any) {
            toast(`设置失败：${e.message}`);
          } finally { setBusy(false); }
        }}>保存目标鱼</button>
        <button className="secondary-button" type="button" disabled={busy} onClick={async () => {
          if (!window.confirm('确认提前结算本周巨物鱼王赛并发放全部排名奖励，然后开启新一轮？')) return;
          setBusy(true);
          try {
            const res = await apiPost<any>('/api/admin/events/trophy-fish/settle', {});
            setState(res.state);
            toast('本周巨物赛已结算并发放奖励');
          } catch (e: any) {
            toast(`结算失败：${e.message}`);
          } finally { setBusy(false); }
        }}>立即结算发奖</button>
      </div>
    </section>
  );
}

const RARITY_LABELS: [string, string][] = [
  ['common', '普通'], ['uncommon', '罕见'], ['fine', '精良'], ['rare', '稀有'],
  ['epic', '史诗'], ['legendary', '传说'], ['mythic', '神话'], ['exotic', '奇异'], ['arcane', '奥秘'],
];

function AdminProbabilityTab({ toast }: { toast: (s: string) => void }) {
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<any[]>([]);
  const [selected, setSelected] = useState<any>(null);
  const [rarityValues, setRarityValues] = useState<Record<string, string>>({});
  const [relicValue, setRelicValue] = useState('1');
  const [gearValue, setGearValue] = useState('1');
  const [chestValue, setChestValue] = useState('1');
  const [updatedAt, setUpdatedAt] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const search = async () => {
    try {
      const r = await apiGet<any>(`/api/admin/players?q=${encodeURIComponent(query)}`);
      setResults(r.players ?? []);
    } catch (e: any) { toast(`搜索玩家失败：${e.message}`); }
  };

  const load = async (player: any) => {
    try {
      const r = await apiGet<any>(`/api/admin/players/${player.id}/probability`);
      setSelected({ ...player, nickname: r.nickname });
      const next: Record<string, string> = {};
      for (const [rarity] of RARITY_LABELS) next[rarity] = String(r.rarityMultipliers?.[rarity] ?? 1);
      setRarityValues(next);
      setRelicValue(String(r.categoryMultipliers?.relic ?? 1));
      setGearValue(String(r.categoryMultipliers?.gear ?? 1));
      setChestValue(String(r.categoryMultipliers?.chest ?? 1));
      setUpdatedAt(r.updatedAt ?? null);
    } catch (e: any) { toast(`读取爆率配置失败：${e.message}`); }
  };

  const save = async () => {
    if (!selected) return;
    const rarityMultipliers: Record<string, number> = {};
    for (const [rarity] of RARITY_LABELS) rarityMultipliers[rarity] = Math.max(0, Number(rarityValues[rarity] || 1));
    const categoryMultipliers = {
      relic: Math.max(0, Number(relicValue || 1)),
      gear: Math.max(0, Number(gearValue || 1)),
      chest: Math.max(0, Number(chestValue || 1)),
    };
    if (!confirm(`确认保存 ${selected.nickname} 的个人爆率？保存后即时生效，只影响该玩家自己的抛竿。`)) return;
    setSaving(true);
    try {
      await apiPut(`/api/admin/players/${selected.id}/probability`, { rarityMultipliers, categoryMultipliers });
      toast(`已保存 ${selected.nickname} 的个人爆率`);
      await load(selected);
    } catch (e: any) { toast(`保存失败：${e.message}`); }
    setSaving(false);
  };

  return (
    <div className="admin-panels">
      <section className="admin-panel">
        <h3>选择玩家</h3>
        <p className="muted" style={{ margin: '0 0 10px' }}>个人爆率只影响被调整玩家自己的抛竿，不影响全服其他玩家。</p>
        <div className="admin-toolbar">
          <input
            placeholder="搜索玩家昵称 / ID / QQ邮箱"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => { if (e.key === 'Enter') search(); }}
          />
          <button className="secondary-button" type="button" onClick={search}>搜索</button>
        </div>
        {results.length > 0 && (
          <div className="admin-table-wrap" style={{ marginTop: 10 }}>
            <table className="admin-table">
              <thead><tr><th>ID</th><th>昵称 / 邮箱</th><th>等级</th><th>操作</th></tr></thead>
              <tbody>
                {results.map((p: any) => (
                  <tr key={p.id}>
                    <td className="mono">{p.publicId}</td>
                    <td><b>{p.nickname}</b> <span className="muted mono" style={{ fontSize: 12 }}>{p.email || '—'}</span></td>
                    <td className="mono">Lv.{p.level}{p.reincarnationRound > 0 ? ` (${p.reincarnationRound}转)` : ''}</td>
                    <td>
                      <button className="primary-button" type="button" onClick={() => load(p)}>
                        {selected?.id === p.id ? '重新载入' : '调整爆率'}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {selected && (
        <>
          <section className="admin-panel">
            <h3>{selected.nickname} 的稀有度爆率倍率</h3>
            <p className="muted" style={{ margin: '0 0 10px' }}>倍率 1 为默认爆率；数值越大该稀有度越容易钓到，0 为绝迹。与鱼饵、天气倍率叠加生效。</p>
            <div className="admin-form-card" style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(150px, 1fr))', gap: 10 }}>
              {RARITY_LABELS.map(([rarity, label]) => (
                <label key={rarity}>{label}
                  <input
                    inputMode="decimal"
                    value={rarityValues[rarity] ?? '1'}
                    onChange={(e) => setRarityValues((prev) => ({ ...prev, [rarity]: e.target.value }))}
                  />
                </label>
              ))}
            </div>
          </section>

          <section className="admin-panel">
            <h3>渔获品类倍率</h3>
            <p className="muted" style={{ margin: '0 0 10px' }}>控制遗物 / 装备 / 金币宝箱在单杆结果中的出现权重，1 为默认。</p>
            <div className="admin-form-card" style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(150px, 1fr))', gap: 10 }}>
              <label>遗物<input inputMode="decimal" value={relicValue} onChange={(e) => setRelicValue(e.target.value)} /></label>
              <label>装备<input inputMode="decimal" value={gearValue} onChange={(e) => setGearValue(e.target.value)} /></label>
              <label>金币宝箱<input inputMode="decimal" value={chestValue} onChange={(e) => setChestValue(e.target.value)} /></label>
            </div>
            <div className="admin-toolbar" style={{ marginTop: 12 }}>
              <button className="primary-button" type="button" disabled={saving} onClick={save}>
                {saving ? '保存中…' : `保存 ${selected.nickname} 的爆率`}
              </button>
              <button className="secondary-button" type="button" onClick={() => {
                const next: Record<string, string> = {};
                for (const [rarity] of RARITY_LABELS) next[rarity] = '1';
                setRarityValues(next); setRelicValue('1'); setGearValue('1'); setChestValue('1');
              }}>全部重置为 1</button>
              {updatedAt ? <span className="muted">上次修改：{String(updatedAt).slice(0, 19).replace('T', ' ')}</span> : <span className="muted">尚未设置个人爆率</span>}
            </div>
          </section>
        </>
      )}
    </div>
  );
}
