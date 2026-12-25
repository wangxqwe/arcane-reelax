import { useRef, useState, type ReactNode } from 'react';
import {
  Activity, Anchor, ArrowRight, Bot, CalendarDays, ChartNoAxesColumn, CircleDollarSign,
  ClipboardList, Dices, Fish, Gem, Gift, LayoutDashboard, LogOut, Megaphone, Menu,
  RefreshCw, ScrollText, ShieldCheck, Ship, SlidersHorizontal, Store, Ticket, UserRound,
  Users, Waves, X, type LucideIcon,
} from 'lucide-react';
import { apiPost } from '../lib/api';
import { fmt } from '../lib/ui';

const groups = [
  ['概览', [['overview', '运营总览', LayoutDashboard]]],
  ['玩家与社区', [['players', '玩家管理', Users], ['bots', '人机管理', Bot], ['social', '公会与船队', Ship]]],
  ['活动运营', [['events', '活动与事件', CalendarDays], ['lottery', '幸运抽奖', Ticket], ['cdk', 'CDK 礼包码', Gift], ['announcements', '公告管理', Megaphone]]],
  ['交易与风控', [['market', '市场订单', Store], ['rmt', '倒金审查', ShieldCheck], ['logs', '兑换与成交记录', ScrollText]]],
  ['游戏配置', [['content', '鱼种与地图', Fish], ['probability', '玩家爆率', Dices], ['settings', '系统参数', SlidersHorizontal]]],
  ['权限与审计', [['ops', '运营人员', UserRound], ['audit', '操作审计', ClipboardList]]],
] as const;
export type AdminTab = typeof groups[number][1][number][0];
const opsTabs = new Set<AdminTab>(['overview', 'cdk', 'events', 'lottery', 'announcements', 'market', 'rmt', 'social']);

export function AdminLogin({ onLogin }: { onLogin: (role: 'super' | 'ops', name: string) => void }) {
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');
  const submitting = useRef(false);
  return <main className="console-login admin-page">
    <form aria-busy={pending} onSubmit={async e => {
      e.preventDefault();
      if (submitting.current) return;
      const data = new FormData(e.currentTarget);
      const username = String(data.get('username')).trim();
      if (!username) { setError('请输入账号'); return; }
      submitting.current = true;
      setPending(true);
      setError('');
      try {
        const result = await apiPost('/api/admin/login', { username, password: data.get('password') });
        onLogin(result.role === 'ops' ? 'ops' : 'super', result.username ?? username);
      } catch (err) {
        setError(err instanceof Error ? err.message : '登录失败，请重试');
      } finally {
        submitting.current = false;
        setPending(false);
      }
    }}>
      <div className="console-brand"><img src="/branding/arcane-reelax-favicon-64.png" alt="" />奥术摸鱼大师</div>
      <h1>登录管理后台</h1>
      <label>账号<input autoFocus required name="username" autoComplete="username" placeholder="管理员账号或运营玩家邮箱、昵称" maxLength={120} /></label>
      <label>密码<input required name="password" type="password" autoComplete="current-password" placeholder="请输入密码" maxLength={256} enterKeyHint="go" /></label>
      {error && <p className="operation-error" role="alert">{error}</p>}
      <button className="primary-button" type="submit" disabled={pending}>{pending ? '登录中…' : '登录管理后台'}<ArrowRight size={18} /></button>
    </form>
  </main>;
}

type ConsoleProps = {
  tab: AdminTab; change: (tab: AdminTab) => void; user: string; isSuper: boolean;
  refresh: () => void; logout: () => void; children: ReactNode;
};
export function AdminConsole({ tab, change, user, isSuper, refresh, logout, children }: ConsoleProps) {
  const drawer = useRef<HTMLDialogElement>(null);
  const sections = groups.map(([label, items]) => ({
    label, items: items.filter(([key]) => isSuper || opsTabs.has(key)),
  })).filter(group => group.items.length);
  const current = sections.flatMap(group => group.items).find(([key]) => key === tab);
  const nav = <nav aria-label="后台功能">
    <div className="console-brand"><img src="/branding/arcane-reelax-favicon-64.png" alt="" />奥术摸鱼大师</div>
    {sections.map(({ label, items }) => <section key={label} aria-label={label}>
      {label !== '概览' && <h2>{label}</h2>}
      {items.map(([key, name, Icon]) => <button key={key} type="button" aria-current={key === tab ? 'page' : undefined}
        onClick={() => { drawer.current?.close(); change(key); window.scrollTo(0, 0); }}>
        <Icon size={17} />{name}
      </button>)}
    </section>)}
  </nav>;
  return <div className="admin-page console-layout">
    <aside>{nav}</aside>
    <dialog className="console-drawer" ref={drawer} aria-label="功能菜单" onClick={e => { if (e.target === drawer.current) drawer.current.close(); }}>
      <button type="button" aria-label="关闭菜单" onClick={() => drawer.current?.close()}><X size={20} /></button>
      {nav}
    </dialog>
    <main>
      <header className="console-head">
        <button type="button" className="secondary-button console-menu" aria-label="打开菜单" onClick={() => drawer.current?.showModal()}><Menu size={19} /></button>
        <h1>{current?.[1]}</h1>
        <span className="console-user">{isSuper ? '超级管理员' : '运营管理员'} · {user.replace(/^ops:/, '')}</span>
        {['overview', 'cdk', 'logs'].includes(tab) && <button type="button" className="secondary-button" aria-label="刷新" onClick={refresh}><RefreshCw size={15} /><span>刷新</span></button>}
        <button type="button" className="secondary-button" aria-label="退出管理" onClick={logout}><LogOut size={15} /><span>退出</span></button>
      </header>
      {current && children}
    </main>
  </div>;
}

type Metric = [string, number, LucideIcon];
export function AdminOverview({ data }: { data: { counts: Record<string, number>; economy: Record<string, number> } }) {
  const { counts: c, economy: e } = data;
  const sections: [string, Metric[]][] = [
    ['玩家活跃', [['在线玩家', c.onlinePlayers, Activity], ['今日签到', c.todayCheckIns, CalendarDays], ['真人玩家', c.players, Users], ['人机', c.bots, Bot]]],
    ['游戏动态', [['在线钓鱼批次', c.activeRuns, Anchor], ['在售订单', c.activeOrders, Store], ['公会', c.guilds, Waves], ['组队船', c.partyBoats, Ship]]],
    ['真人玩家资产', [['金币', e.gold, CircleDollarSign], ['遗物', e.relics, Gem], ['奥秘碎片', e.fragments, ChartNoAxesColumn]]],
  ];
  return <div className="console-metrics">{sections.map(([name, metrics]) => <section key={name}>
    <h2>{name}</h2>
    <div>{metrics.map(([label, value, Icon]) => <div className="admin-stat" key={label}>
      <span><Icon size={17} />{label}</span><b>{fmt(value)}</b>
    </div>)}</div>
  </section>)}</div>;
}
