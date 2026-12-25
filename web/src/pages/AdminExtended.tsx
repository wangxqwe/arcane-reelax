import { useEffect, useState } from 'react';
import { api, apiGet, apiPost, apiPut } from '../lib/api';
import { fmt, RARITIES, rarityStyle } from '../lib/ui';

type Toast = (message: string) => void;

function RmtAsset({ item }: { item: any }) {
  const rarity = RARITIES.find((value) => value.id === item.assetRarity);
  const isGear = item.assetType === 'gear';
  const upgrade = Number(item.assetUpgradeLevel);
  const name = String(item.assetName || '交易物品');
  const displayName = isGear && Number.isInteger(upgrade) && upgrade > 0 && !/\+\s*\d+\s*$/.test(name) ? `${name} +${upgrade}` : name;
  const quality = item.assetQuality;
  const style = rarity ? rarityStyle(rarity.id) : undefined;
  return (
    <span className="rmt-asset">
      <span className="rmt-asset-name rmt-asset-tone" data-gradient={!!rarity && rarity.colors.length > 1} style={style}>{displayName}</span>
      {(rarity || isGear) && <span className="rmt-asset-rarity rmt-asset-tone" data-gradient={!!rarity && rarity.colors.length > 1} style={style}>{rarity?.name || '稀有度未知'}</span>}
      {isGear && typeof quality === 'number' && Number.isFinite(quality) && <span className="rmt-asset-detail">品质 {quality.toLocaleString('zh-CN', { maximumFractionDigits: 2 })}%</span>}
      {isGear && item.assetUnavailable && <span className="rmt-asset-detail">已回收 / 销毁</span>}
      {isGear && item.assetHistoryEstimated && <span className="rmt-asset-detail">历史资料恢复，待核实</span>}
    </span>
  );
}

function useLoad<T>(path: string) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const load = async () => {
    setLoading(true);
    try { setData(await apiGet<T>(path)); setError(''); }
    catch (e: any) { setError(e.message); }
    finally { setLoading(false); }
  };
  useEffect(() => { void load(); }, [path]);
  return { data, error, loading, reload: load };
}

export function AdminContentTab({ toast }: { toast: Toast }) {
  const [kind, setKind] = useState<'fish' | 'biome'>('fish');
  const [query, setQuery] = useState('');
  const [fish, setFish] = useState<any[]>([]);
  const [biomes, setBiomes] = useState<any[]>([]);
  const [overview, setOverview] = useState<any>(null);
  const [editing, setEditing] = useState<any>(null);
  const [error, setError] = useState('');
  const emptyFish = { id: '', name: '', description: '', biomeId: 'b_001', rarity: 'common', sellPrice: 25, imagePath: '' };
  const emptyBiome = { id: 'b_018', name: '', theme: '', requiredLevel: 1, unlockCost: 0, valueMultiplier: 1.1, directGoldMin: 50, directGoldMax: 100, orderIndex: 18 };
  const [form, setForm] = useState<any>(emptyFish);

  const load = async () => {
    try {
      const [f, b, o] = await Promise.all([
        apiGet<any>(`/api/admin/content/fish?q=${encodeURIComponent(query)}&limit=200`),
        apiGet<any>('/api/admin/content/biomes'),
        apiGet<any>('/api/admin/content/overview'),
      ]);
      setFish(f.items ?? []); setBiomes(b.items ?? []); setOverview(o); setError('');
    } catch (e: any) { setError(e.message); }
  };
  useEffect(() => { void load(); }, []);
  useEffect(() => { const t = setTimeout(load, 300); return () => clearTimeout(t); }, [query]);

  const switchKind = (next: 'fish' | 'biome') => {
    setKind(next); setEditing(null); setForm(next === 'fish' ? emptyFish : emptyBiome);
  };

  const save = async () => {
    try {
      if (kind === 'fish') {
        const path = editing ? `/api/admin/content/fish/${editing.id}` : '/api/admin/content/fish';
        if (editing) await apiPut(path, form);
        else await apiPost(path, form);
        toast(editing ? '鱼种已更新' : '鱼种已创建');
      } else {
        const path = editing ? `/api/admin/content/biomes/${editing.id}` : '/api/admin/content/biomes';
        if (editing) await apiPut(path, form);
        else await apiPost(path, form);
        toast(editing ? '地图已更新' : '地图已创建');
      }
      setEditing(null); setForm(kind === 'fish' ? emptyFish : emptyBiome); await load();
    } catch (e: any) { toast(`保存失败：${e.message}`); }
  };

  const editFish = (row: any) => { setEditing(row); setForm({ ...row }); setKind('fish'); };
  const editBiome = (row: any) => { setEditing(row); setForm({ ...row }); setKind('biome'); };
  const removeFish = async (row: any) => {
    if (!window.confirm(`删除鱼种「${row.name}」？此操作不可撤销。`)) return;
    try { await api(`/api/admin/content/fish/${row.id}`, { method: 'DELETE' }); toast('已删除'); await load(); }
    catch (e: any) { toast(`删除失败：${e.message}`); }
  };

  return (
    <div className="admin-panels">
      {overview && (
        <div className="admin-grid">
          <div className="admin-stat"><span>鱼种</span><b className="mono">{fmt(overview.counts.fish)}</b></div>
          <div className="admin-stat"><span>地图</span><b className="mono">{fmt(overview.counts.biomes)}</b></div>
          <div className="admin-stat"><span>鱼竿</span><b className="mono">{fmt(overview.counts.rods)}</b></div>
          <div className="admin-stat"><span>成就</span><b className="mono">{fmt(overview.counts.achievements)}</b></div>
          <div className="admin-stat"><span>任务模板</span><b className="mono">{fmt(overview.counts.questTemplates)}</b></div>
        </div>
      )}
      <section className="admin-panel">
        <div className="admin-editor-head">
          <div className="segmented-control">
            <button type="button" aria-pressed={kind === 'fish'} onClick={() => switchKind('fish')}>鱼种</button>
            <button type="button" aria-pressed={kind === 'biome'} onClick={() => switchKind('biome')}>地图</button>
          </div>
          {kind === 'fish' && <input placeholder="搜索鱼种 ID / 名称" value={query} onChange={(e) => setQuery(e.target.value)} />}
        </div>
        {error && <div className="operation-error">{error}</div>}
        <div className="admin-editor-grid">
          <div className="admin-table-wrap">
            <table className="admin-table">
              <thead>{kind === 'fish' ? <tr><th>ID</th><th>鱼种</th><th>地图</th><th>稀有度</th><th>价格</th><th>操作</th></tr> : <tr><th>ID</th><th>地图</th><th>等级</th><th>解锁价</th><th>鱼种数</th><th>操作</th></tr>}</thead>
              <tbody>
                {kind === 'fish' ? fish.map((row) => (
                  <tr key={row.id}>
                    <td className="mono">{row.id}</td><td>{row.name}</td><td>{row.biomeId}</td><td>{row.rarity}</td><td className="gold-text mono">{fmt(row.sellPrice)}</td>
                    <td className="admin-row-actions"><button className="secondary-button" onClick={() => editFish(row)}>编辑</button><button className="danger-button" onClick={() => removeFish(row)}>删除</button></td>
                  </tr>
                )) : biomes.map((row) => (
                  <tr key={row.id}>
                    <td className="mono">{row.id}</td><td>{row.name}</td><td>{row.requiredLevel}</td><td className="gold-text mono">{fmt(row.unlockCost)}</td><td>{row.fishCount}</td>
                    <td><button className="secondary-button" onClick={() => editBiome(row)}>编辑</button></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <aside className="admin-form-card">
            <h3>{editing ? `编辑${kind === 'fish' ? '鱼种' : '地图'}` : `新增${kind === 'fish' ? '鱼种' : '地图'}`}</h3>
            {kind === 'fish' ? (
              <>
                <label>ID<input value={form.id} disabled={!!editing} onChange={(e) => setForm({ ...form, id: e.target.value })} /></label>
                <label>名称<input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /></label>
                <div className="admin-form-pair">
                  <label>地图<select value={form.biomeId} onChange={(e) => setForm({ ...form, biomeId: e.target.value })}>{biomes.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}</select></label>
                  <label>稀有度<select value={form.rarity} onChange={(e) => setForm({ ...form, rarity: e.target.value })}>{['common','uncommon','fine','rare','epic','legendary','mythic','exotic','arcane'].map((r) => <option key={r}>{r}</option>)}</select></label>
                </div>
                <label>售价<input type="number" value={form.sellPrice} onChange={(e) => setForm({ ...form, sellPrice: Number(e.target.value) })} /></label>
                <label>图片路径<input value={form.imagePath} onChange={(e) => setForm({ ...form, imagePath: e.target.value })} /></label>
                <label>描述<textarea value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} /></label>
              </>
            ) : (
              <>
                <label>ID<input value={form.id} disabled={!!editing} onChange={(e) => setForm({ ...form, id: e.target.value })} /></label>
                <label>名称<input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /></label>
                <div className="admin-form-pair">
                  <label>等级<input type="number" value={form.requiredLevel} onChange={(e) => setForm({ ...form, requiredLevel: Number(e.target.value) })} /></label>
                  <label>解锁金币<input type="number" value={form.unlockCost} onChange={(e) => setForm({ ...form, unlockCost: Number(e.target.value) })} /></label>
                </div>
                <label>价值倍率<input type="number" step="0.01" value={form.valueMultiplier} onChange={(e) => setForm({ ...form, valueMultiplier: Number(e.target.value) })} /></label>
                <label>主题描述<textarea value={form.theme} onChange={(e) => setForm({ ...form, theme: e.target.value })} /></label>
              </>
            )}
            <div className="admin-form-actions">
              <button className="primary-button" type="button" onClick={save}>{editing ? '保存修改' : '创建'}</button>
              <button className="ghost-button" type="button" onClick={() => { setEditing(null); setForm(kind === 'fish' ? emptyFish : emptyBiome); }}>清空</button>
            </div>
          </aside>
        </div>
      </section>
    </div>
  );
}

const ANNOUNCEMENT_LEVEL_LABELS: Record<string, string> = {
  info: '信息',
  success: '成功',
  warning: '警告',
  danger: '紧急',
};

export function AdminAnnouncementsTab({ toast }: { toast: Toast }) {
  const { data, error, reload } = useLoad<any>('/api/admin/announcements');
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [level, setLevel] = useState('info');

  // 版本更新弹窗与公告
  const [rnVersion, setRnVersion] = useState('0.26.1');
  const [rnReleasedAt, setRnReleasedAt] = useState(new Date().toISOString().slice(0, 10));
  const [rnTitle, setRnTitle] = useState('版本更新公告');
  const [rnSummary, setRnSummary] = useState('');
  const [rnPolicy, setRnPolicy] = useState<'none' | 'optional' | 'required'>('none');
  const [rnPopupEnabled, setRnPopupEnabled] = useState(false);
  const [rnChangesText, setRnChangesText] = useState('');

  const loadReleaseNotice = async () => {
    const rn = await apiGet<any>('/api/admin/release-notice').catch(() => null);
    if (rn?.config) {
      setRnVersion(String(rn.config.version ?? '0.26.1'));
      setRnReleasedAt(String(rn.config.releasedAt ?? ''));
      setRnTitle(String(rn.config.title ?? '版本更新公告'));
      setRnSummary(String(rn.config.summary ?? ''));
      setRnPolicy((rn.config.updatePolicy === 'optional' || rn.config.updatePolicy === 'required') ? rn.config.updatePolicy : 'none');
      setRnPopupEnabled(Boolean(rn.config.popupEnabled));
      const kindTag: Record<string, string> = { feature: '[新增]', improvement: '[优化]', fix: '[修复]' };
      const lines = Array.isArray(rn.config.changes)
        ? rn.config.changes.map((c: any) => `${kindTag[c.kind] ?? '[优化]'} ${c.description ?? ''}`.trim())
        : [];
      setRnChangesText(lines.join('\n'));
    }
  };
  useEffect(() => { loadReleaseNotice(); }, []);

  const saveReleaseNotice = async () => {
    const changes = rnChangesText
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter(Boolean)
      .map((line) => {
        if (line.startsWith('[新增]')) return { kind: 'feature', description: line.slice(4).trim() };
        if (line.startsWith('[修复]')) return { kind: 'fix', description: line.slice(4).trim() };
        if (line.startsWith('[优化]')) return { kind: 'improvement', description: line.slice(4).trim() };
        return { kind: 'improvement', description: line };
      })
      .filter((c) => c.description.length > 0);
    await apiPut('/api/admin/release-notice', {
      version: rnVersion.trim() || '0.26.1',
      releasedAt: rnReleasedAt.trim() || new Date().toISOString().slice(0, 10),
      title: rnTitle.trim() || '版本更新公告',
      summary: rnSummary.trim(),
      updatePolicy: rnPolicy,
      popupEnabled: rnPopupEnabled,
      changes,
    });
    toast('版本更新弹窗配置已保存');
    await loadReleaseNotice();
  };

  const create = async () => {
    await apiPost('/api/admin/announcements', { title: title.trim(), body: body.trim(), level });
    setTitle(''); setBody(''); toast('公告已发布'); await reload();
  };
  const toggle = async (item: any) => { await apiPut(`/api/admin/announcements/${item.id}`, { isActive: !item.isActive }); await reload(); };
  const remove = async (item: any) => { if (!window.confirm(`删除公告「${item.title}」？`)) return; await api(`/api/admin/announcements/${item.id}`, { method: 'DELETE' }); toast('公告已删除'); await reload(); };
  return (
    <div className="admin-panels">
      <section className="admin-panel">
        <h3>版本更新弹窗与公告 · 配置</h3>
        <p className="admin-muted" style={{ marginBottom: 8 }}>
          同时支持两种弹窗：① <b>在线刷新提醒</b>（当版本号变更时，对已在线玩家弹出右下角普通提醒或全屏强制刷新弹窗）；② <b>登录后更新公告弹窗</b>（开启后，每个版本号对每位玩家自动弹出一次更新日志）。
        </p>
        <div className="admin-form-card">
          <div className="admin-toolbar" style={{ marginBottom: 8 }}>
            <label>版本号
              <input type="text" style={{ width: 100 }} value={rnVersion} onChange={(e) => setRnVersion(e.target.value)} placeholder="如 0.26.2" />
            </label>
            <label>发布日期
              <input type="text" style={{ width: 112 }} value={rnReleasedAt} onChange={(e) => setRnReleasedAt(e.target.value)} placeholder="2026-12-11" />
            </label>
            <label>公告标题
              <input type="text" style={{ width: 200 }} value={rnTitle} onChange={(e) => setRnTitle(e.target.value)} placeholder="版本更新公告" />
            </label>
            <label>在线刷新提醒
              <select value={rnPolicy} onChange={(e) => setRnPolicy(e.target.value as any)}>
                <option value="none">关闭</option>
                <option value="optional">普通提醒（右下角可关闭）</option>
                <option value="required">强制刷新（全屏遮罩）</option>
              </select>
            </label>
            <label>登录后公告弹窗
              <select value={rnPopupEnabled ? 'true' : 'false'} onChange={(e) => setRnPopupEnabled(e.target.value === 'true')}>
                <option value="true">开启（每版本弹一次）</option>
                <option value="false">关闭</option>
              </select>
            </label>
          </div>
          <div className="admin-toolbar" style={{ marginBottom: 8 }}>
            <label style={{ flex: 1, minWidth: 'min(260px, 100%)' }}>版本概要（选填）
              <input type="text" style={{ width: '100%' }} value={rnSummary} onChange={(e) => setRnSummary(e.target.value)} placeholder="一句话概括本次更新重点" />
            </label>
          </div>
          <label style={{ display: 'block', marginBottom: 10 }}>
            更新条目（每行一条，支持前缀 <code>[新增]</code> / <code>[优化]</code> / <code>[修复]</code>）
            <textarea
              rows={4}
              value={rnChangesText}
              onChange={(e) => setRnChangesText(e.target.value)}
              placeholder={'[新增] 活动红包掉落玩法上线\n[优化] 今日统计-其他收获新增奥秘指引与活动红包统计\n[修复] 修复属性重铸随机概率偏差'}
            />
          </label>
          <div className="admin-form-actions">
            <button className="primary-button" type="button" onClick={saveReleaseNotice}>保存更新弹窗配置</button>
          </div>
        </div>
      </section>
      <section className="admin-panel">
        <h3>发布全服公告</h3>
        <div className="admin-form-card admin-announcement-form">
          <div className="admin-announcement-top">
            <label className="admin-announcement-title">
              标题
              <input
                value={title}
                maxLength={80}
                placeholder="输入公告标题…"
                onChange={(e) => setTitle(e.target.value)}
              />
            </label>
            <label className="admin-announcement-level">
              级别
              <select value={level} onChange={(e) => setLevel(e.target.value)}>
                <option value="info">信息</option>
                <option value="success">成功</option>
                <option value="warning">警告</option>
                <option value="danger">紧急</option>
              </select>
            </label>
          </div>
          <label>
            正文
            <textarea
              rows={4}
              maxLength={4000}
              placeholder="输入全服公告正文内容…"
              value={body}
              onChange={(e) => setBody(e.target.value)}
            />
          </label>
          <div className="admin-form-actions">
            <button className="primary-button" type="button" disabled={!title.trim() || !body.trim()} onClick={create}>发布公告</button>
          </div>
        </div>
      </section>
      {error && <div className="operation-error">{error}</div>}
      <section className="admin-panel">
        <h3>公告列表（{data?.items?.length ?? 0}）</h3>
        <div className="admin-table-wrap">
          <table className="admin-table">
            <thead>
              <tr>
                <th style={{ minWidth: 140 }}>标题</th>
                <th>正文</th>
                <th style={{ width: 72 }}>级别</th>
                <th style={{ width: 82 }}>状态</th>
                <th style={{ width: 160 }}>发布时间</th>
                <th style={{ width: 136 }}>操作</th>
              </tr>
            </thead>
            <tbody>
              {(!data?.items || data.items.length === 0) && (
                <tr><td colSpan={6} className="muted" style={{ textAlign: 'center', padding: 24 }}>暂无公告。</td></tr>
              )}
              {data?.items?.map((item: any) => (
                <tr key={item.id}>
                  <td><b>{item.title}</b></td>
                  <td className="admin-long-cell">{item.body}</td>
                  <td>{ANNOUNCEMENT_LEVEL_LABELS[item.level] ?? item.level}</td>
                  <td>{item.isActive ? '展示中' : '已下线'}</td>
                  <td className="mono" style={{ whiteSpace: 'nowrap' }}>{new Date(item.createdAt).toLocaleString('zh-CN')}</td>
                  <td>
                    <div className="admin-row-actions">
                      <button className="secondary-button" type="button" onClick={() => toggle(item)}>{item.isActive ? '下线' : '上线'}</button>
                      <button className="danger-button" type="button" onClick={() => remove(item)}>删除</button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}

const SETTINGS_DEFAULTS = {
  'site.branding': {
    appName: '奥术摸鱼大师',
    qqGroupNumber: '1087387691',
    qqGroupUrl: 'https://qm.qq.com/q/k83DCm1Zfi',
    supportEmail: '',
    icpRecord: '粤ICP备2026111521号',
    policeRecord: '粤公网安备44040202001962号',
  },
  'security.registration': {
    allowRegistration: true,
    requireEmailVerification: false,
    requireAgreement: true,
  },
  'security.sameIpTrade': {
    enabled: true,
    lookbackHours: 168,
    whitelistIps: [] as string[],
  },
  'game.levelProgression': {
    statPointsPerLevel: 3,
  },
  'game.hiddenRates': {
    xpMultiplier: 1,
    goldMultiplier: 1,
  },
};

export function AdminSettingsTab({ toast }: { toast: Toast }) {
  const { data, error, reload } = useLoad<any>('/api/admin/settings');
  const [branding, setBranding] = useState<any>(SETTINGS_DEFAULTS['site.branding']);
  const [registration, setRegistration] = useState<any>(SETTINGS_DEFAULTS['security.registration']);
  const [sameIpTrade, setSameIpTrade] = useState<any>(SETTINGS_DEFAULTS['security.sameIpTrade']);
  const [sameIpWhitelistText, setSameIpWhitelistText] = useState('');
  const [levelStatPtsInput, setLevelStatPtsInput] = useState<string>('3');
  const [hiddenXpMultInput, setHiddenXpMultInput] = useState<string>('1');
  const [hiddenGoldMultInput, setHiddenGoldMultInput] = useState<string>('1');
  const [appVersionInput, setAppVersionInput] = useState<string>('0.26.1');
  const [savedAppVersion, setSavedAppVersion] = useState<string>('0.26.1');
  const [qqEnabled, setQqEnabled] = useState(true);
  const [qqText, setQqText] = useState('');
  const [qqCount, setQqCount] = useState(0);
  const [qqUpdatedAt, setQqUpdatedAt] = useState<string | null>(null);
  const [qqSaving, setQqSaving] = useState(false);
  const loadQq = async () => {
    try {
      const r = await api<any>('/api/admin/qq-whitelist');
      setQqEnabled(Boolean(r.enabled));
      setQqText(Array.isArray(r.qqNumbers) ? r.qqNumbers.join('\n') : '');
      setQqCount(Number(r.count ?? 0));
      setQqUpdatedAt(r.updatedAt ?? null);
    } catch { /* ignore */ }
  };
  useEffect(() => {
    loadQq();
    apiGet<any>('/api/admin/release-notice')
      .then((rn) => {
        if (rn?.config?.version) {
          const ver = String(rn.config.version);
          setAppVersionInput(ver);
          setSavedAppVersion(ver);
        }
      })
      .catch(() => {});
  }, []);
  const saveQq = async (mode: 'replace' | 'append' | 'remove', overrideText?: string, overrideEnabled?: boolean) => {
    setQqSaving(true);
    try {
      const r = await apiPut<any>('/api/admin/qq-whitelist', {
        enabled: overrideEnabled ?? qqEnabled,
        rawText: overrideText ?? qqText,
        mode,
      });
      setQqEnabled(Boolean(r.enabled));
      setQqText(Array.isArray(r.qqNumbers) ? r.qqNumbers.join('\n') : '');
      setQqCount(Number(r.count ?? 0));
      setQqUpdatedAt(r.updatedAt ?? null);
      toast(`QQ 白名单已更新，当前共 ${r.count} 个 QQ 号`);
    } catch (e: any) { toast(`保存失败：${e.message}`); }
    finally { setQqSaving(false); }
  };
  const onQqFileUpload = (file: File | null) => {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const content = String(reader.result ?? '');
      setQqText(content);
      toast(`已读取文件「${file.name}」，请点击「覆盖保存」或「追加导入」生效`);
    };
    reader.readAsText(file, 'utf-8');
  };
  useEffect(() => {
    if (!data?.items) return;
    const map = new Map(data.items.map((item: any) => [item.key, item.value]));
    setBranding({ ...SETTINGS_DEFAULTS['site.branding'], ...(map.get('site.branding') as object || {}) });
    setRegistration({ ...SETTINGS_DEFAULTS['security.registration'], ...(map.get('security.registration') as object || {}) });
    const mergedSameIp = { ...SETTINGS_DEFAULTS['security.sameIpTrade'], ...(map.get('security.sameIpTrade') as object || {}) };
    setSameIpTrade(mergedSameIp);
    setSameIpWhitelistText(Array.isArray(mergedSameIp.whitelistIps) ? mergedSameIp.whitelistIps.join('\n') : '');
    const mergedLp = { ...SETTINGS_DEFAULTS['game.levelProgression'], ...(map.get('game.levelProgression') as object || {}) };
    setLevelStatPtsInput(String(mergedLp.statPointsPerLevel ?? 3));
    const mergedHidden = { ...SETTINGS_DEFAULTS['game.hiddenRates'], ...(map.get('game.hiddenRates') as object || {}) };
    setHiddenXpMultInput(String(mergedHidden.xpMultiplier ?? 1));
    setHiddenGoldMultInput(String(mergedHidden.goldMultiplier ?? 1));
  }, [data]);
  const saveStructured = async (key: keyof typeof SETTINGS_DEFAULTS, value: unknown) => {
    try {
      await apiPut(`/api/admin/settings/${encodeURIComponent(key)}`, { value });
      toast(`${key} 已保存`);
      await reload();
    } catch (e: any) { toast(e.message); }
  };
  return (
    <div className="admin-panels">
      {error && <div className="operation-error">{error}</div>}
      <section className="admin-panel">
        <h3>升级属性点配置</h3>
        <p className="admin-muted" style={{ marginBottom: 8 }}>
          控制玩家每次升级（及后台调整等级）时每级获得的自由属性点（默认 3 点，范围 0–1000）。修改后对后续升级立即生效，不影响已升级玩家的历史点数。
        </p>
        <div className="admin-toolbar">
          <label>每级获得属性点
            <input
              type="number"
              min={0}
              max={1000}
              step={1}
              style={{ width: 96 }}
              value={levelStatPtsInput}
              onChange={(e) => setLevelStatPtsInput(e.target.value)}
            />
          </label>
          <button
            className="primary-button"
            type="button"
            onClick={() => {
              const parsed = Number(levelStatPtsInput.trim());
              if (!Number.isFinite(parsed) || parsed < 0 || parsed > 1000) {
                toast('请输入 0–1000 之间的整数');
                return;
              }
              const val = Math.floor(parsed);
              setLevelStatPtsInput(String(val));
              saveStructured('game.levelProgression', { statPointsPerLevel: val });
            }}
          >保存属性点配置</button>
        </div>
      </section>
      <section className="admin-panel">
        <h3>隐藏全服倍率配置（前端不可见）</h3>
        <p className="admin-muted" style={{ marginBottom: 8 }}>
          仅在服务端钓鱼结算（在线与离线）时静默生效，不会显示在玩家前端的活跃增益、经验倍率详情或金币倍率详情中。范围 0.1–100（1 为原倍率，1.5 表示 +50%，0.8 表示 -20%），保存后约 10 秒内全节点生效。
        </p>
        <div className="admin-toolbar" style={{ flexWrap: 'wrap', gap: 12 }}>
          <label>隐藏经验倍率
            <input
              type="number"
              min={0.1}
              max={100}
              step={0.05}
              style={{ width: 108 }}
              value={hiddenXpMultInput}
              onChange={(e) => setHiddenXpMultInput(e.target.value)}
            />
          </label>
          <label>隐藏金币倍率
            <input
              type="number"
              min={0.1}
              max={100}
              step={0.05}
              style={{ width: 108 }}
              value={hiddenGoldMultInput}
              onChange={(e) => setHiddenGoldMultInput(e.target.value)}
            />
          </label>
          <button
            className="primary-button"
            type="button"
            onClick={() => {
              const xpVal = Number(hiddenXpMultInput.trim());
              const goldVal = Number(hiddenGoldMultInput.trim());
              if (!Number.isFinite(xpVal) || xpVal < 0.1 || xpVal > 100 || !Number.isFinite(goldVal) || goldVal < 0.1 || goldVal > 100) {
                toast('请输入 0.1–100 之间的有效倍率');
                return;
              }
              const nextXp = Math.round(xpVal * 10000) / 10000;
              const nextGold = Math.round(goldVal * 10000) / 10000;
              setHiddenXpMultInput(String(nextXp));
              setHiddenGoldMultInput(String(nextGold));
              saveStructured('game.hiddenRates', { xpMultiplier: nextXp, goldMultiplier: nextGold });
            }}
          >保存隐藏倍率</button>
          <button
            className="secondary-button"
            type="button"
            onClick={() => {
              setHiddenXpMultInput('1');
              setHiddenGoldMultInput('1');
              saveStructured('game.hiddenRates', { xpMultiplier: 1, goldMultiplier: 1 });
            }}
          >恢复默认 (×1)</button>
        </div>
      </section>
      <section className="admin-panel">
        <h3>站点配置</h3>
        <p className="muted">设置站点基础名称与当前展示版本号（版本号与「公告 → 版本更新弹窗」同步，保存后侧边栏版本号将自动更新）。</p>
        <div className="admin-form-card" style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 240px), 1fr))', gap: 12 }}>
          <label>游戏名称<input value={branding.appName ?? ''} onChange={(e) => setBranding({ ...branding, appName: e.target.value })} /></label>
          <label>当前版本号<input value={appVersionInput} maxLength={32} placeholder="如 0.26.2" onChange={(e) => setAppVersionInput(e.target.value)} /></label>
        </div>
        <div className="admin-toolbar">
          <button className="primary-button" type="button" onClick={async () => {
            await saveStructured('site.branding', { appName: branding.appName ?? '' });
            const ver = appVersionInput.trim();
            if (ver && ver !== savedAppVersion) {
              await apiPut('/api/admin/release-notice', { version: ver });
              setSavedAppVersion(ver);
              toast(`站点配置与版本号（${ver}）已保存（如需推送新版内容请在「公告」页同步更新日志）`);
            }
          }}>保存站点配置</button>
        </div>
      </section>

      <section className="admin-panel">
        <h3>QQ 白名单验证（仅交易行）</h3>
        <p className="muted">启用后，注册已对所有邮箱开放；仅白名单内的 QQ 号对应的 QQ 邮箱（<code>QQ号@qq.com</code>）可通过交易行验证并使用交易功能，无需邮件验证码。当前已收录 <b>{qqCount}</b> 个 QQ 号{qqUpdatedAt ? `（更新于 ${new Date(qqUpdatedAt).toLocaleString('zh-CN')}）` : ''}。</p>
        <div className="admin-form-card" style={{ display: 'grid', gap: 12 }}>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 12, alignItems: 'center' }}>
            <label style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              启用 QQ 白名单验证
              <select value={qqEnabled ? 'true' : 'false'} onChange={(e) => { const next = e.target.value === 'true'; setQqEnabled(next); saveQq('replace', undefined, next); }}>
                <option value="true">已启用（不限制注册，仅白名单 QQ 邮箱可交易）</option>
                <option value="false">已关闭</option>
              </select>
            </label>
            <label style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              上传 QQ 列表文件（.txt / .csv）
              <input type="file" accept=".txt,.csv,.text" onChange={(e) => onQqFileUpload(e.target.files?.[0] ?? null)} />
            </label>
          </div>
          <label>
            QQ 号列表（支持换行、逗号、空格分隔，也兼容直接粘贴 <code>123456@qq.com</code>）
            <textarea
              rows={8}
              style={{ width: '100%', fontFamily: 'monospace', marginTop: 6 }}
              placeholder={'12345678\n87654321\n10001@qq.com'}
              value={qqText}
              onChange={(e) => setQqText(e.target.value)}
            />
          </label>
          <div className="admin-toolbar">
            <button className="primary-button" type="button" disabled={qqSaving} onClick={() => saveQq('replace')}>{qqSaving ? '保存中…' : '覆盖保存白名单'}</button>
            <button className="secondary-button" type="button" disabled={qqSaving} onClick={() => saveQq('append')}>追加导入</button>
            <button className="danger-button" type="button" disabled={qqSaving} onClick={() => { if (window.confirm('确认清空全部 QQ 白名单？')) saveQq('replace', ''); }}>清空列表</button>
          </div>
        </div>
      </section>

      <section className="admin-panel">
        <h3>注册与验证</h3>
        <div className="admin-form-card" style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 240px), 1fr))', gap: 12 }}>
          <label>允许新账号注册<select value={registration.allowRegistration ? 'true' : 'false'} onChange={(e) => setRegistration({ ...registration, allowRegistration: e.target.value === 'true' })}><option value="true">允许</option><option value="false">暂停注册</option></select></label>
          <label>注册必须邮箱验证<select value={registration.requireEmailVerification ? 'true' : 'false'} onChange={(e) => setRegistration({ ...registration, requireEmailVerification: e.target.value === 'true' })}><option value="true">必须验证</option><option value="false">可跳过</option></select></label>
          <label>必须同意用户协议<select value={registration.requireAgreement ? 'true' : 'false'} onChange={(e) => setRegistration({ ...registration, requireAgreement: e.target.value === 'true' })}><option value="true">必须同意</option><option value="false">可跳过</option></select></label>
        </div>
        <div className="admin-toolbar"><button className="primary-button" type="button" onClick={() => saveStructured('security.registration', registration)}>保存注册策略</button></div>
      </section>

      <section className="admin-panel">
        <h3>同 IP 交易限制</h3>
        <p className="admin-muted" style={{ marginBottom: 10 }}>
          开启后，近期在同一公网 IP 登录过的不同账号之间禁止直接购买装备/鱼/道具、禁止以物易物交换，且市场盘口撮合会自动跳过同 IP 买卖单（自动忽略内网/反向代理网关 IP）。
        </p>
        <div className="admin-form-card" style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 240px), 1fr))', gap: 12 }}>
          <label>限制同 IP 账号交易
            <select value={sameIpTrade.enabled ? 'true' : 'false'} onChange={(e) => setSameIpTrade({ ...sameIpTrade, enabled: e.target.value === 'true' })}>
              <option value="true">已开启（禁止同 IP 交易）</option>
              <option value="false">已关闭</option>
            </select>
          </label>
          <label>登录 IP 回溯窗口（小时，默认 168 = 7 天）
            <input type="number" min="1" max="8760" value={sameIpTrade.lookbackHours} onChange={(e) => setSameIpTrade({ ...sameIpTrade, lookbackHours: Number(e.target.value) || 168 })} />
          </label>
          <label style={{ gridColumn: '1 / -1' }}>
            豁免白名单公网 IP（可选，每行一个，适用于同寝室/同办公室）
            <textarea
              rows={3}
              style={{ width: '100%', fontFamily: 'monospace', marginTop: 6 }}
              placeholder={'例如：\n180.152.58.242'}
              value={sameIpWhitelistText}
              onChange={(e) => setSameIpWhitelistText(e.target.value)}
            />
          </label>
        </div>
        <div className="admin-toolbar">
          <button
            className="primary-button"
            type="button"
            onClick={() => saveStructured('security.sameIpTrade', {
              enabled: Boolean(sameIpTrade.enabled),
              lookbackHours: Math.max(1, Math.min(8760, Math.round(Number(sameIpTrade.lookbackHours) || 168))),
              whitelistIps: sameIpWhitelistText.split(/[\s,;\n]+/).map((s) => s.trim()).filter(Boolean),
            })}
          >
            保存同 IP 交易限制
          </button>
        </div>
      </section>

    </div>
  );
}

export function AdminOpsAdminsTab({ toast }: { toast: Toast }) {
  const { data, error, reload } = useLoad<any>('/api/admin/ops-admins');
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<any[]>([]);
  const [searching, setSearching] = useState(false);
  const [note, setNote] = useState('');

  const searchPlayers = async (q: string) => {
    const trimmed = q.trim();
    if (!trimmed) { setResults([]); return; }
    setSearching(true);
    try {
      const r = await apiGet<any>(`/api/admin/players?q=${encodeURIComponent(trimmed)}&limit=20`);
      const list = (r?.players ?? []).filter((p: any) => !String(p.email ?? '').endsWith('@bot.reelax.local') && !String(p.email ?? '').endsWith('@system.reelax.local'));
      setResults(list);
    } catch {
      setResults([]);
    } finally {
      setSearching(false);
    }
  };

  useEffect(() => {
    const t = setTimeout(() => { void searchPlayers(query); }, 250);
    return () => clearTimeout(t);
  }, [query]);

  const opsIds = new Set<string>((data?.items ?? []).map((x: any) => x.playerId));

  const assignOps = async (p: any) => {
    if (!window.confirm(`确认将玩家「${p.nickname} (#${p.publicId})」指定为运营管理员？指定后将自动排除出全服排行榜。`)) return;
    try {
      await apiPost('/api/admin/ops-admins', { playerId: p.id, note: note.trim() });
      toast(`已指定 ${p.nickname} 为运营管理员，并自动排除出排行榜`);
      setNote('');
      await reload();
    } catch (e: any) {
      toast(e.message || '指定失败');
    }
  };

  const revokeOps = async (item: any, restoreLeaderboard: boolean) => {
    const tip = restoreLeaderboard
      ? `确认撤销「${item.nickname}」的运营管理员权限，并恢复其排行榜资格？`
      : `确认撤销「${item.nickname}」的运营管理员权限（保持排除排行榜）？`;
    if (!window.confirm(tip)) return;
    try {
      await api(`/api/admin/ops-admins/${item.playerId}?restoreLeaderboard=${restoreLeaderboard ? '1' : '0'}`, { method: 'DELETE' });
      toast(`已撤销 ${item.nickname} 的运营权限`);
      await reload();
    } catch (e: any) {
      toast(e.message || '撤销失败');
    }
  };

  return (
    <div className="admin-panels">
      {error && <div className="operation-error">{error}</div>}
      <section className="admin-panel">
        <h3>指定玩家为运营管理员</h3>
        <p className="admin-muted" style={{ marginBottom: 10 }}>
          运营管理员可使用自己的游戏账号（邮箱、昵称或 ID）+ 游戏密码登录管理后台，仅可访问游戏运营模块（总览、CDK、事件与活动 Buff、公告、市场、倒金审查、社交），无权修改玩家资产/属性/爆率/站点参数。被指定的玩家将<b>自动排除出全服排行榜及个人/周赛</b>。
        </p>
        <div className="admin-toolbar">
          <input
            style={{ minWidth: 'min(260px, 100%)' }}
            placeholder="搜索真实玩家昵称 / ID / 邮箱…"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
          <input
            style={{ minWidth: 180 }}
            placeholder="备注（可选，如：活动运营）"
            maxLength={80}
            value={note}
            onChange={(e) => setNote(e.target.value)}
          />
          <button className="secondary-button" type="button" onClick={() => searchPlayers(query)}>
            {searching ? '搜索中…' : '搜索玩家'}
          </button>
        </div>
        {results.length > 0 && (
          <div className="admin-table-wrap" style={{ marginTop: 10 }}>
            <table className="admin-table">
              <thead><tr><th>ID</th><th>昵称</th><th>邮箱</th><th>等级</th><th>操作</th></tr></thead>
              <tbody>
                {results.map((p) => (
                  <tr key={p.id}>
                    <td className="mono">#{p.publicId}</td>
                    <td>{p.nickname}</td>
                    <td className="mono">{p.email}</td>
                    <td className="mono">Lv.{p.level}{p.reincarnationRound > 0 ? ` (${p.reincarnationRound}转)` : ''}</td>
                    <td>
                      {opsIds.has(p.id) ? (
                        <span className="muted">已是运营管理员</span>
                      ) : (
                        <button className="primary-button" type="button" onClick={() => assignOps(p)}>指定为运营</button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section className="admin-panel">
        <h3>当前运营管理员（{data?.items?.length ?? 0} 人）</h3>
        <div className="admin-table-wrap">
          <table className="admin-table">
            <thead><tr><th>玩家 ID</th><th>昵称</th><th>登录邮箱</th><th>排行榜状态</th><th>备注</th><th>指定时间</th><th>操作</th></tr></thead>
            <tbody>
              {(!data?.items || data.items.length === 0) && (
                <tr><td colSpan={7} className="muted" style={{ textAlign: 'center', padding: 24 }}>暂未指定运营管理员。</td></tr>
              )}
              {data?.items?.map((item: any) => (
                <tr key={item.playerId}>
                  <td className="mono">#{item.publicId}</td>
                  <td>{item.nickname}</td>
                  <td className="mono">{item.email}</td>
                  <td>{item.leaderboardExcluded ? '已自动排除' : '未排除'}</td>
                  <td>{item.note || '—'}</td>
                  <td className="mono">{item.addedAt ? new Date(item.addedAt).toLocaleString('zh-CN') : '—'}</td>
                  <td style={{ display: 'flex', gap: 6 }}>
                    <button className="danger-button" type="button" onClick={() => revokeOps(item, false)}>撤销权限</button>
                    <button className="secondary-button" type="button" onClick={() => revokeOps(item, true)}>撤销并恢复榜单</button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}

export function AdminMarketTab({ toast }: { toast: Toast }) {
  const { data, error, reload } = useLoad<any>('/api/admin/market/orders');
  const cancel = async (id: string) => { if (!window.confirm('撤销这笔市场订单？')) return; await apiPost(`/api/admin/market/orders/${id}/cancel`, {}); toast('订单已撤销'); await reload(); };
  return (
    <section className="admin-panel">
      <h3>市场订单</h3>
      {error && <div className="operation-error">{error}</div>}
      <div className="admin-table-wrap"><table className="admin-table"><thead><tr><th>玩家</th><th>资产</th><th>方向</th><th>价格</th><th>剩余</th><th>状态</th><th>创建时间</th><th>操作</th></tr></thead><tbody>
        {data?.items?.map((o: any) => <tr key={o.id}><td>{o.owner?.nickname ?? o.ownerId}</td><td>{o.fishId ?? o.gearId ?? o.itemType ?? o.assetType}</td><td>{o.side}</td><td className="gold-text mono">{fmt(o.limitUnitPrice)}</td><td>{fmt(o.remainingQuantity)}</td><td>{o.status}</td><td className="mono">{new Date(o.createdAt).toLocaleString('zh-CN')}</td><td>{o.status === 'active' && <button className="danger-button" onClick={() => cancel(o.id)}>撤销</button>}</td></tr>)}
      </tbody></table></div>
    </section>
  );
}

export function AdminSocialTab({ toast }: { toast?: Toast }) {
  const { data, error, reload } = useLoad<any>('/api/admin/social/overview');
  const notify = (msg: string) => { if (toast) toast(msg); };

  // 0-member guild creation form
  const [guildName, setGuildName] = useState('');
  const [guildTag, setGuildTag] = useState('');
  const [guildLevel, setGuildLevel] = useState('1');
  const [guildTreasury, setGuildTreasury] = useState('0');
  const [guildDesc, setGuildDesc] = useState('');
  const [creatingGuild, setCreatingGuild] = useState(false);

  // 0-member party boat creation form
  const [boatName, setBoatName] = useState('');
  const [boatDefId, setBoatDefId] = useState('');
  const [boatBiomeId, setBoatBiomeId] = useState('b_001');
  const [boatVisibility, setBoatVisibility] = useState<'public' | 'private'>('public');
  const [boatPermanent, setBoatPermanent] = useState(true);
  const [boatRentalHours, setBoatRentalHours] = useState('24');
  const [creatingBoat, setCreatingBoat] = useState(false);

  const boatDefs: any[] = data?.boatDefinitions ?? [];
  const biomes: any[] = data?.biomes ?? [];

  const createEmptyGuild = async () => {
    setCreatingGuild(true);
    try {
      const r = await apiPost<any>('/api/admin/social/guilds/empty', {
        name: guildName.trim(),
        tag: guildTag.trim(),
        level: Math.max(1, Number(guildLevel) || 1),
        treasuryGold: Math.max(0, Number(guildTreasury) || 0),
        publicDescription: guildDesc.trim(),
        recruitmentMode: 'open',
      });
      setGuildName('');
      setGuildTag('');
      setGuildDesc('');
      notify(`已创建 0 人公会「${r?.guild?.name ?? ''}」[${r?.guild?.tag ?? ''}]，首位加入的玩家将成为会长`);
      await reload();
    } catch (e: any) {
      notify(`创建公会失败：${e.message}`);
    } finally {
      setCreatingGuild(false);
    }
  };

  const deleteGuild = async (g: any) => {
    if (!window.confirm(`确认删除/解散公会「${g.name}」[${g.tag}]（当前 ${g.memberCount} 人）？`)) return;
    try {
      await api(`/api/admin/social/guilds/${g.id}`, { method: 'DELETE' });
      notify(`已删除公会「${g.name}」`);
      await reload();
    } catch (e: any) {
      notify(`删除失败：${e.message}`);
    }
  };

  const createEmptyBoat = async () => {
    setCreatingBoat(true);
    try {
      const r = await apiPost<any>('/api/admin/social/boats/empty', {
        name: boatName.trim(),
        boatDefinitionId: boatDefId || undefined,
        biomeId: boatBiomeId || 'b_001',
        visibility: boatVisibility,
        isPermanent: boatPermanent,
        rentalHours: Math.max(1, Number(boatRentalHours) || 24),
      });
      setBoatName('');
      notify(`已创建 0 人组队船「${r?.boat?.name ?? ''}」（邀请码 ${r?.boat?.joinCode ?? ''}），首位加入的玩家将成为船长`);
      await reload();
    } catch (e: any) {
      notify(`创建组队船失败：${e.message}`);
    } finally {
      setCreatingBoat(false);
    }
  };

  const deleteBoat = async (b: any) => {
    if (!window.confirm(`确认删除/解散组队船「${b.name}」（当前 ${b.memberCount} 人）？`)) return;
    try {
      await api(`/api/admin/social/boats/${b.id}`, { method: 'DELETE' });
      notify(`已删除组队船「${b.name}」`);
      await reload();
    } catch (e: any) {
      notify(`删除失败：${e.message}`);
    }
  };

  return (
    <div className="admin-panels">
      {error && <div className="operation-error">{error}</div>}

      <section className="admin-panel">
        <h3>公会管理（{data?.guilds?.length ?? 0}）</h3>
        <p className="admin-muted" style={{ marginBottom: 10 }}>
          可一键创建 0 人空置公会（名称/简称留空将自动生成），对外开放加入，第一位加入该公会的玩家会自动成为<b>会长</b>。
        </p>
        <div className="admin-toolbar" style={{ marginBottom: 12 }}>
          <label>公会名称 <input value={guildName} onChange={(e) => setGuildName(e.target.value)} placeholder="留空自动生成" style={{ width: 150 }} /></label>
          <label>简称 <input value={guildTag} onChange={(e) => setGuildTag(e.target.value)} placeholder="留空自动生成" style={{ width: 100 }} /></label>
          <label>等级 <input type="number" min="1" max="100" value={guildLevel} onChange={(e) => setGuildLevel(e.target.value)} style={{ width: 70 }} /></label>
          <label>初始资金 <input type="number" min="0" value={guildTreasury} onChange={(e) => setGuildTreasury(e.target.value)} style={{ width: 110 }} /></label>
          <label>公开介绍 <input value={guildDesc} onChange={(e) => setGuildDesc(e.target.value)} placeholder="可选" style={{ width: 180 }} /></label>
          <button className="primary-button" type="button" disabled={creatingGuild} onClick={createEmptyGuild}>
            {creatingGuild ? '创建中…' : '一键添加 0 人公会'}
          </button>
        </div>
        <div className="admin-table-wrap"><table className="admin-table">
          <thead><tr><th>公会</th><th>简称</th><th>会长</th><th>等级</th><th>成员</th><th>资金</th><th>税率</th><th>操作</th></tr></thead>
          <tbody>
            {(data?.guilds?.length ?? 0) === 0 && (
              <tr><td colSpan={8} className="muted" style={{ textAlign: 'center', padding: 20 }}>暂无真实玩家公会</td></tr>
            )}
            {data?.guilds?.map((g: any) => (
              <tr key={g.id}>
                <td><b>{g.name}</b></td>
                <td className="mono">[{g.tag}]</td>
                <td>{g.isUnclaimed ? <span className="muted">虚位以待（首人成会长）</span> : <>{g.leaderNickname ?? '—'} {g.leaderPublicId ? <span className="muted mono">#{g.leaderPublicId}</span> : null}</>}</td>
                <td className="mono">{g.level}</td>
                <td className="mono">{g.memberCount}</td>
                <td className="gold-text mono">{fmt(g.treasuryGold)}</td>
                <td className="mono">{g.taxRatePercent}%</td>
                <td><div className="admin-row-actions"><button className="danger-button" type="button" onClick={() => deleteGuild(g)}>删除</button></div></td>
              </tr>
            ))}
          </tbody>
        </table></div>
      </section>

      <section className="admin-panel">
        <h3>组队船管理（{data?.boats?.length ?? 0}）</h3>
        <p className="admin-muted" style={{ marginBottom: 10 }}>
          可一键创建 0 人空置组队船（名称留空将自动生成），公开组队船会直接显示在玩家公共船队列表，第一位加入的玩家会自动成为<b>船长</b>。
        </p>
        <div className="admin-toolbar" style={{ marginBottom: 12 }}>
          <label>船只名称 <input value={boatName} onChange={(e) => setBoatName(e.target.value)} placeholder="留空自动生成" style={{ width: 150 }} /></label>
          <label>船型
            <select value={boatDefId} onChange={(e) => setBoatDefId(e.target.value)}>
              <option value="">默认（最高载客量）</option>
              {boatDefs.map((d: any) => (
                <option key={d.id} value={d.id}>{d.name}（{d.capacity} 人 · 经验 +{(d.crewExperienceBonusBasisPoints / 100).toFixed(0)}%）</option>
              ))}
            </select>
          </label>
          <label>初始地图
            <select value={boatBiomeId} onChange={(e) => setBoatBiomeId(e.target.value)}>
              {biomes.length > 0
                ? biomes.map((b: any) => <option key={b.id} value={b.id}>{b.name} ({b.id})</option>)
                : <option value="b_001">月落溪谷 (b_001)</option>}
            </select>
          </label>
          <label>公开性
            <select value={boatVisibility} onChange={(e) => setBoatVisibility(e.target.value as 'public' | 'private')}>
              <option value="public">公开</option>
              <option value="private">私密（邀请码加入）</option>
            </select>
          </label>
          <label>类型
            <select value={boatPermanent ? 'permanent' : 'rental'} onChange={(e) => setBoatPermanent(e.target.value === 'permanent')}>
              <option value="permanent">永久船（14 天保养期）</option>
              <option value="rental">租赁船</option>
            </select>
          </label>
          {!boatPermanent && (
            <label>租期（小时）<input type="number" min="1" max="720" value={boatRentalHours} onChange={(e) => setBoatRentalHours(e.target.value)} style={{ width: 80 }} /></label>
          )}
          <button className="primary-button" type="button" disabled={creatingBoat} onClick={createEmptyBoat}>
            {creatingBoat ? '创建中…' : '一键添加 0 人组队船'}
          </button>
        </div>
        <div className="admin-table-wrap"><table className="admin-table">
          <thead><tr><th>船只</th><th>船型</th><th>船长</th><th>邀请码</th><th>成员</th><th>地图</th><th>公开性</th><th>状态</th><th>操作</th></tr></thead>
          <tbody>
            {(data?.boats?.length ?? 0) === 0 && (
              <tr><td colSpan={9} className="muted" style={{ textAlign: 'center', padding: 20 }}>暂无组队船</td></tr>
            )}
            {data?.boats?.map((b: any) => (
              <tr key={b.id}>
                <td><b>{b.name}</b></td>
                <td>{b.boatDefName}</td>
                <td>{b.isUnclaimed ? <span className="muted">虚位以待（首人成船长）</span> : <>{b.captainNickname ?? '—'} {b.captainPublicId ? <span className="muted mono">#{b.captainPublicId}</span> : null}</>}</td>
                <td className="mono">{b.joinCode}</td>
                <td className="mono">{b.memberCount} / {b.capacity}</td>
                <td>{b.biomeName}</td>
                <td>{b.visibility === 'public' ? '公开' : '私密'}</td>
                <td>{b.status === 'active' ? (b.isPermanent ? '永久·启用' : '租赁·启用') : b.status}</td>
                <td><div className="admin-row-actions"><button className="danger-button" type="button" onClick={() => deleteBoat(b)}>删除</button></div></td>
              </tr>
            ))}
          </tbody>
        </table></div>
      </section>
    </div>
  );
}

export function AdminAuditTab() {
  const { data, error } = useLoad<any>('/api/admin/audit?limit=300');
  return (
    <section className="admin-panel">
      <h3>操作审计</h3>
      {error && <div className="operation-error">{error}</div>}
      <div className="admin-table-wrap"><table className="admin-table"><thead><tr><th>时间</th><th>管理员</th><th>动作</th><th>对象</th><th>详情</th></tr></thead><tbody>
        {data?.items?.map((row: any) => <tr key={row.id}><td className="mono">{new Date(row.createdAt).toLocaleString('zh-CN')}</td><td>{row.actor}</td><td className="mono">{row.action}</td><td className="mono">{row.targetType}{row.targetId ? `:${row.targetId}` : ''}</td><td className="admin-long-cell">{JSON.stringify(row.details)}</td></tr>)}
      </tbody></table></div>
    </section>
  );
}

export function AdminBotsTab({ toast }: { toast: Toast }) {
  const [subTab, setSubTab] = useState<'guilds' | 'players'>('guilds');
  const [overview, setOverview] = useState<any>(null);
  const [playersData, setPlayersData] = useState<any>({ items: [], total: 0, page: 1, limit: 30 });
  const [query, setQuery] = useState('');
  const [guildFilter, setGuildFilter] = useState('');
  const [page, setPage] = useState(1);
  const [busy, setBusy] = useState(false);

  const loadOverview = async () => {
    try { setOverview(await apiGet<any>('/api/admin/bots/overview')); }
    catch (e: any) { toast(`读取人机总览失败：${e.message}`); }
  };

  const loadPlayers = async (nextPage = page, nextQ = query, nextGuild = guildFilter) => {
    try {
      const qs = new URLSearchParams({ page: String(nextPage), limit: '30' });
      if (nextQ.trim()) qs.set('q', nextQ.trim());
      if (nextGuild) qs.set('guildId', nextGuild);
      setPlayersData(await apiGet<any>(`/api/admin/bots/players?${qs.toString()}`));
    } catch (e: any) { toast(`读取人机玩家失败：${e.message}`); }
  };

  useEffect(() => { void loadOverview(); void loadPlayers(1, '', ''); }, []);

  const toggleRunning = async () => {
    if (!overview) return;
    setBusy(true);
    try {
      const next = !overview.status.enabled;
      await apiPost('/api/admin/bots/toggle', { enabled: next });
      toast(next ? '人机模拟已恢复运行' : '人机模拟已暂停');
      await loadOverview();
    } catch (e: any) { toast(`操作失败：${e.message}`); }
    finally { setBusy(false); }
  };

  const syncNow = async () => {
    setBusy(true);
    try {
      await apiPost('/api/admin/bots/sync-now', {});
      toast('已完成一次人机成长同步与钓鱼结算');
      await Promise.all([loadOverview(), loadPlayers(page, query, guildFilter)]);
    } catch (e: any) { toast(`同步失败：${e.message}`); }
    finally { setBusy(false); }
  };

  const editGuild = async (g: any) => {
    const name = window.prompt('人机公会名称', g.name);
    if (name === null) return;
    const tag = window.prompt('公会简称（1-8字）', g.tag);
    if (tag === null) return;
    const lvRaw = window.prompt('公会等级', String(g.level));
    if (lvRaw === null) return;
    const level = Number(lvRaw);
    if (!Number.isInteger(level) || level < 1) { toast('等级必须是正整数'); return; }
    try {
      await apiPut(`/api/admin/bots/guilds/${g.id}`, { name: name.trim(), tag: tag.trim(), level });
      toast('人机公会已更新');
      await loadOverview();
    } catch (e: any) { toast(`更新失败：${e.message}`); }
  };

  const editBotPlayer = async (p: any) => {
    const nickname = window.prompt('人机昵称', p.nickname);
    if (nickname === null) return;
    const lvRaw = window.prompt('人机等级', String(p.level));
    if (lvRaw === null) return;
    const level = Number(lvRaw);
    if (!Number.isInteger(level) || level < 1) { toast('等级必须是正整数'); return; }
    try {
      await apiPut(`/api/admin/bots/players/${p.id}`, { nickname: nickname.trim(), level });
      toast('人机玩家已更新');
      await loadPlayers(page, query, guildFilter);
    } catch (e: any) { toast(`更新失败：${e.message}`); }
  };

  const removeBotPlayer = async (p: any) => {
    if (!window.confirm(`确认删除人机玩家「${p.nickname}」(#${p.publicId})？`)) return;
    try {
      await api(`/api/admin/bots/players/${p.id}`, { method: 'DELETE' });
      toast('已删除人机玩家');
      await Promise.all([loadOverview(), loadPlayers(page, query, guildFilter)]);
    } catch (e: any) { toast(`删除失败：${e.message}`); }
  };

  const totalPages = Math.max(1, Math.ceil((playersData.total ?? 0) / (playersData.limit ?? 30)));

  return (
    <div className="admin-panels">
      {overview && (
        <>
          <div className="admin-grid">
            <div className="admin-stat"><span>人机玩家数</span><b className="mono">{fmt(overview.summary.botCount)}</b></div>
            <div className="admin-stat"><span>人机公会数</span><b className="mono">{fmt(overview.summary.botGuildCount)}</b></div>
            <div className="admin-stat"><span>人机等级区间</span><b className="mono">{overview.summary.minLevel} ~ {overview.summary.maxLevel}</b></div>
            <div className="admin-stat"><span>主流真人锚点等级</span><b className="mono">{fmt(overview.status.mainstreamAnchorLevel)}</b></div>
            <div className="admin-stat"><span>运行状态</span><b className="mono">{overview.status.enabled ? '运行中' : '已暂停'}</b></div>
          </div>

          <section className="admin-panel">
            <div className="admin-toolbar">
              <div className="segmented-control">
                <button type="button" aria-pressed={subTab === 'guilds'} onClick={() => setSubTab('guilds')}>人机公会 ({overview.summary.botGuildCount})</button>
                <button type="button" aria-pressed={subTab === 'players'} onClick={() => setSubTab('players')}>人机玩家 ({overview.summary.botCount})</button>
              </div>
              <button className={overview.status.enabled ? 'danger-button' : 'primary-button'} type="button" disabled={busy} onClick={toggleRunning}>
                {overview.status.enabled ? '暂停人机模拟' : '恢复人机模拟'}
              </button>
              <button className="secondary-button" type="button" disabled={busy} onClick={syncNow}>
                {busy ? '处理中…' : '立即同步成长并执行钓鱼'}
              </button>
            </div>
          </section>
        </>
      )}

      {subTab === 'guilds' && overview && (
        <section className="admin-panel">
          <h3>人机公会列表</h3>
          <div className="admin-table-wrap">
            <table className="admin-table">
              <thead><tr><th>公会名称</th><th>简称</th><th>等级</th><th>成员数</th><th>公会资金</th><th>操作</th></tr></thead>
              <tbody>
                {overview.guilds.map((g: any) => (
                  <tr key={g.id}>
                    <td>{g.name}</td>
                    <td>[{g.tag}]</td>
                    <td className="mono">{g.level}</td>
                    <td className="mono">{g.memberCount}</td>
                    <td className="gold-text mono">{fmt(g.treasuryGold)}</td>
                    <td className="admin-row-actions">
                      <button className="secondary-button" type="button" onClick={() => { setGuildFilter(g.id); setPage(1); setSubTab('players'); void loadPlayers(1, query, g.id); }}>查看成员</button>
                      <button className="secondary-button" type="button" onClick={() => editGuild(g)}>编辑</button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {subTab === 'players' && (
        <section className="admin-panel">
          <h3>人机玩家列表</h3>
          <div className="admin-toolbar" style={{ marginBottom: 10 }}>
            <input placeholder="搜索人机昵称 / ID" value={query} onChange={(e) => setQuery(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') { setPage(1); void loadPlayers(1, query, guildFilter); } }} />
            <select value={guildFilter} onChange={(e) => { setGuildFilter(e.target.value); setPage(1); void loadPlayers(1, query, e.target.value); }}>
              <option value="">全部人机公会</option>
              {overview?.guilds?.map((g: any) => <option key={g.id} value={g.id}>[{g.tag}] {g.name}</option>)}
            </select>
            <button className="secondary-button" type="button" onClick={() => { setPage(1); void loadPlayers(1, query, guildFilter); }}>筛选</button>
          </div>
          <div className="admin-table-wrap">
            <table className="admin-table">
              <thead><tr><th>ID</th><th>昵称</th><th>所属公会</th><th>等级</th><th>基础属性 (力/智/运/耐)</th><th>当前地图</th><th>总抛竿</th><th>操作</th></tr></thead>
              <tbody>
                {playersData.items.map((p: any) => (
                  <tr key={p.id}>
                    <td className="mono">#{p.publicId}</td>
                    <td>{p.nickname}</td>
                    <td>{p.guildTag ? `[${p.guildTag}] ${p.guildName}` : p.guildName}</td>
                    <td className="mono">Lv.{p.level}{p.reincarnationRound > 0 ? ` (${p.reincarnationRound}转)` : ''}</td>
                    <td className="mono">{p.baseStrength}/{p.baseIntelligence}/{p.baseLuck}/{p.baseEndurance}</td>
                    <td className="mono">{p.currentBiomeId}</td>
                    <td className="mono">{fmt(p.totalCasts)}</td>
                    <td className="admin-row-actions">
                      <button className="secondary-button" type="button" onClick={() => editBotPlayer(p)}>编辑</button>
                      <button className="danger-button" type="button" onClick={() => removeBotPlayer(p)}>删除</button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="admin-toolbar" style={{ marginTop: 10 }}>
            <button className="secondary-button" type="button" disabled={page <= 1} onClick={() => { const next = page - 1; setPage(next); void loadPlayers(next, query, guildFilter); }}>上一页</button>
            <span className="mono">第 {page} / {totalPages} 页（共 {playersData.total} 名）</span>
            <button className="secondary-button" type="button" disabled={page >= totalPages} onClick={() => { const next = page + 1; setPage(next); void loadPlayers(next, query, guildFilter); }}>下一页</button>
          </div>
        </section>
      )}
    </div>
  );
}

export function AdminRmtTab({ toast }: { toast: Toast }) {
  const [minRatio, setMinRatio] = useState('5');
  const [minGross, setMinGross] = useState('100000');
  const [assetType, setAssetType] = useState<'all' | 'fish' | 'gear' | 'item'>('all');
  const [status, setStatus] = useState<'all' | 'pending' | 'handled'>('all');
  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [selected, setSelected] = useState<any>(null);
  const [target, setTarget] = useState<'seller' | 'buyer' | 'both'>('seller');
  const [fineBase, setFineBase] = useState<'gross' | 'excess'>('gross');
  const [fineMultiplier, setFineMultiplier] = useState('2');
  const [closeMarket, setCloseMarket] = useState(true);
  const [banAccount, setBanAccount] = useState(false);
  const [banReason, setBanReason] = useState('倒金违规');
  const [note, setNote] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const load = async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams({
        minRatio: String(Math.max(1, Number(minRatio) || 5)),
        minGross: String(Math.max(0, Number(minGross) || 0)),
        assetType,
        status,
        limit: '150',
      });
      setData(await apiGet<any>(`/api/admin/rmt/reviews?${params.toString()}`));
      setError('');
    } catch (e: any) {
      setError(e.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [assetType, status]);

  const previewFine = () => {
    if (!selected) return 0;
    const mult = Number(fineMultiplier);
    if (!Number.isFinite(mult) || mult <= 0) return 0;
    const base = fineBase === 'excess' ? Number(selected.excessGold ?? 0) : Number(selected.gross ?? 0);
    return Math.round(base * mult);
  };

  const submitAction = async (ignoreOnly: boolean, tradeItem?: any) => {
    const item = tradeItem ?? selected;
    if (!item) return;
    if (ignoreOnly && !window.confirm(`确认忽略这笔 ${item.assetName}（溢价 ${item.priceRatio}x）？`)) return;
    const mult = Number(fineMultiplier);
    if (!ignoreOnly && (!Number.isFinite(mult) || mult < 0 || mult > 100)) {
      toast('罚款倍数必须在 0 到 100 之间');
      return;
    }
    setSubmitting(true);
    try {
      const res = await apiPost<any>(`/api/admin/rmt/trades/${item.id}/action`, ignoreOnly ? {
        ignoreOnly: true,
      } : {
        target,
        fineMultiplier: mult,
        fineBase,
        closeMarket,
        banAccount,
        banReason,
        note,
        ignoreOnly: false,
      });
      toast(ignoreOnly ? '已标记忽略' : `处置完成，罚款 ${fmt(res.fineAmount ?? 0)} 金币`);
      setSelected(null);
      await load();
    } catch (e: any) {
      toast(`操作失败：${e.message}`);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="admin-panels">
      <section className="admin-panel">
        <h3>倒金检测筛选</h3>
        <div className="admin-toolbar" style={{ flexWrap: 'wrap', gap: 10 }}>
          <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
            最低溢价倍数
            <input type="number" min="1" step="0.5" style={{ width: 90 }} value={minRatio} onChange={(e) => setMinRatio(e.target.value)} />
          </label>
          <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
            最低成交额
            <input type="number" min="0" step="10000" style={{ width: 120 }} value={minGross} onChange={(e) => setMinGross(e.target.value)} />
          </label>
          <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
            类型
            <select value={assetType} onChange={(e) => setAssetType(e.target.value as any)}>
              <option value="all">全部</option>
              <option value="fish">鱼获</option>
              <option value="gear">装备</option>
              <option value="item">道具</option>
            </select>
          </label>
          <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
            状态
            <select value={status} onChange={(e) => setStatus(e.target.value as any)}>
              <option value="all">全部</option>
              <option value="pending">待审查</option>
              <option value="handled">已处置/忽略</option>
            </select>
          </label>
          <button className="primary-button" type="button" onClick={load} disabled={loading}>检索异常交易</button>
          {data?.summary && (
            <span className="muted mono" style={{ marginLeft: 'auto' }}>
              异常共 {data.summary.totalFlagged} 笔 · 待审查 {data.summary.pendingCount} · 已处理 {data.summary.handledCount}
            </span>
          )}
        </div>
        {error && <div className="operation-error">{error}</div>}
      </section>

      {selected && (
        <section className="admin-panel" style={{ borderColor: 'var(--coral, #e05252)' }}>
          <h3>处置异常交易：<RmtAsset item={selected} />（成交 {fmt(selected.gross)} / 参考 {fmt(selected.refTotalValue)} · {selected.priceRatio}x）</h3>
          <div className="admin-form-grid" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))' }}>
            <label>处罚对象
              <select value={target} onChange={(e) => setTarget(e.target.value as any)}>
                <option value="seller">卖家（{selected.seller.nickname} · 当前金币 {fmt(selected.seller.gold)}）</option>
                <option value="buyer">买家（{selected.buyer.nickname} · 当前金币 {fmt(selected.buyer.gold)}）</option>
                <option value="both">买卖双方均处罚</option>
              </select>
            </label>
            <label>罚款基数
              <select value={fineBase} onChange={(e) => setFineBase(e.target.value as any)}>
                <option value="gross">成交总额（{fmt(selected.gross)}）</option>
                <option value="excess">溢价差额（{fmt(selected.excessGold)}）</option>
              </select>
            </label>
            <label>罚款倍数（支持小数，0 为不罚款）
              <input type="number" min="0" max="100" step="0.1" value={fineMultiplier} onChange={(e) => setFineMultiplier(e.target.value)} />
            </label>
            <label>封禁原因
              <input value={banReason} onChange={(e) => setBanReason(e.target.value)} placeholder="倒金违规" />
            </label>
            <label>审查备注
              <input value={note} onChange={(e) => setNote(e.target.value)} placeholder="可选备注" />
            </label>
          </div>
          <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 16, marginTop: 12 }}>
            <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
              <input type="checkbox" checked={closeMarket} onChange={(e) => setCloseMarket(e.target.checked)} />
              关闭市场交易权限
            </label>
            <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6, color: 'var(--coral, #e05252)' }}>
              <input type="checkbox" checked={banAccount} onChange={(e) => setBanAccount(e.target.checked)} />
              封禁账号（踢出登录并禁用交易）
            </label>
            <span className="gold-text mono">
              预计扣除金币：{fmt(previewFine())}（允许扣成负数）
            </span>
          </div>
          <div className="admin-row-actions" style={{ marginTop: 12 }}>
            <button className="danger-button" type="button" disabled={submitting} onClick={() => submitAction(false)}>确认执行处罚</button>
            <button className="secondary-button" type="button" disabled={submitting} onClick={() => setSelected(null)}>取消</button>
          </div>
        </section>
      )}

      <section className="admin-panel">
        <h3>倒金审查名单</h3>
        <div className="admin-table-wrap">
          <table className="admin-table">
            <thead>
              <tr>
                <th>时间</th>
                <th>物品</th>
                <th>数量×单价</th>
                <th>成交额 / 参考价</th>
                <th>溢价倍数</th>
                <th>卖家（当前金币/状态）</th>
                <th>买家（当前金币/状态）</th>
                <th>审查状态</th>
                <th>操作</th>
              </tr>
            </thead>
            <tbody>
              {(data?.items ?? []).length === 0 ? (
                <tr><td colSpan={9} className="muted" style={{ textAlign: 'center', padding: 20 }}>{loading ? '正在检索...' : '当前阈值下无异常倒金交易'}</td></tr>
              ) : (data?.items ?? []).map((item: any) => (
                <tr key={item.id}>
                  <td className="mono">{item.createdAt?.slice(0, 19).replace('T', ' ')}</td>
                  <td><RmtAsset item={item} /> <span className="muted">({({ fish: '鱼获', gear: '装备', item: '道具' } as Record<string, string>)[item.assetType] || item.assetType})</span></td>
                  <td className="mono">{item.quantity} × {fmt(item.unitPrice)}</td>
                  <td className="mono"><span className="gold-text">{fmt(item.gross)}</span> / {fmt(item.refTotalValue)}</td>
                  <td className="mono" style={{ color: item.priceRatio >= 10 ? 'var(--coral, #e05252)' : undefined, fontWeight: 700 }}>{item.priceRatio}x</td>
                  <td>
                    <div>{item.seller.nickname} <span className="muted mono">#{item.seller.publicId}</span></div>
                    <div className="mono muted">{fmt(item.seller.gold)} · {item.seller.isBanned ? '已封号' : item.seller.marketAccessStatus === 'disabled' ? '禁交易' : '正常'}</div>
                  </td>
                  <td>
                    <div>{item.buyer.nickname} <span className="muted mono">#{item.buyer.publicId}</span></div>
                    <div className="mono muted">{fmt(item.buyer.gold)} · {item.buyer.isBanned ? '已封号' : item.buyer.marketAccessStatus === 'disabled' ? '禁交易' : '正常'}</div>
                  </td>
                  <td className="mono">
                    {item.reviewStatus === 'pending'
                      ? '待审查'
                      : item.reviewStatus === 'ignored'
                        ? '已忽略'
                        : `已罚 ${fmt(item.review?.fineAmount ?? 0)} (${item.review?.fineMultiplier ?? 0}x)${item.review?.banAccount ? ' · 已封号' : item.review?.closeMarket ? ' · 已禁交易' : ''}`}
                  </td>
                  <td className="admin-row-actions">
                    {item.reviewStatus === 'pending' && <button className="primary-button" type="button" disabled={submitting} onClick={() => { setSelected(item); setNote(''); }}>处置</button>}
                    {item.reviewStatus === 'pending' && (
                      <button className="secondary-button" type="button" onClick={() => submitAction(true, item)}>忽略</button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}

