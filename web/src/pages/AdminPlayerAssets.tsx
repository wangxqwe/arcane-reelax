import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Package } from 'lucide-react';
import { apiGet, apiPost, ApiError } from '../lib/api';

type Item = { id: string; name: string; category: string; imagePath?: string; quantity: number; level?: number };
type Backpack = { items: Item[]; charges: number };
type Title = { id: string; name: string; description: string; imagePath: string; isUnlocked: boolean; isEquipped: boolean };
type Props = {
  player: { id: string; nickname: string; publicId: number };
  tab: 'backpack' | 'titles';
  saving: boolean;
  setSaving: (value: boolean) => void;
  notify: (text: string, kind: 'success' | 'error') => void;
};

export default function AdminPlayerAssets({ player, tab, saving, setSaving, notify }: Props) {
  const url = `/api/admin/players/${player.id}/${tab}`;
  const { data, isFetching, isError, refetch } = useQuery({
    queryKey: [url], queryFn: () => apiGet<Backpack | { titles: Title[] }>(url), gcTime: 0,
  });
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState('');
  const [choice, setChoice] = useState('');
  const [reason, setReason] = useState('');
  const bag = data && 'items' in data ? data : null;
  const titles = data && 'titles' in data ? data.titles : [];
  const categories = bag ? [...new Set(bag.items.map(item => item.category))] : ['可发放', '已拥有'];
  const matches = (item: Item | Title) => `${item.name} ${item.id}`.toLowerCase().includes(search.trim().toLowerCase());
  const items = bag?.items.filter(item => matches(item) && (!filter || item.category === filter)) ?? [];
  const options = titles.filter(t => matches(t) && (!filter || t.isUnlocked === (filter === '已拥有')));
  const selected = options.find(t => t.id === choice && !t.isUnlocked);
  const reload = () => { setChoice(''); void refetch(); };
  const grant = async () => {
    if (!selected || !reason.trim() || saving || isFetching) return;
    if (!confirm(`确认向 ${player.nickname}（#${player.publicId}）发放「${selected.name}」？\n原因：${reason.trim()}\n发放后由玩家自行佩戴。`)) return;
    setSaving(true);
    try {
      await apiPost(url, { titleId: selected.id, reason: reason.trim() });
      notify(`已向 ${player.nickname} 发放「${selected.name}」`, 'success');
      setReason('');
      reload();
    } catch (err) {
      notify(err instanceof Error ? err.message : '发放失败，请重新读取', 'error');
      if (err instanceof ApiError && err.status === 409) reload();
    } finally { setSaving(false); }
  };
  return <div className="player-assets">
    <div className="admin-toolbar">
      <input type="search" aria-label="按名称或 ID 搜索" placeholder="搜索名称或 ID" value={search} disabled={saving}
        onChange={e => { setSearch(e.target.value); setChoice(''); }} />
      <select aria-label="筛选分类" value={filter} disabled={saving} onChange={e => { setFilter(e.target.value); setChoice(''); }}>
        <option value="">{tab === 'backpack' ? '全部分类' : '全部称号'}</option>
        {categories.map(c => <option key={c}>{c}</option>)}
      </select>
      <button className="secondary-button" disabled={isFetching || saving} onClick={reload}>重新读取</button>
    </div>
    {isFetching ? <p role="status">正在读取…</p> : isError ? <p role="alert">读取失败，请重新读取。</p> : bag ? <>
      <p className="muted">共 {items.length} 种 · 奥秘指引已激活 {bag.charges} 层 · 装备请在「装备」中查看</p>
      <div className="bag-list">{items.map(item => <div key={item.category + item.id}>
        {item.imagePath?.startsWith('/') ? <img src={item.imagePath} alt="" loading="lazy" /> : <Package size={22} />}
        <div><b>{item.name}</b>{item.level != null && <small> Lv.{item.level}</small>}<small>{item.category} · {item.id}</small></div>
        <strong>× {item.quantity.toLocaleString('zh-CN')}</strong>
      </div>)}</div>
      {!items.length && <p className="inspector-empty">{bag.items.length ? '没有符合条件的道具' : '背包为空'}</p>}
    </> : <>
      <p className="muted">已拥有 {titles.filter(t => t.isUnlocked).length} / {titles.length} · 发放后由玩家自行佩戴</p>
      <div className="title-list">{options.map(t => <button type="button" key={t.id} disabled={saving || t.isUnlocked}
        aria-pressed={choice === t.id} onClick={() => setChoice(t.id)} title={t.description}>
        {t.imagePath.startsWith('/') && <img alt="" src={t.imagePath} loading="lazy" />}
        <span>{t.name}</span><small>{t.isEquipped ? '佩戴中' : t.isUnlocked ? '已拥有' : choice === t.id ? '已选择' : '可发放'}</small>
      </button>)}</div>
      {!options.length && <p className="inspector-empty">没有符合条件的称号</p>}
      <div className="title-grant">
        <label className="inspector-field"><span>{selected ? `即将发放「${selected.name}」` : '请选择可发放的称号'}</span>
          <input placeholder="发放原因（必填，记入审计）" maxLength={120} value={reason} disabled={saving} onChange={e => setReason(e.target.value)} />
        </label>
        <button className="primary-button" type="button" disabled={!selected || !reason.trim() || saving} onClick={grant}>{saving ? '发放中…' : '发放称号'}</button>
      </div>
    </>}
  </div>;
}
