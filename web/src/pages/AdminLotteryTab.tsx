import { useEffect, useState } from 'react';
import { api, apiGet, apiPost } from '../lib/api';

const CHEST_OPTIONS = [
  { id: '', label: '不发放宝箱' },
  { id: 'rusted_gear_chest', label: '锈蚀宝箱' },
  { id: 'mysterious_gear_chest', label: '神话宝箱' },
  { id: 'arcane_gear_chest', label: '奥术宝箱' },
];

const ITEM_OPTIONS = [
  { id: '', label: '不发放道具' },
  { id: 'furnace_carbon', label: '炉岩碳' },
  { id: 'legendary_gear_crystal', label: '传说结晶' },
  { id: 'mythic_gear_crystal', label: '神话结晶' },
  { id: 'exotic_gear_crystal', label: '奇异结晶' },
  { id: 'relic_fragment_gift_box', label: '遗物碎片礼盒' },
  { id: 'arcane_guidance', label: '奥秘指引' },
  { id: 'event_red_packet', label: '活动红包' },
];

const BADGE_COLORS = [
  { id: 'gold', label: '尊贵金' },
  { id: 'violet', label: '幻彩紫' },
  { id: 'cyan', label: '星海青' },
  { id: 'emerald', label: '翡翠绿' },
  { id: 'rose', label: '绯红玫' },
] as const;

type BadgeColor = (typeof BADGE_COLORS)[number]['id'];

interface TierDraft {
  uid: string;
  name: string;
  winnerCount: string;
  badgeColor: BadgeColor;
  gold: string;
  relics: string;
  fragments: string;
  chestId: string;
  chestQuantity: string;
  itemId: string;
  itemQuantity: string;
  customText: string;
}

let draftSeq = 1;
function makeDefaultTiers(): TierDraft[] {
  return [
    {
      uid: `d_${draftSeq++}`,
      name: '一等奖',
      winnerCount: '1',
      badgeColor: 'gold',
      gold: '500000',
      relics: '2000',
      fragments: '100',
      chestId: 'arcane_gear_chest',
      chestQuantity: '1',
      itemId: '',
      itemQuantity: '0',
      customText: '',
    },
    {
      uid: `d_${draftSeq++}`,
      name: '二等奖',
      winnerCount: '3',
      badgeColor: 'violet',
      gold: '200000',
      relics: '800',
      fragments: '40',
      chestId: 'mysterious_gear_chest',
      chestQuantity: '1',
      itemId: '',
      itemQuantity: '0',
      customText: '',
    },
    {
      uid: `d_${draftSeq++}`,
      name: '三等奖',
      winnerCount: '5',
      badgeColor: 'cyan',
      gold: '100000',
      relics: '300',
      fragments: '15',
      chestId: '',
      chestQuantity: '0',
      itemId: 'event_red_packet',
      itemQuantity: '2',
      customText: '',
    },
  ];
}

function fmtCnTime(iso?: string | null): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return String(iso);
  const parts = new Intl.DateTimeFormat('zh-CN', {
    timeZone: 'Asia/Shanghai',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  }).formatToParts(d);
  const get = (t: string) => parts.find((x) => x.type === t)?.value ?? '';
  return `${get('year')}-${get('month')}-${get('day')} ${get('hour')}:${get('minute')}:${get('second')}`;
}

function fmtRemaining(iso?: string | null, nowMs = Date.now()): string {
  if (!iso) return '—';
  const diff = Math.max(0, Date.parse(iso) - nowMs);
  if (diff <= 0) return '即将开奖…';
  const sec = Math.floor(diff / 1000);
  const d = Math.floor(sec / 86400);
  const h = Math.floor((sec % 86400) / 3600);
  const m = Math.floor((sec % 3600) / 60);
  const s = sec % 60;
  const pad = (n: number) => String(n).padStart(2, '0');
  if (d > 0) return `${d}天 ${pad(h)}:${pad(m)}:${pad(s)}`;
  return `${pad(h)}:${pad(m)}:${pad(s)}`;
}

export function AdminLotteryTab({ toast }: { toast: (msg: string, kind?: 'success' | 'error') => void }) {
  const [items, setItems] = useState<any[]>([]);
  const [loading, setLoading] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [nowMs, setNowMs] = useState(() => Date.now());

  // Create form state
  const [title, setTitle] = useState('全服幸运大抽奖');
  const [description, setDescription] = useState('倒计时结束后自动随机抽取幸运渔夫，奖品直接发放至中奖者账户！');
  const [entryMode, setEntryMode] = useState<'enroll' | 'auto_active'>('enroll');
  const [timeMode, setTimeMode] = useState<'duration' | 'datetime'>('duration');
  const [durationMinutes, setDurationMinutes] = useState('10');
  const [drawAtLocal, setDrawAtLocal] = useState('');
  const [minReincarnation, setMinReincarnation] = useState('0');
  const [minLevel, setMinLevel] = useState('1');
  const [autoPopup, setAutoPopup] = useState(true);
  const [tiers, setTiers] = useState<TierDraft[]>(() => makeDefaultTiers());

  const load = async (silent = false) => {
    if (!silent) setLoading(true);
    try {
      const res = await apiGet<any>('/api/admin/lotteries?limit=50');
      setItems(Array.isArray(res?.items) ? res.items : []);
    } catch (e: any) {
      if (!silent) toast(`加载抽奖列表失败：${e.message}`, 'error');
    } finally {
      if (!silent) setLoading(false);
    }
  };

  useEffect(() => {
    void load();
    const tick = window.setInterval(() => setNowMs(Date.now()), 1000);
    const poll = window.setInterval(() => void load(true), 10000);
    return () => {
      window.clearInterval(tick);
      window.clearInterval(poll);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const totalPrizeSlots = tiers.reduce((sum, t) => sum + Math.max(0, Math.floor(Number(t.winnerCount) || 0)), 0);

  const updateTier = (uid: string, patch: Partial<TierDraft>) => {
    setTiers((prev) => prev.map((t) => (t.uid === uid ? { ...t, ...patch } : t)));
  };

  const addTier = () => {
    if (tiers.length >= 8) {
      toast('最多添加 8 个奖项档次', 'error');
      return;
    }
    const colors: BadgeColor[] = ['gold', 'violet', 'cyan', 'emerald', 'rose'];
    const nextIdx = tiers.length + 1;
    setTiers((prev) => [
      ...prev,
      {
        uid: `d_${draftSeq++}`,
        name: `${nextIdx}等奖`,
        winnerCount: '5',
        badgeColor: colors[(nextIdx - 1) % colors.length]!,
        gold: '50000',
        relics: '100',
        fragments: '0',
        chestId: '',
        chestQuantity: '0',
        itemId: '',
        itemQuantity: '0',
        customText: '',
      },
    ]);
  };

  const removeTier = (uid: string) => {
    if (tiers.length <= 1) {
      toast('至少保留 1 个奖项档次', 'error');
      return;
    }
    setTiers((prev) => prev.filter((t) => t.uid !== uid));
  };

  const moveTier = (idx: number, dir: -1 | 1) => {
    const target = idx + dir;
    if (target < 0 || target >= tiers.length) return;
    setTiers((prev) => {
      const next = [...prev];
      const tmp = next[idx]!;
      next[idx] = next[target]!;
      next[target] = tmp;
      return next;
    });
  };

  const copyFromLottery = (lot: any) => {
    setTitle(lot.title || '全服幸运大抽奖');
    setDescription(lot.description || '');
    setEntryMode(lot.entryMode === 'auto_active' ? 'auto_active' : 'enroll');
    setMinReincarnation(String(lot.minReincarnation ?? 0));
    setMinLevel(String(lot.minLevel ?? 1));
    setAutoPopup(lot.autoPopup !== false);
    if (Array.isArray(lot.tiers) && lot.tiers.length > 0) {
      setTiers(lot.tiers.map((t: any) => ({
        uid: `d_${draftSeq++}`,
        name: String(t.name ?? '幸运奖'),
        winnerCount: String(t.winnerCount ?? 1),
        badgeColor: (t.badgeColor || 'gold') as BadgeColor,
        gold: String(t.rewards?.gold ?? 0),
        relics: String(t.rewards?.relics ?? 0),
        fragments: String(t.rewards?.fragments ?? 0),
        chestId: String(t.rewards?.chestId ?? ''),
        chestQuantity: String(t.rewards?.chestQuantity ?? 0),
        itemId: String(t.rewards?.itemId ?? ''),
        itemQuantity: String(t.rewards?.itemQuantity ?? 0),
        customText: String(t.rewards?.customText ?? ''),
      })));
    }
    window.scrollTo({ top: 0, behavior: 'smooth' });
    toast('已复用该期抽奖配置，请确认倒计时后发起');
  };

  const createLottery = async () => {
    if (!title.trim()) {
      toast('请填写抽奖标题', 'error');
      return;
    }
    const payloadTiers = tiers.map((t, idx) => ({
      id: `tier_${idx + 1}`,
      name: t.name.trim(),
      winnerCount: Math.max(0, Math.floor(Number(t.winnerCount) || 0)),
      badgeColor: t.badgeColor,
      rewards: {
        gold: Math.max(0, Math.floor(Number(t.gold) || 0)),
        relics: Math.max(0, Math.floor(Number(t.relics) || 0)),
        fragments: Math.max(0, Math.floor(Number(t.fragments) || 0)),
        chestId: t.chestId || null,
        chestQuantity: t.chestId ? Math.max(0, Math.floor(Number(t.chestQuantity) || 0)) : 0,
        itemId: t.itemId || null,
        itemQuantity: t.itemId ? Math.max(0, Math.floor(Number(t.itemQuantity) || 0)) : 0,
        customText: t.customText.trim(),
      },
    }));

    const body: any = {
      title: title.trim(),
      description: description.trim(),
      entryMode,
      minReincarnation: Math.max(0, Math.floor(Number(minReincarnation) || 0)),
      minLevel: Math.max(1, Math.floor(Number(minLevel) || 1)),
      autoPopup,
      tiers: payloadTiers,
    };

    if (timeMode === 'datetime') {
      if (!drawAtLocal) {
        toast('请选择具体的开奖日期与时间', 'error');
        return;
      }
      const parsed = new Date(drawAtLocal);
      if (Number.isNaN(parsed.getTime())) {
        toast('开奖时间格式无效', 'error');
        return;
      }
      body.drawAt = parsed.toISOString();
    } else {
      const mins = Math.floor(Number(durationMinutes) || 0);
      if (mins < 1 || mins > 10080) {
        toast('倒计时分钟数需在 1 ~ 10080 之间', 'error');
        return;
      }
      body.durationMinutes = mins;
    }

    setSubmitting(true);
    try {
      await apiPost('/api/admin/lotteries', body);
      try { localStorage.setItem('reelax_lottery_ping', String(Date.now())); } catch {}
      toast('幸运抽奖已发起！游戏内玩家将收到弹窗提示');
      await load();
    } catch (e: any) {
      toast(`发起失败：${e.message}`, 'error');
    } finally {
      setSubmitting(false);
    }
  };

  const drawNow = async (lot: any) => {
    if (!window.confirm(`确认立即对「${lot.title}」执行开奖？当前参与人数：${lot.participantCount} 人。`)) return;
    setBusyId(lot.id);
    try {
      const res = await apiPost<any>(`/api/admin/lotteries/${lot.id}/draw-now`, {});
      try { localStorage.setItem('reelax_lottery_ping', String(Date.now())); } catch {}
      toast(`开奖完成！共抽出 ${res?.winnerCount ?? 0} 位中奖玩家并已发放奖励`);
      setExpandedId(lot.id);
      await load();
    } catch (e: any) {
      toast(`开奖失败：${e.message}`, 'error');
    } finally {
      setBusyId(null);
    }
  };

  const cancelLottery = async (lot: any) => {
    if (!window.confirm(`确认取消抽奖「${lot.title}」？取消后将不会开奖。`)) return;
    setBusyId(lot.id);
    try {
      await apiPost(`/api/admin/lotteries/${lot.id}/cancel`, {});
      toast('已取消该抽奖活动');
      await load();
    } catch (e: any) {
      toast(`取消失败：${e.message}`, 'error');
    } finally {
      setBusyId(null);
    }
  };

  const deleteLottery = async (lot: any) => {
    if (!window.confirm(`确认删除历史记录「${lot.title}」？`)) return;
    setBusyId(lot.id);
    try {
      await api(`/api/admin/lotteries/${lot.id}`, { method: 'DELETE' });
      toast('已删除抽奖记录');
      if (expandedId === lot.id) setExpandedId(null);
      await load();
    } catch (e: any) {
      toast(`删除失败：${e.message}`, 'error');
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="admin-panels">
      <section className="admin-panel">
        <h3>
          <span>发起游戏内倒计时抽奖</span>
          <span className="muted" style={{ fontSize: 12, fontWeight: 500 }}>
            共 {tiers.length} 个档次 · 总中奖名额 {totalPrizeSlots} 人
          </span>
        </h3>
        <p className="muted">
          发起后游戏内将自动弹出抽奖窗口（也可从左侧栏「幸运抽奖」重新打开）。倒计时归零后后台自动从参与真人玩家中无放回抽取，从最高档次依次分配并自动发放奖励。
        </p>

        <div className="admin-form-card" style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 12 }}>
          <label style={{ gridColumn: '1 / -1' }}>
            活动标题
            <input value={title} maxLength={100} onChange={(e) => setTitle(e.target.value)} placeholder="例如：周末全服幸运大抽奖" />
          </label>
          <label style={{ gridColumn: '1 / -1' }}>
            活动说明（弹窗内展示，选填）
            <textarea rows={2} value={description} maxLength={600} onChange={(e) => setDescription(e.target.value)} placeholder="说明开奖规则或特别奖品备注" />
          </label>
          <label>
            参与方式
            <select value={entryMode} onChange={(e) => setEntryMode(e.target.value as 'enroll' | 'auto_active')}>
              <option value="enroll">玩家弹窗点击报名参与（推荐）</option>
              <option value="auto_active">近24小时活跃真人玩家自动参与</option>
            </select>
          </label>
          <label>
            开奖时间设置
            <select value={timeMode} onChange={(e) => setTimeMode(e.target.value as 'duration' | 'datetime')}>
              <option value="duration">按倒计时分钟数</option>
              <option value="datetime">指定开奖日期时间</option>
            </select>
          </label>
          {timeMode === 'duration' ? (
            <label>
              倒计时（分钟）
              <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
                <input
                  type="number"
                  min={1}
                  max={10080}
                  value={durationMinutes}
                  onChange={(e) => setDurationMinutes(e.target.value)}
                  style={{ width: 96 }}
                />
                {[3, 5, 10, 30, 60, 120].map((m) => (
                  <button
                    key={m}
                    type="button"
                    className={durationMinutes === String(m) ? 'primary-button' : 'secondary-button'}
                    style={{ padding: '4px 8px', fontSize: 12, minHeight: 28 }}
                    onClick={() => setDurationMinutes(String(m))}
                  >
                    {m >= 60 ? `${m / 60}小时` : `${m}分`}
                  </button>
                ))}
              </div>
            </label>
          ) : (
            <label>
              开奖时间（本机时区）
              <input type="datetime-local" value={drawAtLocal} onChange={(e) => setDrawAtLocal(e.target.value)} />
            </label>
          )}
          <label>
            最低转生门槛（0 不限）
            <input type="number" min={0} max={1000} value={minReincarnation} onChange={(e) => setMinReincarnation(e.target.value)} />
          </label>
          <label>
            最低等级门槛（1 不限）
            <input type="number" min={1} max={100000} value={minLevel} onChange={(e) => setMinLevel(e.target.value)} />
          </label>
          <label style={{ display: 'flex', flexDirection: 'row', alignItems: 'center', gap: 8, paddingTop: 22 }}>
            <input type="checkbox" checked={autoPopup} onChange={(e) => setAutoPopup(e.target.checked)} />
            <span>发起后自动向在线/登录玩家弹出一次抽奖弹窗</span>
          </label>
        </div>

        <div style={{ marginTop: 16 }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 10 }}>
            <strong style={{ fontSize: 14 }}>奖项档次配置（从上至下依次抽取，每人同场最多中 1 项）</strong>
            <button type="button" className="secondary-button" onClick={addTier} disabled={tiers.length >= 8}>
              + 添加档次（{tiers.length}/8）
            </button>
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            {tiers.map((t, idx) => (
              <div
                key={t.uid}
                style={{
                  border: '1px solid var(--border)',
                  borderRadius: 8,
                  padding: 12,
                  background: 'var(--bg-soft, #f8fbfd)',
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, marginBottom: 10, flexWrap: 'wrap' }}>
                  <strong style={{ fontSize: 13 }}>第 {idx + 1} 档</strong>
                  <div style={{ display: 'flex', gap: 6 }}>
                    <button type="button" className="secondary-button" style={{ padding: '2px 8px', fontSize: 12 }} disabled={idx === 0} onClick={() => moveTier(idx, -1)}>上移</button>
                    <button type="button" className="secondary-button" style={{ padding: '2px 8px', fontSize: 12 }} disabled={idx === tiers.length - 1} onClick={() => moveTier(idx, 1)}>下移</button>
                    <button type="button" className="secondary-button" style={{ padding: '2px 8px', fontSize: 12, color: '#b42318' }} disabled={tiers.length <= 1} onClick={() => removeTier(t.uid)}>删除</button>
                  </div>
                </div>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))', gap: 10 }}>
                  <label>
                    档次名称
                    <input value={t.name} maxLength={48} onChange={(e) => updateTier(t.uid, { name: e.target.value })} placeholder="如：特等奖 / 一等奖" />
                  </label>
                  <label>
                    中奖人数
                    <input type="number" min={1} max={500} value={t.winnerCount} onChange={(e) => updateTier(t.uid, { winnerCount: e.target.value })} />
                  </label>
                  <label>
                    档次配色
                    <select value={t.badgeColor} onChange={(e) => updateTier(t.uid, { badgeColor: e.target.value as BadgeColor })}>
                      {BADGE_COLORS.map((c) => <option key={c.id} value={c.id}>{c.label}</option>)}
                    </select>
                  </label>
                  <label>
                    金币
                    <input type="number" min={0} value={t.gold} onChange={(e) => updateTier(t.uid, { gold: e.target.value })} />
                  </label>
                  <label>
                    遗物
                    <input type="number" min={0} value={t.relics} onChange={(e) => updateTier(t.uid, { relics: e.target.value })} />
                  </label>
                  <label>
                    奥秘碎片
                    <input type="number" min={0} value={t.fragments} onChange={(e) => updateTier(t.uid, { fragments: e.target.value })} />
                  </label>
                  <label>
                    宝箱种类
                    <select value={t.chestId} onChange={(e) => updateTier(t.uid, { chestId: e.target.value, chestQuantity: e.target.value && Number(t.chestQuantity) <= 0 ? '1' : t.chestQuantity })}>
                      {CHEST_OPTIONS.map((c) => <option key={c.id} value={c.id}>{c.label}</option>)}
                    </select>
                  </label>
                  <label>
                    宝箱数量
                    <input type="number" min={0} max={10000} disabled={!t.chestId} value={t.chestQuantity} onChange={(e) => updateTier(t.uid, { chestQuantity: e.target.value })} />
                  </label>
                  <label>
                    道具种类
                    <select value={t.itemId} onChange={(e) => updateTier(t.uid, { itemId: e.target.value, itemQuantity: e.target.value && Number(t.itemQuantity) <= 0 ? '1' : t.itemQuantity })}>
                      {ITEM_OPTIONS.map((it) => <option key={it.id} value={it.id}>{it.label}</option>)}
                    </select>
                  </label>
                  <label>
                    道具数量
                    <input type="number" min={0} max={100000} disabled={!t.itemId} value={t.itemQuantity} onChange={(e) => updateTier(t.uid, { itemQuantity: e.target.value })} />
                  </label>
                  <label style={{ gridColumn: 'span 2' }}>
                    自定义附加奖品文案（选填，如实物/称号说明）
                    <input value={t.customText} maxLength={160} onChange={(e) => updateTier(t.uid, { customText: e.target.value })} placeholder="例如：限定纪念礼盒（联系管理员领取）" />
                  </label>
                </div>
              </div>
            ))}
          </div>
        </div>

        <div className="admin-toolbar" style={{ marginTop: 14 }}>
          <button type="button" className="primary-button" disabled={submitting} onClick={createLottery}>
            {submitting ? '正在发起…' : `发起抽奖（共抽 ${totalPrizeSlots} 人）`}
          </button>
          <button type="button" className="secondary-button" onClick={() => setTiers(makeDefaultTiers())}>
            重置默认 3 档模板
          </button>
        </div>
      </section>

      <section className="admin-panel">
        <h3>
          <span>抽奖活动列表（{items.length}）</span>
          <button type="button" className="secondary-button" disabled={loading} onClick={() => load()}>
            {loading ? '刷新中…' : '刷新列表'}
          </button>
        </h3>
        {items.length === 0 ? (
          <p className="muted">暂无抽奖记录，可在上方发起一场新的游戏内倒计时抽奖。</p>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            {items.map((lot) => {
              const isOpen = lot.status === 'open';
              const isDrawn = lot.status === 'drawn';
              const isExpanded = expandedId === lot.id;
              return (
                <div key={lot.id} style={{ border: '1px solid var(--border)', borderRadius: 9, padding: 14, background: '#fff' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 10, flexWrap: 'wrap' }}>
                    <div>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                        <strong style={{ fontSize: 15 }}>{lot.title}</strong>
                        <span
                          style={{
                            fontSize: 12,
                            fontWeight: 700,
                            padding: '2px 8px',
                            borderRadius: 999,
                            background: isOpen ? '#e6f7f6' : isDrawn ? '#eef2ff' : '#f3f4f6',
                            color: isOpen ? '#087477' : isDrawn ? '#4338ca' : '#6b7280',
                          }}
                        >
                          {isOpen ? `进行中 · 剩余 ${fmtRemaining(lot.drawAt, nowMs)}` : isDrawn ? '已开奖' : '已取消'}
                        </span>
                        <span className="muted" style={{ fontSize: 12 }}>
                          {lot.entryMode === 'auto_active' ? '近24h活跃自动参与' : '弹窗报名参与'}
                          {lot.minReincarnation > 0 || lot.minLevel > 1
                            ? ` · 门槛 ${lot.minReincarnation > 0 ? `${lot.minReincarnation}转 ` : ''}Lv.${lot.minLevel}`
                            : ' · 无门槛'}
                        </span>
                      </div>
                      {lot.description && <p className="muted" style={{ margin: '6px 0 0', fontSize: 12 }}>{lot.description}</p>}
                      <div className="muted" style={{ marginTop: 6, fontSize: 12, display: 'flex', gap: 14, flexWrap: 'wrap' }}>
                        <span>参与人数：<b>{lot.participantCount}</b></span>
                        <span>总中奖名额：<b>{lot.totalPrizeSlots}</b></span>
                        {isDrawn && <span>实际中奖：<b>{lot.winnerCount}</b> 人</span>}
                        <span>开奖时间：{fmtCnTime(lot.drawnAt || lot.drawAt)}</span>
                        <span>发起人：{lot.createdBy}</span>
                      </div>
                    </div>
                    <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                      {isOpen && (
                        <>
                          <button type="button" className="primary-button" disabled={busyId === lot.id} onClick={() => drawNow(lot)}>
                            立即开奖
                          </button>
                          <button type="button" className="secondary-button" disabled={busyId === lot.id} onClick={() => cancelLottery(lot)}>
                            取消
                          </button>
                        </>
                      )}
                      {isDrawn && (
                        <button type="button" className="secondary-button" onClick={() => setExpandedId(isExpanded ? null : lot.id)}>
                          {isExpanded ? '收起中奖名单' : `查看中奖名单（${lot.winnerCount}）`}
                        </button>
                      )}
                      <button type="button" className="secondary-button" onClick={() => copyFromLottery(lot)}>
                        复用配置
                      </button>
                      {!isOpen && (
                        <button type="button" className="secondary-button" style={{ color: '#b42318' }} disabled={busyId === lot.id} onClick={() => deleteLottery(lot)}>
                          删除
                        </button>
                      )}
                    </div>
                  </div>

                  <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 10 }}>
                    {(lot.tiers || []).map((t: any) => (
                      <div
                        key={t.id}
                        style={{
                          fontSize: 12,
                          padding: '5px 9px',
                          borderRadius: 6,
                          border: '1px solid var(--border)',
                          background: '#f8fbfd',
                        }}
                      >
                        <b>{t.name}</b>（{t.winnerCount}人）：{t.rewardText}
                      </div>
                    ))}
                  </div>

                  {isDrawn && isExpanded && (
                    <div className="admin-table-wrap" style={{ marginTop: 12 }}>
                      {(lot.winners || []).length === 0 ? (
                        <p className="muted">本期无符合条件的参与玩家，无人中奖。</p>
                      ) : (
                        <table className="admin-table">
                          <thead>
                            <tr>
                              <th>奖项</th>
                              <th>中奖玩家</th>
                              <th>ID</th>
                              <th>等级</th>
                              <th>抽奖码</th>
                              <th>奖励内容</th>
                              <th>发放状态</th>
                            </tr>
                          </thead>
                          <tbody>
                            {lot.winners.map((w: any) => (
                              <tr key={w.id}>
                                <td><b>{w.tierName}</b></td>
                                <td>{w.nickname}</td>
                                <td className="mono">{w.publicId}</td>
                                <td className="mono">{w.reincarnationRound > 0 ? `${w.reincarnationRound}转 ` : ''}Lv.{w.level}</td>
                                <td className="mono">{w.ticketNo != null ? `#${String(w.ticketNo).padStart(4, '0')}` : '自动'}</td>
                                <td>{w.rewardText}</td>
                                <td>{w.rewardGranted ? '已自动发放' : '待发放'}</td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
