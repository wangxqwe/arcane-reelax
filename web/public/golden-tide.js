(() => {
  const TAB_ATTR = 'data-golden-tide-tab';
  const ROOT_ID = 'golden-tide-root';
  const PILL_ID = 'golden-tide-floating-pill';

  let stateData = null;
  let shopData = null;
  const entryGold = 1_000_000;
  let view = 'tide';
  let recordTab = 'board';
  let historyId = '';
  let historyTab = 'awards';
  let inputAmount = '';
  let selectedBiomeId = '';
  let statusMsg = null;
  let shopMsg = null;
  let busy = false;
  let isActiveView = false;
  let showPointsLogs = false;
  let clockOffset = 0;
  const serverNow = () => Date.now() + clockOffset;
  let overviewVersion = 0;
  let shopVersion = 0;
  let loadFailed = false;
  let shopFailed = false;
  let dialog = null;

  const poolLabels = {
    arcaneFish: '奥秘鱼', exoticFish: '奇异鱼', arcaneGuidance: '奥秘指引', arcaneChest: '奥术宝箱',
    giftBox: '遗物碎片礼盒', mythicFish: '神话鱼', furnaceCarbon: '炉岩碳 ×5', relicPack: '遗物 ×100',
  };
  const paths = {
    tide: 'M2 7q2-3 5 0t5 0 5 0 5 0M2 12q2-3 5 0t5 0 5 0 5 0M2 17q2-3 5 0t5 0 5 0 5 0',
    shop: 'M3 9l2-6h14l2 6q0 5-6 2-3 3-6 0-6 3-6-2ZM5 12v9h14v-9M10 21v-6h4v6',
    history: 'M3 4v6h6M3 10a9 9 0 1 1 2 8M12 7v6l3 2',
    refresh: 'M21 3v6h-6M3 21v-6h6M3 10a9 9 0 0 1 17-2M21 14a9 9 0 0 1-17 2',
    trophy: 'M7 3h10v6a5 5 0 1 1-10 0ZM7 5H3q0 7 5 7M17 5h4q0 7-5 7M12 14v6M7 21h10',
    box: 'M2 8h20v5H2ZM4 13v8h16v-8M12 8v13M12 8C0 8 8-4 12 8 16-4 24 8 12 8Z',
    beacon: 'M7 21l2-11h6l2 11M5 21h14M8 10h8V6l-4-3-4 3ZM2 5l3 2-3 2M22 5l-3 2 3 2',
  };
  const icon = key => `<svg class="gt-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${paths[key]}"/></svg>`;
  const fmt = n => Number(n || 0).toLocaleString('zh-CN');
  function fmtGoldShort(n) {
    if (n >= 100_000_000 && n % 1_000_000 === 0) return `${fmt(n / 100_000_000)} 亿`;
    if (n >= 10_000 && n % 100 === 0) return `${fmt(n / 10_000)} 万`;
    return fmt(n);
  }

  const fmtRankReward = (r) => {
    if (!r) return '—';
    const parts = [];
    if (r.lighthouseFreeDraws) parts.push(`灯塔免费抽奖×${r.lighthouseFreeDraws}`);
    if (r.arcaneGuidance) parts.push(`奥秘指引×${r.arcaneGuidance}`);
    if (r.arcaneChest) parts.push(`奥术宝箱×${r.arcaneChest}`);
    if (r.giftBox) parts.push(`遗物碎片礼盒×${r.giftBox}`);
    if (r.furnaceCarbon) parts.push(`炉岩碳×${r.furnaceCarbon}`);
    return parts.length ? parts.join(' + ') : '—';
  };
  const fmtTime = (iso) => (iso ? new Date(iso).toLocaleTimeString('zh-CN', { timeZone: 'Asia/Shanghai' }) : '—');
  const fmtDateTime = (iso) => (iso ? new Date(iso).toLocaleString('zh-CN', { timeZone: 'Asia/Shanghai' }) : '—');
  const fmtCountdown = (iso) => {
    if (!iso) return '--:--';
    const ms = Math.max(0, Date.parse(iso) - serverNow());
    const sec = Math.floor(ms / 1000);
    const h = Math.floor(sec / 3600);
    const m = Math.floor((sec % 3600) / 60);
    const s = sec % 60;
    if (h > 0) return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
    return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  };

  function canEnterBiome(id) {
    return id === 'b_001' || stateData?.player?.unlockedBiomeIds?.includes(id) === true;
  }

  function unlockHint(biome) {
    const round = Number(biome?.requiredReincarnationRound || 0);
    const level = Number(biome?.requiredLevel || 0);
    const requirements = [round && `${round} 转`, level && `${level} 级`].filter(Boolean);
    return requirements.length ? `未解锁 · 需 ${requirements.join(' ')}` : '未解锁';
  }

  // A poll started before payment must not replace its newer balance or contribution.
  async function fetchOverview() {
    const version = ++overviewVersion;
    try {
      const res = await fetch('/api/events/golden-tide', { credentials: 'same-origin', cache: 'no-store' });
      if (!res.ok) throw new Error();
      const data = await res.json();
      if (version !== overviewVersion || busy || dialog?.open) return;
      if (Number.isFinite(Date.parse(data.serverTime))) clockOffset = Date.parse(data.serverTime) - Date.now();
      stateData = data;
      loadFailed = false;
      if (!data.biomes.some(b => b.id === selectedBiomeId)) {
        inputAmount = '';
        const live = data.activeTides?.find(r => r.isEligible && canEnterBiome(r.biomeId));
        const charging = data.chargingRounds?.find(r => canEnterBiome(r.biomeId));
        const current = data.player?.currentBiomeId;
        selectedBiomeId = live?.biomeId || charging?.biomeId || (canEnterBiome(current) ? current : 'b_001');
      }
    } catch {
      if (version !== overviewVersion || dialog?.open) return;
      loadFailed = true;
    }
    renderFloatingPill();
    if (isActiveView) renderPanel();
  }

  async function fetchShop() {
    const version = ++shopVersion;
    try {
      const res = await fetch('/api/events/golden-tide/shop', { credentials: 'same-origin', cache: 'no-store' });
      if (!res.ok) throw new Error();
      const data = await res.json();
      if (version !== shopVersion || busy || dialog?.open) return;
      shopData = data;
      shopFailed = false;
    } catch {
      if (version !== shopVersion || dialog?.open) return;
      shopFailed = true;
    }
    if (isActiveView && view === 'shop') renderPanel();
  }

  async function pay(item, amount) {
    if (busy) return;
    const map = selectedBiomeId;
    if (!item && amountError(amount)) return;
    const url = item ? `/api/events/golden-tide/shop/${encodeURIComponent(item.id)}/redeem`
      : '/api/events/golden-tide/contribute';
    busy = true;
    ++overviewVersion;
    ++shopVersion;
    statusMsg = shopMsg = null;
    renderPanel();
    let refresh = false;
    try {
      const res = await fetch(url, {
        method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(item ? { quantity: 1 } : { biomeId: map, amount }),
      });
      const result = await res.json();
      if (!res.ok) {
        const error = { ok: false, text: result.error?.message || result.message || '操作未完成，请刷新状态。' };
        if (item) shopMsg = error;
        else statusMsg = error;
        refresh = true;
      } else if (item) {
        shopData.points = result.points;
        shopMsg = { ok: true, text: `已兑换 ${result.redeemedName}，消费 ${fmt(result.costPoints)} 积分。` };
        refresh = true;
      } else {
        stateData = { ...result.overview, player: { ...stateData.player, gold: result.goldAfter } };
        const total = stateData.chargingRounds.find(r => r.biomeId === map)?.myContributionGold;
        inputAmount = '';
        statusMsg = { ok: true, text: `已向${result.round.biomeName}投入 ${fmt(amount)} 金币。` +
          (total >= entryGold ? '已获得本场抢钓资格。' : total ? `再投 ${fmt(entryGold - total)} 金币即可入场。` : '') };
      }
    } catch {
      const error = { ok: false, text: '未收到操作结果，请先核对余额和记录，避免重复提交。' };
      if (item) shopMsg = error;
      else statusMsg = error;
      refresh = true;
    } finally {
      busy = false;
      if (refresh) {
        if (item) shopFailed = true;
        else loadFailed = true;
        await Promise.all([fetchOverview(), item && fetchShop()]);
      }
      renderFloatingPill();
      if (isActiveView) renderPanel();
    }
  }

  function renderFloatingPill() {
    let pill = document.getElementById(PILL_ID);
    const active = stateData?.activeTides || [];
    const overcharging = stateData?.overchargingRounds || [];
    const onGoldenTidePage = window.location.pathname.startsWith('/events') && isActiveView;
    if ((!active.length && !overcharging.length) || onGoldenTidePage) {
      if (pill) pill.remove();
      return;
    }
    if (!pill) {
      pill = document.createElement('button');
      pill.id = PILL_ID;
      pill.type = 'button';
      pill.className = 'gt-floating-pill';
      pill.addEventListener('click', () => {
        if (window.location.pathname.startsWith('/events')) {
          openGoldenTideTab();
        } else {
          window.location.href = '/events?event=golden-tide';
        }
      });
      document.body.appendChild(pill);
    }
    let nextText = '';
    if (active.length) {
      const first = active.find(t => t.isEligible && canEnterBiome(t.biomeId)) || active[0];
      nextText = `千金引潮进行中：【${first.biomeName}】T${first.tierLevel || 1} 剩余 ${first.remainingTotal}/${first.initialTotal} · ${fmtCountdown(first.endsAt)} · 查看`;
    } else {
      const ov = overcharging[0];
      nextText = `千金引潮冲档中：【${ov.biomeName}】T${ov.tierLevel || 1} ${ov.tierName || ''} · ${fmtCountdown(ov.overchargeEndsAt)} 后引爆 · 查看`;
    }
    if (pill.textContent !== nextText) pill.textContent = nextText;
  }

  function escapeHtml(s) {
    return String(s ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function selectedRound() {
    const active = stateData.activeTides.find(r => r.biomeId === selectedBiomeId);
    const round = active || stateData.chargingRounds.find(r => r.biomeId === selectedBiomeId);
    const map = stateData.biomes.find(b => b.id === selectedBiomeId);
    const progress = round?.progressGold || 0;
    const cap = stateData.maxTotalGold || 1_000_000_000;
    const left = Math.max(0, cap - progress);
    const mine = round?.myContributionGold || 0;
    const next = stateData.poolTiers?.find(t => t.minGold > progress);
    const tier = stateData.poolTiers?.filter(t => t.minGold <= progress).at(-1);
    const locked = !canEnterBiome(selectedBiomeId);
    const block = busy ? '处理中…' : loadFailed ? '请刷新状态' : !stateData.config.enabled ? '活动已暂停'
      : locked ? '地图未解锁' : active ? '引潮进行中' : !left ? '本场已满' : '';
    return { active, round, map, progress, cap, left, mine, next, tier, locked, block };
  }

  function amountError(amount) {
    const { block, left } = selectedRound();
    if (block) return block;
    if (!/^\d+$/.test(inputAmount) || !Number.isSafeInteger(amount) || amount <= 0) return '请输入正整数金币数量';
    if (amount > left) return `本场还可投入 ${fmt(left)} 金币`;
    if (amount > stateData.player.gold) return `金币不足，还差 ${fmt(amount - stateData.player.gold)}`;
    return '';
  }

  function syncAmount() {
    const root = document.getElementById(ROOT_ID);
    const input = root?.querySelector('#gt-amount-input');
    if (!input) return;
    const amount = Number(inputAmount);
    const error = amountError(amount);
    const { mine, block } = selectedRound();
    const hint = root.querySelector('#gt-estimate');
    input.setAttribute('aria-invalid', String(Boolean(inputAmount && error)));
    root.querySelector('#gt-submit-btn').disabled = !!error;
    root.querySelectorAll('.gt-quick').forEach(btn => btn.setAttribute('aria-pressed', String(amount === Number(btn.dataset.amt))));
    hint.classList.toggle('gt-error', Boolean(inputAmount && error));
    hint.textContent = block || (!inputAmount
      ? (mine >= entryGold ? '已获得抢钓资格，可继续追加。' : `还差 ${fmtGoldShort(entryGold - mine)} 金币获得抢钓资格`)
      : error || `本次 ${fmtGoldShort(amount)} · 余额 ${fmtGoldShort(stateData.player.gold - amount)} · ${mine + amount >= entryGold ? '可抢钓' : `距入场差 ${fmtGoldShort(entryGold - mine - amount)}`}`);
  }

  function showDialog(title, content, onConfirm) {
    if (dialog || busy) return;
    const el = document.createElement('dialog');
    dialog = el;
    el.className = `gt-dialog${onConfirm ? '' : ' gt-wide'}`;
    el.setAttribute('aria-labelledby', 'gt-dialog-title');
    el.innerHTML = `<header class="sacrifice-section-heading"><h2 id="gt-dialog-title">${title}</h2>
      <button type="button" class="secondary-button" data-dismiss aria-label="关闭">×</button></header>
      <div class="gt-dialog-body">${content}</div>
      ${onConfirm ? `<footer><button class="secondary-button" data-dismiss autofocus>取消</button>
        <button class="primary-button" id="gt-confirm">${title}</button></footer>` : ''}`;
    document.body.append(el);
    el.addEventListener('close', () => {
      el.remove();
      dialog = null;
      if (isActiveView && !busy) renderPanel();
    }, { once: true });
    el.addEventListener('click', e => {
      if (e.target.closest('[data-dismiss]')) el.close();
    });
    el.querySelector('#gt-confirm')?.addEventListener('click', () => {
      el.close();
      if (isActiveView && window.location.pathname.startsWith('/events') && document.getElementById(ROOT_ID)) onConfirm();
    }, { once: true });
    el.showModal();
  }

  function confirmPayment(item) {
    const amount = item ? item.costPoints : Number(inputAmount);
    if (item ? !canRedeem(item) : amountError(amount)) return;
    const { map, mine } = selectedRound();
    const balance = item ? shopData.points.balance : stateData.player.gold;
    const unit = item ? '积分' : '金币';
    showDialog(item ? '确认兑换' : '确认撒金', `
      <div class="gt-confirm-name">${escapeHtml(item ? item.name : map.name)}</div>
      <div class="gt-pair">本次使用 <b>${fmt(amount)} ${unit}</b></div>
      <div class="gt-pair">剩余${unit} <b>${fmt(balance - amount)}</b></div>
      ${item ? '' : `<div class="gt-pair">本场累计 <b>${fmt(mine + amount)} 金币</b></div>
        <p class="gt-note">未达开启门槛时，投入将保留至下一场。</p>`}`,
      () => pay(item, amount));
  }

  function renderForm(ctx) {
    const { mine, next, progress, left, block, locked, map } = ctx;
    const available = Math.max(0, Math.min(left, stateData.player.gold));
    const picks = [1, 3, 5, 10, 50].map(n => [n * 1_000_000, `${n * 100} 万`]);
    if (mine && mine < entryGold) picks.push([entryGold - mine, '补足入场']);
    if (next) picks.push([next.minGold - progress, `补至 T${next.level}`]);
    const legacy = stateData.chargingRounds.filter(r => !canEnterBiome(r.biomeId) && r.myContributionGold > 0);
    return `<section class="sacrifice-form">
      <div class="sacrifice-section-heading"><div><span>本场已投 ${fmt(mine)} 金币</span><h2>撒金打窝</h2></div>
        <div class="gt-wallet"><img src="/icons/currency/gold-coin.webp" alt="金币">${fmt(stateData.player.gold)}</div></div>
      ${locked ? `<p class="gt-msg gt-msg-warn">${escapeHtml(map?.name)}${unlockHint(map)}，请选择已解锁地图。</p>` : ''}
      <form id="gt-payment">
        <div class="gt-entry"><span class="sacrifice-quantity-control"><input id="gt-amount-input" type="text" inputmode="numeric" autocomplete="off" aria-label="投入金币"
          aria-describedby="gt-estimate" placeholder="输入金币数量" value="${escapeHtml(inputAmount)}" ${block ? 'disabled' : ''}>
          <button type="button" id="gt-max" data-amt="${available}" aria-label="填入最大可投入金额 ${fmt(available)}" ${block || available < 1 ? 'disabled' : ''}>最大</button></span>
          <button type="submit" class="primary-button" id="gt-submit-btn" disabled>${block || '撒金打窝'}</button></div>
        <div class="gt-picks">${picks.map(([n, name]) => `<button class="secondary-button gt-quick" type="button"
          title="${fmt(n)} 金币" data-amt="${n}" ${block || n > available ? 'disabled' : ''}>${name}</button>`).join('')}</div>
        <div id="gt-estimate" aria-live="polite"></div>
      </form>
      ${notice(statusMsg)}
      ${legacy.map(r => `<div class="gt-msg gt-msg-warn">【${escapeHtml(r.biomeName)}】已投 ${fmt(r.myContributionGold)} 金币，贡献已保留。解锁后可追加或抢钓。</div>`).join('')}
    </section>`;
  }

  const notice = msg => msg ? `<div role="status" class="gt-msg ${msg.ok ? 'gt-msg-ok' : 'gt-msg-err'}">${escapeHtml(msg.text)}</div>` : '';
  const timer = iso => `<b data-gt-countdown="${escapeHtml(iso)}">${fmtCountdown(iso)}</b>`;
  function poolHtml(pool, initial) {
    return `<div class="gt-rewards">${Object.entries(poolLabels).map(([k, label]) =>
      `<div><span>${label}</span><b>${fmt(pool?.[k])}${initial ? ` / ${fmt(initial[k])}` : ''}</b></div>`).join('')}</div>`;
  }
  function renderGuide() {
    const {poolTiers = [],rankRewardsByTier = [],personalTiers = []} = stateData;
    const cur = selectedRound();
    const highlighted = cur.tier?.level || 1;
    return `<p class="gt-note">每天北京时间 12:00、19:00，达标地图分别开启。未达首档则保留进度，同场上限 ${fmtGoldShort(cur.cap)} 金币。累计投入满 100 万，开启后前往对应地图抢钓。</p>
      <h3>档位奖池与排名保底</h3>
      ${poolTiers.map(t => {
        const rank = rankRewardsByTier.find(r => r.tierLevel === t.level);
        return `<details ${t.level === highlighted ? 'open' : ''}>
          <summary>T${t.level} ${escapeHtml(t.name)} · ${fmtGoldShort(t.minGold)} 金币 · ${t.durationMinutes} 分钟</summary>
          ${poolHtml(t.pool)}
          ${rank ? [['第 1 名',rank.rank1],['第 2–3 名',rank.rank23],['第 4–5 名',rank.rank45]].map(([label, reward]) =>
            `<p class="gt-note"><b>${label}</b>　${escapeHtml(fmtRankReward(reward))}</p>`).join('') : ''}
        </details>`;
      }).join('')}
      <h3>个人保底</h3><p class="gt-note">取已达成的最高档，可与排名保底叠加。</p>
      ${personalTiers.map(t => `<div class="gt-line"><strong>${fmtGoldShort(t.minGold)} · ${escapeHtml(t.name)}</strong>
        <p class="gt-note">遗物×${fmt(t.relics)} + 奥秘碎片×${fmt(t.fragments)}${fmtRankReward(t) === '—' ? '' : ` + ${escapeHtml(fmtRankReward(t))}`}</p></div>`).join('')}
      <h3>钓位与抢钓时间</h3>
      <p class="gt-note">奥秘鱼和奥秘指引按钓位分批开放。优势钓位（前 5 名）开场即可抢钓，次级钓位（其余满 300 万）等 5 分钟，普通钓位等 10 分钟。其他奖品从开场起对所有入场玩家开放。</p>`;
  }

  function renderProgress(ctx) {
    const {map, round, next, tier, progress, cap, active, locked} = ctx;
    const {schedule = {}, biomes, activeTides, chargingRounds} = stateData;
    const options = biomes.map(b => {
      const live = activeTides.find(r => r.biomeId === b.id);
      const charging = chargingRounds.find(r => r.biomeId === b.id);
      const disabled = !canEnterBiome(b.id);
      const suffix = b.id === selectedBiomeId ? '' : disabled ? unlockHint(b)
        : live ? '抢钓中' : charging ? `蓄能 ${fmtGoldShort(charging.progressGold)}` : '';
      return `<option value="${escapeHtml(b.id)}" ${b.id === selectedBiomeId ? 'selected' : ''} ${disabled ? 'disabled' : ''}>${escapeHtml(b.name)}${suffix ? `（${suffix}）` : ''}</option>`;
    }).join('');
    const goal = next?.minGold || (tier ? cap : stateData.config.targetGold);
    const left = Math.max(0, goal - progress);
    const percent = Math.min(100, Math.floor(progress * 1000 / goal) / 10);
    const myTier = round?.mySpotLabel || '未入场';
    const myRank = round?.myRank ? `第 ${round.myRank} 名` : '暂无排名';
    const topLocked = active?.myTopPrizeUnlockAt && Date.parse(active.myTopPrizeUnlockAt) > serverNow();
    const liveHint = locked ? '地图尚未解锁，当前无法前往抢钓。' : !active?.isEligible ? '本场未获得抢钓资格，可切换地图参加其他场次。'
      : `请前往${escapeHtml(map.name)}抢钓。奥秘鱼与奥秘指引${topLocked ? `将在 ${timer(active.myTopPrizeUnlockAt)} 后开放` : '已开放'}。`;
    return `<section class="sacrifice-progress">
      <div class="gt-pair gt-tools">
        <select aria-label="选择地图" id="gt-biome-select" ${busy ? 'disabled' : ''}>${options}</select>
        <button type="button" class="secondary-button" id="gt-toggle-guide">奖池与规则</button>
        <button type="button" class="secondary-button" id="gt-refresh-btn" aria-label="刷新状态" title="刷新状态">${icon('refresh')}</button>
      </div>
      <div class="gt-pair gt-stage">
        <strong>${active ? '抢钓中' : tier ? '已达标' : '蓄能中'}${tier ? ` · T${tier.level} ${escapeHtml(tier.name)}` : ''}</strong>
        <span>${active ? '剩余' : '下期开启'} ${timer(active?.endsAt || schedule.nextEruptAt)}</span>
      </div>
      <div class="gt-meter"><b>${fmt(progress)}</b> <span>${active ? '金币' : `/ ${fmtGoldShort(goal)} 金币`}</span>
        <strong>${active ? `余 ${active.remainingTotal} / ${active.initialTotal} 份` : `${percent}%`}</strong></div>
      <div class="sacrifice-progress-track"><i style="width:${active ? (active.remainingTotal / Math.max(1,active.initialTotal))*100 : percent}%"></i></div>
      <p class="gt-note">${active ? liveHint : left ? `距 T${next?.level || 1} 还差 <b>${fmt(left)}</b> 金币 · ${tier ? '已满足本期开启条件' : '未达标进度保留至下期'}` : '本场已达最高档，等待开启。'}</p>
      <div class="gt-stats">
        <div>我的投入<b>${fmtGoldShort(ctx.mine)}</b></div>
        <div>本场排名<b>${myRank}</b></div>
        <div>我的钓位<b>${locked ? '地图未解锁' : escapeHtml(myTier)}</b></div>
      </div>
      ${active ? poolHtml(active.remainingPool,active.initialPool) : ''}
    </section>`;
  }
  function renderTide() {
    const ctx = selectedRound();
    const live = stateData.activeTides;
    const records = ctx.active ? [['board','撒金榜'],['logs','撒金记录'],['awards','获奖记录']] : [['board','撒金榜'],['logs','撒金记录']];
    if (!ctx.active && recordTab === 'awards') recordTab = 'board';
    return `${live.length ? `<div class="gt-live">${live.map(t => `<button type="button" class="secondary-button" data-live="${escapeHtml(t.biomeId)}"
      aria-pressed="${t.biomeId === selectedBiomeId}" ${busy ? 'disabled' : ''}>${icon('tide')}${escapeHtml(t.biomeName)} · ${canEnterBiome(t.biomeId) ? `剩 ${t.remainingTotal} 份` : '仅查看'}</button>`).join('')}</div>` : ''}
      <div class="sacrifice-layout">
        <div class="sacrifice-main">
          ${renderProgress(ctx)}
          ${ctx.active ? notice(statusMsg) : renderForm(ctx)}
        </div>
        <aside class="sacrifice-today-ranking">
          <div class="sacrifice-section-heading"><div><span>每 15 秒刷新 · ${ctx.round?.contributorCount || 0} 人参与</span>
            <h2>${escapeHtml(ctx.map?.name)} · 本场记录</h2></div>${icon('trophy')}</div>
          ${subtabs(records,recordTab)}
          <div class="gt-list" data-scroll="round-${escapeHtml(selectedBiomeId)}-${recordTab}">${renderRecords(ctx.round,recordTab)}</div>
        </aside>
      </div>`;
  }

  function subtabs(items, current) {
    return `<div class="gt-subtabs">${items.map(([key, label]) => `<button data-list="${key}" aria-pressed="${key === current}">${label}</button>`).join('')}</div>`;
  }
  const empty = text => `<p class="sacrifice-form-state">${text}</p>`;
  function renderRecords(round, tab) {
    const users = round?.leaderboard || round?.contributors || [];
    const logs = round?.contributionLogs || [];
    const claims = round?.claims || [];
    const payouts = round?.guaranteedPayouts || [];
    const name = p => `<b>${escapeHtml(p.nickname)}</b> <small>#${p.publicId}</small>`;
    if (tab === 'board') {
      return users.map((p,i) => `<div class="gt-line ${p.isMe ? 'gt-me' : ''}">
        <div class="gt-pair"><span><i class="gt-rank">${p.rank || i+1}</i>${name(p)}${p.isMe ? ' · 我' : ''}</span><strong>${fmt(p.gold)}</strong></div>
        ${p.spotLabel ? `<p class="gt-note">${escapeHtml(p.spotLabel)}${p.previewSummary ? ` · ${escapeHtml(p.previewSummary)}` : p.gold < entryGold ? ` · 还差 ${fmt(entryGold - p.gold)} 金币入场` : ''}</p>` : ''}
      </div>`).join('') || empty('本场暂无撒金记录');
    }
    if (tab === 'logs') return logs.map(l => `<div class="gt-line"><div class="gt-pair"><span>${name(l)}</span><strong>${fmt(l.amount)} 金币</strong></div><small>${fmtDateTime(l.createdAt)}</small></div>`).join('') || empty('暂无逐笔撒金记录');
    return `<h3>抢钓获奖 · 最近 ${claims.length} 条</h3>
      ${claims.map(c => `<div class="gt-line"><div class="gt-pair"><span>${name(c)}</span><small>${fmtTime(c.claimedAt)}</small></div><p class="gt-note">${escapeHtml(c.rewardLabel)}</p></div>`).join('') || empty('暂无抢钓获奖记录')}
      <h3>开场保底 · ${payouts.length} 人</h3>
      ${payouts.map(p => `<div class="gt-line"><div class="gt-pair"><span>第 ${p.rank} 名 · ${name(p)}</span><strong>${fmt(p.gold)}</strong></div>
        <p class="gt-note">${escapeHtml(p.summary)}</p></div>`).join('') || empty('暂无保底发放记录')}`;
  }

  function renderHistory() {
    const history = stateData.history || [];
    if (!history.length) return empty('暂无已结束的引潮场次');
    const current = history.find(h => h.id === historyId) || history[0];
    historyId = current.id;
    const labels = { depleted:'已抢完', expired:'已结束', admin_reset:'已重置' };
    return `<div class="sacrifice-layout gt-archive">
      <section class="sacrifice-progress">
        <div class="sacrifice-section-heading"><h2>近期场次</h2><strong>${history.length} 场</strong></div>
        <div class="gt-rounds" data-scroll="history">${history.map(h => `
          <button class="gt-line" data-round="${escapeHtml(h.id)}" aria-pressed="${current.id === h.id}">
            <span class="gt-pair"><b>${escapeHtml(h.biomeName)} · T${h.tierLevel || 1}</b><small>${labels[h.endReason] || '已结束'}</small></span>
            <small>${fmtDateTime(h.startedAt)} · 抢钓 ${h.claimedCount}/${h.totalPoolCount}</small>
          </button>`).join('')}</div>
      </section>
      <section class="sacrifice-today-ranking">
        <div class="sacrifice-section-heading"><div><span>${fmtDateTime(current.startedAt)} 至 ${fmtDateTime(current.endedAt)}</span>
          <h2>${escapeHtml(current.biomeName)} · ${fmtGoldShort(current.totalGold)} 金币</h2>
          <p class="gt-note">榜首 ${escapeHtml(current.topContributor?.nickname || '—')} · ${current.contributorCount} 人参与 · 已发 ${current.claimedCount} / ${current.totalPoolCount} 份</p></div></div>
        ${subtabs([['awards','获奖记录'],['board','撒金榜'],['logs','逐笔记录']],historyTab)}
        <div class="gt-list" data-scroll="records">${renderRecords(current, historyTab)}</div>
      </section></div>`;
  }

  function canRedeem(it) {
    return !busy && !shopFailed && shopData.points.balance >= it.costPoints && it.remainingToday !== 0 && it.remainingTotal !== 0;
  }
  function itemIcon(it) {
    const images = {gold:'icons/currency/gold-coin',relics:'icons/currency/relic',fragments:'icons/currency/arcane-fragment',
      furnace_carbon:'items/furnace-carbon',arcane_guidance:'items/arcane-guidance',relic_fragment_gift_box:'items/relic-fragment-gift-box'};
    const key = it.rewardId || it.rewardType;
    const src = Object.hasOwn(images, key) ? images[key] : null;
    return src ? `<img src="/${src}.webp" alt="">` : icon(it.rewardType === 'lighthouse_draws' ? 'beacon' : 'box');
  }
  function renderShop() {
    if (!shopData) return empty(shopFailed ? '积分商店加载失败，请刷新重试。' : '正在读取积分商店…');
    const {points, rankPoints: rp, items} = shopData;
    const logs = points.logs || [];
    return `<section class="sacrifice-form gt-store">
      <div class="sacrifice-section-heading"><div><span>可用千金积分</span><h2>${fmt(points.balance)} 积分</h2></div>
        <button class="secondary-button" id="gt-toggle-pts-logs" aria-expanded="${showPointsLogs}">${showPointsLogs ? '返回兑换' : '积分流水'}</button></div>
      <p class="gt-note">累计获得 ${fmt(points.totalEarned)} · 已使用 ${fmt(points.totalSpent)}</p>
      ${rp ? `<p class="gt-note">开场按排名发积分，累计撒金须满 100 万。第 1–5 名依次为 ${[rp.rank1,rp.rank2,rp.rank3,rp.rank4,rp.rank5].join(' / ')} 分，第 6–10 名 ${rp.top10} 分，其他入场玩家 ${rp.participation} 分。</p>` : ''}
      ${notice(shopMsg)}
      ${showPointsLogs ? `<div class="gt-list" data-scroll="points">${logs.map(l =>
        `<div class="gt-line"><div class="gt-pair"><b>${escapeHtml(l.note)}</b><strong>${l.delta >= 0 ? '+' : ''}${fmt(l.delta)}</strong></div><small>${fmtDateTime(l.at)} · 余额 ${fmt(l.balanceAfter)}</small></div>`).join('') || empty('暂无积分流水')}</div>` :
        `<div class="gt-catalog">${items.map(it => {
          const label = it.remainingToday === 0 ? '今日已兑完' : it.remainingTotal === 0 ? '已达上限' : it.costPoints > points.balance ? '积分不足' : '兑换';
          const limits = [it.dailyLimit != null && `今日剩 ${it.remainingToday}/${it.dailyLimit}`, it.totalLimit != null && `总剩 ${it.remainingTotal}/${it.totalLimit}`].filter(Boolean);
          return `<article>
            <div class="gt-product">${itemIcon(it)}<div><b>${escapeHtml(it.name)}</b><p class="gt-note">${escapeHtml(it.description)}</p></div></div>
            <div class="gt-pair"><div><strong>${fmt(it.costPoints)} 积分</strong><br><small>${limits.join(' · ') || '不限次数'}</small></div>
              <button class="primary-button" data-gt-redeem="${escapeHtml(it.id)}" ${canRedeem(it) ? '' : 'disabled'}>${label}</button></div>
          </article>`;
        }).join('') || empty('暂无可兑换物品')}</div>`}
    </section>`;
  }

  function changeMap(id) {
    if (busy || selectedBiomeId === id) return;
    selectedBiomeId = id;
    inputAmount = '';
    statusMsg = null;
    recordTab = stateData.activeTides.some(t => t.biomeId === id) ? 'awards' : 'board';
    renderPanel();
  }

  function renderPanel() {
    const root = document.getElementById(ROOT_ID);
    if (!root || !isActiveView || dialog?.open) return;
    const saved = new Map([...root.querySelectorAll('[data-scroll]')].map(el => [el.dataset.scroll, el.scrollTop]));
    const focused = document.activeElement;
    const editing = root.contains(focused) && focused.id === 'gt-amount-input';
    const tabs = [['tide','撒金引潮'],['shop','积分商店'],['history','往期记录']];
    const failed = loadFailed || (view === 'shop' && shopFailed);
    root.innerHTML = `<div class="page-heading events-heading">
        <div><span>世界事件</span><h1>千金引潮</h1><p>北京时间 12:00、19:00 开启，撒金满 100 万可抢钓。</p></div>
        <div class="events-view-tabs" role="tablist" aria-label="千金引潮">
          ${tabs.map(([key,title]) => `<button role="tab" data-view="${key}" aria-selected="${key === view}" ${busy ? 'disabled' : ''}>${icon(key)}${title}</button>`).join('')}
        </div>
      </div>
      ${failed ? `<div class="gt-pair gt-msg gt-msg-warn">数据更新失败<button class="secondary-button" data-retry>重新加载</button></div>` : ''}
      ${!stateData ? (failed ? '' : empty('正在读取千金引潮…')) : view === 'shop' ? renderShop() : view === 'history' ? renderHistory() : renderTide()}`;
    root.querySelectorAll('[data-scroll]').forEach(el => { el.scrollTop = saved.get(el.dataset.scroll) || 0; });
    const input = root.querySelector('#gt-amount-input');
    if (input) {
      // Reuse the DOM node and selection when the panel changes.
      if (editing && !input.disabled && focused.value === inputAmount) {
        input.replaceWith(focused);
        focused.focus({preventScroll:true});
      }
      syncAmount();
    }
    root.oninput = e => {
      if (e.target.id !== 'gt-amount-input') return;
      inputAmount = e.target.value.replace(/[,，\s]/g,'');
      e.target.value = inputAmount;
      syncAmount();
    };
    root.onchange = e => {
      if (e.target.id === 'gt-biome-select') changeMap(e.target.value);
    };
    root.onsubmit = e => {
      e.preventDefault();
      if (e.target.id === 'gt-payment') confirmPayment(null);
    };
    root.onclick = e => {
      const btn = e.target.closest('button');
      if (!btn || btn.disabled || busy || dialog) return;
      const d = btn.dataset;
      if (btn.id === 'gt-refresh-btn' || 'retry' in d) {
        fetchOverview();
        if (view === 'shop') fetchShop();
      } else if (d.view) {
        view = d.view;
        renderPanel();
        if (view === 'shop') fetchShop();
        else fetchOverview();
      } else if (d.live) changeMap(d.live);
      else if (d.amt) {
        inputAmount = d.amt;
        root.querySelector('#gt-amount-input').value = inputAmount;
        syncAmount();
      } else if (btn.id === 'gt-toggle-guide') showDialog('奖池与规则', renderGuide());
      else if (d.list) {
        if (view === 'history') historyTab = d.list;
        else recordTab = d.list;
        root.querySelector('.gt-list').scrollTop = 0;
        renderPanel();
      } else if (d.round) {
        historyId = d.round;
        root.querySelector('.gt-list').scrollTop = 0;
        renderPanel();
      } else if (btn.id === 'gt-toggle-pts-logs') {
        showPointsLogs = !showPointsLogs;
        renderPanel();
      } else if (d.gtRedeem) {
        const item = shopData.items.find(it => it.id === d.gtRedeem);
        if (item) confirmPayment(item);
      }
    };
  }

  function setNativeChildrenHidden(eventsPage, hidden) {
    Array.from(eventsPage.children).forEach((child) => {
      if (child.classList?.contains('world-event-tabs') || child.id === ROOT_ID || (!hidden && child.id === 'trophy-fish-root')) return;
      child.style.display = hidden ? 'none' : '';
    });
  }

  function updateGtUrlParams(mutator) {
    try {
      const url = new URL(window.location.href);
      mutator(url.searchParams);
      const next = url.toString();
      if (next !== window.location.href) {
        window.history.replaceState({}, '', next);
      }
    } catch {}
  }

  function openGoldenTideTab() {
    const eventsPage = document.querySelector('.events-page');
    const tabBar = eventsPage?.querySelector('.world-event-tabs');
    if (!eventsPage || !tabBar) return;
    isActiveView = true;
    // Clear conflicting tab=trophy-fish param BEFORE dispatching event so observers never ping-pong
    updateGtUrlParams((params) => {
      if (params.get('tab') === 'trophy-fish') params.delete('tab');
      params.set('event', 'golden-tide');
    });
    window.dispatchEvent(new CustomEvent('reelax:world-event-tab', { detail: { active: 'golden-tide' } }));
    tabBar.querySelectorAll('button[role="tab"]').forEach((btn) => {
      const isOurs = btn.hasAttribute(TAB_ATTR);
      btn.setAttribute('aria-selected', isOurs ? 'true' : 'false');
    });
    setNativeChildrenHidden(eventsPage, true);
    let root = document.getElementById(ROOT_ID);
    if (!root) {
      root = document.createElement('div');
      root.id = ROOT_ID;
      root.className = 'gt-root';
      tabBar.insertAdjacentElement('afterend', root);
    }
    root.style.display = '';
    renderFloatingPill();
    renderPanel();
    fetchOverview();
    if (view === 'shop') fetchShop();
  }

  function closeGoldenTideTab() {
    isActiveView = false;
    dialog?.close();
    updateGtUrlParams((params) => {
      if (params.get('event') === 'golden-tide') params.delete('event');
    });
    const eventsPage = document.querySelector('.events-page');
    if (eventsPage) setNativeChildrenHidden(eventsPage, false);
    const root = document.getElementById(ROOT_ID);
    if (root) root.style.display = 'none';
    renderFloatingPill();
  }

  function ensureEventsTab() {
    if (!window.location.pathname.startsWith('/events')) {
      if (isActiveView) isActiveView = false;
      return;
    }
    const eventsPage = document.querySelector('.events-page');
    const tabBar = eventsPage?.querySelector('.world-event-tabs');
    if (!eventsPage || !tabBar) {
      if (isActiveView) isActiveView = false;
      return;
    }
    if (!tabBar.querySelector(`button[${TAB_ATTR}]`)) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.setAttribute('role', 'tab');
      btn.setAttribute('aria-selected', 'false');
      btn.setAttribute(TAB_ATTR, 'true');
      btn.innerHTML = '<svg xmlns="http://www.w3.org/2000/svg" width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="8" cy="8" r="6"/><path d="M18.09 10.37A6 6 0 1 1 10.34 18"/><path d="M7 6h1v4"/><path d="m16.71 13.88.7.71-2.82 2.82"/></svg>千金引潮';
      btn.addEventListener('click', (e) => {
        e.preventDefault();
        e.stopPropagation();
        openGoldenTideTab();
      });
      tabBar.appendChild(btn);

      // Restore native tabs when user clicks 奥术献祭 or 渊潮围猎 (skip trophy-fish plugin tab)
      tabBar.querySelectorAll(`button[role="tab"]:not([${TAB_ATTR}]):not([data-trophy-fish-tab])`).forEach((nativeBtn) => {
        if (nativeBtn.dataset.gtBound) return;
        nativeBtn.dataset.gtBound = '1';
        nativeBtn.addEventListener('click', () => {
          closeGoldenTideTab();
        });
      });
    }

    if (!isActiveView && new URLSearchParams(window.location.search).get('event') === 'golden-tide') {
      openGoldenTideTab();
    }
  }

  const RN_SEEN_KEY = 'reelax:seen-release-notice';
  const RN_DISMISSED_KEY = 'reelax:dismissed-release-toast';
  const RN_MODAL_ID = 'rn-release-modal';
  const RN_TOAST_ID = 'rn-update-toast';
  const seenReleaseVersions = new Set();
  const dismissedToastKeys = new Set();
  let initialReleaseVersion = null;
  let initialReleaseUpdatedAt = null;
  let initialReleaseUpdatedAtMs = 0;
  let currentReleaseData = null;
  let pendingRemoteUpdate = false;
  let releaseFetchInFlight = false;

  function parseReleaseTimeMs(value) {
    if (!value) return 0;
    const ms = Date.parse(String(value));
    return Number.isFinite(ms) ? ms : 0;
  }

  function makeReleaseToastKey(data) {
    return `${String(data?.version || '')}:${String(data?.updatedAt || '')}`;
  }

  function isNoticeSeen(version) {
    const ver = String(version || '').trim();
    if (!ver) return true;
    if (seenReleaseVersions.has(ver)) return true;
    try {
      const stored = window.localStorage.getItem(RN_SEEN_KEY) || '';
      if (stored === ver) {
        seenReleaseVersions.add(ver);
        return true;
      }
    } catch {
      // ignore storage errors (private mode / webview restrictions)
    }
    return false;
  }

  function markNoticeSeen(version) {
    const ver = String(version || '').trim();
    if (!ver) return;
    seenReleaseVersions.add(ver);
    try { window.localStorage.setItem(RN_SEEN_KEY, ver); } catch {}
  }

  function isToastDismissed(key) {
    if (!key) return true;
    if (dismissedToastKeys.has(key)) return true;
    try {
      const stored = window.localStorage.getItem(RN_DISMISSED_KEY) || '';
      if (stored === key) {
        dismissedToastKeys.add(key);
        return true;
      }
    } catch {
      // ignore storage errors
    }
    return false;
  }

  function markToastDismissed(key) {
    if (!key) return;
    dismissedToastKeys.add(key);
    try { window.localStorage.setItem(RN_DISMISSED_KEY, key); } catch {}
  }

  function isAuthPathname() {
    return /^\/(login|register|forgot-password|reset-password)/i.test(window.location.pathname);
  }

  function shouldShowReleaseNoticeModal(data) {
    if (!data || !data.popupEnabled || !data.version) return false;
    if (pendingRemoteUpdate) return false;
    if (isAuthPathname()) return false;
    if (document.getElementById(RN_MODAL_ID)) return false;
    return !isNoticeSeen(data.version);
  }

  window.addEventListener('storage', (e) => {
    if (e.key === RN_SEEN_KEY && e.newValue) {
      seenReleaseVersions.add(e.newValue);
      const modal = document.getElementById(RN_MODAL_ID);
      if (modal && modal.getAttribute('data-rn-mode') === 'notice' && modal.getAttribute('data-rn-ver') === e.newValue) {
        modal.remove();
      }
    } else if (e.key === RN_DISMISSED_KEY && e.newValue) {
      dismissedToastKeys.add(e.newValue);
      const toast = document.getElementById(RN_TOAST_ID);
      if (toast && toast.getAttribute('data-rn-key') === e.newValue) {
        toast.remove();
      }
    }
  });

  let ensureScheduled = false;
  function scheduleEnsureEventsTab() {
    if (ensureScheduled) return;
    ensureScheduled = true;
    window.requestAnimationFrame(() => {
      ensureScheduled = false;
      if (window.location.pathname.startsWith('/events')) {
        ensureEventsTab();
      } else if (isActiveView) {
        isActiveView = false;
      }
      if (!isActiveView) dialog?.close();
      if (rpState?.active && !rpDismissed && !document.getElementById(RP_PILL_ID)) {
        renderRedPacketPill();
      }
      if (currentReleaseData?.version) {
        syncDisplayedAppVersion(currentReleaseData.version);
      }
      if (shouldShowReleaseNoticeModal(currentReleaseData)) {
        showReleaseModal(currentReleaseData, false);
      }
    });
  }

  const rootTarget = document.getElementById('root') || document.body;
  const observer = new MutationObserver((records) => {
    for (const r of records) {
      const node = r.target;
      if (
        node instanceof Element
        && (
          node.closest(`#${ROOT_ID}`)
          || node.closest('#trophy-fish-root')
          || node.closest('#trophy-weekly-root')
        )
      ) {
        continue;
      }
      scheduleEnsureEventsTab();
      return;
    }
  });
  observer.observe(rootTarget, { childList: true, subtree: true });
  window.addEventListener('popstate', scheduleEnsureEventsTab);
  window.addEventListener('reelax:world-event-tab', (e) => {
    if (e.detail?.active !== 'golden-tide' && isActiveView) {
      isActiveView = false;
      const root = document.getElementById(ROOT_ID);
      if (root) root.style.display = 'none';
    }
  });

  function editingTide() {
    return document.activeElement?.id === 'gt-amount-input' || document.activeElement?.id === 'gt-biome-select';
  }

  let pollTicks = 0;
  let nextExpiryCheck = 0;
  window.setInterval(() => {
    if (document.visibilityState !== 'visible') return;
    pollTicks += 1;
    // Active Golden Tide tab: refresh every 15s; other pages: refresh every 60s
    if ((isActiveView || pollTicks % 4 === 0) && !busy && !dialog && !editingTide()) {
      fetchOverview();
      if (isActiveView && view === 'shop') fetchShop();
    }
    if (pollTicks % 2 === 0) {
      fetchReleaseNotice(false);
    }
    if (pollTicks % 4 === 0) {
      fetchRedPacketStatus();
    }
  }, 15_000);

  // ============ Red Packet Event Banner (活动红包开启提示) ============
  const RP_PILL_ID = 'rp-floating-pill';
  let rpState = null;
  let rpDismissed = false;

  async function fetchRedPacketStatus() {
    try {
      const res = await fetch('/api/events/red-packet', { credentials: 'include' });
      if (!res.ok) return;
      const data = await res.json();
      const wasActive = Boolean(rpState?.active);
      rpState = data;
      // If event just transitioned from inactive -> active, un-dismiss so players see the new start
      if (!wasActive && data?.active) rpDismissed = false;
      renderRedPacketPill();
    } catch {
      // ignore
    }
  }

  function renderRedPacketPill() {
    let el = document.getElementById(RP_PILL_ID);
    const active = Boolean(rpState?.active) && (!rpState?.config?.endsAt || Date.parse(rpState.config.endsAt) > Date.now());
    if (!active || rpDismissed) {
      if (el) el.remove();
      return;
    }
    const host = document.querySelector('.page-scroll-body') || document.querySelector('.main-content');
    if (!host) return;
    if (!el) {
      el = document.createElement('section');
      el.id = RP_PILL_ID;
      el.className = 'rp-top-banner';
      el.setAttribute('role', 'status');
      el.setAttribute('aria-label', '活动红包掉落提示');
      host.prepend(el);
    } else if (el.parentElement !== host) {
      host.prepend(el);
    }

    const ratePct = Math.round(Number(rpState?.config?.dropRatePerCast ?? 0.01) * 10000) / 100;
    const endsAt = rpState?.config?.endsAt;
    const subText = endsAt
      ? `每次抛竿有 ${ratePct}% 概率钓得活动红包 · 随机开出货币、任意鱼类或稀有道具 · 剩余 ${fmtCountdown(endsAt)}`
      : `每次抛竿有 ${ratePct}% 概率钓得活动红包 · 随机开出金币、遗物、碎片、任意鱼类或稀有道具`;

    const existingSub = el.querySelector('[data-rp-sub]');
    if (existingSub) {
      if (existingSub.textContent !== subText) existingSub.textContent = subText;
      return;
    }

    el.innerHTML = `
      <div class="rp-top-banner-left">
        <img class="rp-top-banner-icon" src="/items/event-red-packet.webp" alt="" aria-hidden="true" />
        <div class="rp-top-banner-body">
          <div class="rp-top-banner-head">
            <span class="rp-top-banner-tag">限时活动</span>
            <strong class="rp-top-banner-title">活动红包掉落进行中</strong>
          </div>
          <span class="rp-top-banner-meta" data-rp-sub="1">${escapeHtml(subText)}</span>
        </div>
      </div>
      <div class="rp-top-banner-actions">
        <button type="button" class="rp-top-banner-btn" data-rp-go="1">前往道具背包</button>
        <button type="button" class="rp-top-banner-close" data-rp-close="1" title="暂时隐藏" aria-label="暂时隐藏">×</button>
      </div>
    `;
    el.querySelector('[data-rp-go]')?.addEventListener('click', () => {
      window.location.href = '/inventory?tab=items';
    });
    el.querySelector('[data-rp-close]')?.addEventListener('click', (e) => {
      e.stopPropagation();
      rpDismissed = true;
      el.remove();
    });
  }

  window.setInterval(() => {
    if (stateData?.activeTides?.length || stateData?.schedule?.nextEruptAt) {
      renderFloatingPill();
      if (isActiveView) {
        const root = document.getElementById(ROOT_ID);
        let anyExpired = false;
        root?.querySelectorAll('[data-gt-countdown]').forEach((el) => {
          const iso = el.getAttribute('data-gt-countdown');
          el.textContent = fmtCountdown(iso);
          if (iso && Date.parse(iso) <= serverNow()) anyExpired = true;
        });
        if (anyExpired && !busy && !dialog && !editingTide() && Date.now() > nextExpiryCheck) {
          nextExpiryCheck = Date.now() + 15_000;
          fetchOverview();
        }
      }
    }
    if (rpState?.active && !rpDismissed) {
      renderRedPacketPill();
    }
  }, 1_000);

  ensureEventsTab();
  fetchOverview();
  fetchRedPacketStatus();
  fetchReleaseNotice(true);

  // ============ Release Notice Popup & Online Update Prompt ============
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') {
      fetchReleaseNotice(false);
    }
  });

  function renderChangeItemsHtml(changes) {
    if (!Array.isArray(changes) || !changes.length) return '';
    const labels = { feature: '新增', improvement: '优化', fix: '修复' };
    return `<ul class="rn-changes-list">${changes.map((c) => {
      const k = c.kind === 'feature' || c.kind === 'fix' ? c.kind : 'improvement';
      return `<li class="rn-change-item"><span class="rn-kind-tag is-${k}">${labels[k]}</span><span>${escapeHtml(c.description || '')}</span></li>`;
    }).join('')}</ul>`;
  }

  function showReleaseModal(data, isRequiredUpdate) {
    const existing = document.getElementById(RN_MODAL_ID);
    if (existing) {
      if (existing.getAttribute('data-rn-mode') === (isRequiredUpdate ? 'required' : 'notice')
        && existing.getAttribute('data-rn-ver') === String(data.version || '')) {
        return;
      }
      existing.remove();
    }
    const backdrop = document.createElement('div');
    backdrop.id = RN_MODAL_ID;
    backdrop.className = 'rn-modal-backdrop';
    backdrop.setAttribute('role', 'dialog');
    backdrop.setAttribute('aria-modal', 'true');
    backdrop.setAttribute('data-rn-mode', isRequiredUpdate ? 'required' : 'notice');
    backdrop.setAttribute('data-rn-ver', String(data.version || ''));

    const badgeText = isRequiredUpdate ? `必须更新 · v${data.version}` : `v${data.version}`;
    const titleText = isRequiredUpdate ? (data.title || '发现新版本，请刷新页面') : (data.title || '版本更新公告');
    const summaryText = data.summary || (isRequiredUpdate ? '服务器已发布重要更新，请刷新页面加载最新资源后继续游戏。' : '');

    backdrop.innerHTML = `
      <div class="rn-modal ${isRequiredUpdate ? 'is-required' : ''}">
        <div class="rn-modal-head">
          <div>
            <div class="rn-modal-head-meta">
              <span class="rn-ver-badge">${escapeHtml(badgeText)}</span>
              ${data.releasedAt ? `<span class="rn-date-meta">${escapeHtml(data.releasedAt)}</span>` : ''}
            </div>
            <h3 class="rn-modal-title">${escapeHtml(titleText)}</h3>
          </div>
          ${isRequiredUpdate ? '' : '<button type="button" class="rp-top-banner-close" data-rn-close="1" aria-label="关闭">×</button>'}
        </div>
        <div class="rn-modal-body">
          ${summaryText ? `<p class="rn-modal-summary">${escapeHtml(summaryText)}</p>` : ''}
          ${renderChangeItemsHtml(data.changes)}
        </div>
        <div class="rn-modal-foot">
          ${isRequiredUpdate
            ? '<button type="button" class="primary-button" data-rn-reload="1">立即刷新进入新版本</button>'
            : '<button type="button" class="primary-button" data-rn-ack="1">我知道了</button>'}
        </div>
      </div>
    `;
    document.body.appendChild(backdrop);

    if (isRequiredUpdate) {
      backdrop.querySelector('[data-rn-reload]')?.addEventListener('click', () => {
        markToastDismissed(makeReleaseToastKey(data));
        window.location.reload();
      });
    } else {
      const closeAndMarkSeen = () => {
        markNoticeSeen(data.version);
        markToastDismissed(makeReleaseToastKey(data));
        const toast = document.getElementById(RN_TOAST_ID);
        if (toast) toast.remove();
        backdrop.remove();
      };
      backdrop.querySelector('[data-rn-ack]')?.addEventListener('click', closeAndMarkSeen);
      backdrop.querySelector('[data-rn-close]')?.addEventListener('click', closeAndMarkSeen);
      backdrop.addEventListener('click', (e) => {
        if (e.target === backdrop) closeAndMarkSeen();
      });
    }
  }

  function showOptionalUpdateToast(data) {
    const key = makeReleaseToastKey(data);
    if (isToastDismissed(key)) return;
    const modal = document.getElementById(RN_MODAL_ID);
    if (modal && modal.getAttribute('data-rn-ver') === String(data.version || '')) return;
    let el = document.getElementById(RN_TOAST_ID);
    if (el && el.getAttribute('data-rn-key') === key) return;
    if (el) el.remove();

    el = document.createElement('aside');
    el.id = RN_TOAST_ID;
    el.className = 'rn-toast' + (document.getElementById(PILL_ID) ? ' is-stacked' : '');
    el.setAttribute('role', 'status');
    el.setAttribute('data-rn-key', key);
    const previewDesc = data.summary || (Array.isArray(data.changes) && data.changes[0]?.description) || '发现新版本资源，刷新页面即可体验最新内容。';
    el.innerHTML = `
      <div class="rn-toast-head">
        <div class="rn-toast-title">
          <span class="rn-ver-badge">v${escapeHtml(data.version || '')}</span>
          <span>发现新版本</span>
        </div>
        <button type="button" class="rp-top-banner-close" data-rn-dismiss="1" aria-label="稍后">×</button>
      </div>
      <p class="rn-toast-desc">${escapeHtml(previewDesc)}</p>
      <div class="rn-toast-actions">
        <button type="button" class="secondary-button gt-btn-xs" data-rn-dismiss="1">稍后</button>
        <button type="button" class="primary-button gt-btn-xs" data-rn-reload="1">立即刷新</button>
      </div>
    `;
    document.body.appendChild(el);
    el.querySelectorAll('[data-rn-dismiss]').forEach((btn) => {
      btn.addEventListener('click', () => {
        markToastDismissed(key);
        el.remove();
      });
    });
    el.querySelector('[data-rn-reload]')?.addEventListener('click', () => {
      markToastDismissed(key);
      window.location.reload();
    });
  }

  function syncDisplayedAppVersion(version) {
    if (!version) return;
    const label = version.startsWith('v') ? version : `v${version}`;
    const infoNav = document.querySelector('a.nav-item[href="/information"]');
    if (infoNav) {
      const small = infoNav.querySelector('small');
      if (small && small.textContent !== label) small.textContent = label;
      const expectedTitle = `信息，当前版本 ${label}`;
      if (infoNav.getAttribute('title') !== expectedTitle) {
        infoNav.setAttribute('title', expectedTitle);
        infoNav.setAttribute('aria-label', expectedTitle);
      }
    }
  }

  async function fetchReleaseNotice(isInitial) {
    if (releaseFetchInFlight) return;
    releaseFetchInFlight = true;
    try {
      const res = await fetch('/api/meta/frontend-release', { cache: 'no-store', credentials: 'include' });
      if (!res.ok) return;
      const data = await res.json();
      if (!data || typeof data.version !== 'string') return;
      currentReleaseData = data;
      syncDisplayedAppVersion(data.version);

      const remoteUpdatedAt = String(data.updatedAt || '');
      const remoteUpdatedAtMs = parseReleaseTimeMs(remoteUpdatedAt);

      if (initialReleaseVersion === null) {
        initialReleaseVersion = data.version;
        initialReleaseUpdatedAt = remoteUpdatedAt;
        initialReleaseUpdatedAtMs = remoteUpdatedAtMs;
      }

      // 1. Online update prompt when server version changes or updatedAt strictly advances
      const versionChanged = data.version !== initialReleaseVersion;
      const updatedAtAdvanced = remoteUpdatedAtMs > 0
        ? (initialReleaseUpdatedAtMs > 0 ? remoteUpdatedAtMs > initialReleaseUpdatedAtMs : true)
        : (initialReleaseUpdatedAt !== null && remoteUpdatedAt !== '' && remoteUpdatedAt !== initialReleaseUpdatedAt);
      const hasRemoteChange = versionChanged || updatedAtAdvanced;

      if (!isInitial && hasRemoteChange) {
        if (data.updatePolicy === 'required') {
          pendingRemoteUpdate = true;
          const toast = document.getElementById(RN_TOAST_ID);
          if (toast) toast.remove();
          showReleaseModal(data, true);
          return;
        }
        if (data.updatePolicy === 'optional') {
          pendingRemoteUpdate = true;
          showOptionalUpdateToast(data);
          return;
        }
      }

      // 2. Post-login update announcement popup (once per version per browser, with in-memory fallback)
      if (shouldShowReleaseNoticeModal(data)) {
        showReleaseModal(data, false);
      }
    } catch {
      // ignore
    } finally {
      releaseFetchInFlight = false;
    }
  }
})();
