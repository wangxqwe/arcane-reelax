(function () {
  if (window.__REELAX_CHRISTMAS_LOADED__) return;
  window.__REELAX_CHRISTMAS_LOADED__ = true;

  const CARD_ID = 'xmas-fishing-card';
  const MODAL_ID = 'xmas-modal-backdrop';
  const SNOW_ID = 'xmas-snow-layer';
  const SNOW_PREF_KEY = 'reelax_xmas_snow_enabled';

  const state = {
    overview: null,
    fetchedAt: 0,
    loading: false,
    modalOpen: false,
    activeTab: 'tree',
    treeView: 'global',
    lastWish: null,
    busy: false,
    toast: null,
    toastKind: 'info',
    lastStockingDrops: null,
    snowEnabled: loadSnowPref(),
  };

  function loadSnowPref() {
    try {
      const v = localStorage.getItem(SNOW_PREF_KEY);
      return v === null ? !window.matchMedia('(prefers-reduced-motion: reduce)').matches : v === '1';
    } catch {
      return true;
    }
  }

  function saveSnowPref(on) {
    state.snowEnabled = on;
    try {
      localStorage.setItem(SNOW_PREF_KEY, on ? '1' : '0');
    } catch {
      // ignore storage errors
    }
    syncSnowLayer();
    renderCard();
    if (state.modalOpen) renderModal();
  }

  function esc(str) {
    return String(str ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function fmtNum(n) {
    return Number(n || 0).toLocaleString('zh-CN');
  }

  function fmtCountdown(iso) {
    const ms = Math.max(0, Date.parse(iso || '') - Date.now());
    const sec = Math.floor(ms / 1000);
    const d = Math.floor(sec / 86400);
    const h = Math.floor((sec % 86400) / 3600);
    const m = Math.floor((sec % 3600) / 60);
    if (d > 0) return `${d}天 ${h}时 ${m}分`;
    return `${h}时 ${m}分`;
  }

  function setToast(kind, msg) {
    state.toastKind = kind;
    state.toast = msg;
    if (state.modalOpen) renderModal();
    renderCard();
    if (msg) {
      window.setTimeout(() => {
        if (state.toast === msg) {
          state.toast = null;
          if (state.modalOpen) renderModal();
        }
      }, 5000);
    }
  }

  async function apiJson(url, options) {
    const res = await fetch(url, {
      credentials: 'include',
      headers: { 'Content-Type': 'application/json', ...(options?.headers || {}) },
      ...options,
    });
    const text = await res.text();
    let data = null;
    try {
      data = text ? JSON.parse(text) : null;
    } catch {
      data = null;
    }
    if (!res.ok) {
      const msg = data?.error?.message || data?.message || `请求失败 (${res.status})`;
      throw new Error(msg);
    }
    return data;
  }

  async function fetchOverview(force) {
    if (state.loading || state.busy) return;
    const previous = state.overview;
    if (!force && state.overview && Date.now() - state.fetchedAt < 30_000) return;
    state.loading = true;
    try {
      const data = await apiJson('/api/events/christmas/state', { method: 'GET' });
      if (previous !== state.overview || state.busy) return;
      state.overview = data;
      state.fetchedAt = Date.now();
    } catch {
      // unauthenticated or transient
    } finally {
      state.loading = false;
      syncSnowLayer();
      renderCard();
      if (state.modalOpen) renderModal();
    }
  }

  function refreshFishingState() {
    if (typeof window.__REELAX_REFRESH_FISHING_STATE__ === 'function') {
      try {
        window.__REELAX_REFRESH_FISHING_STATE__();
      } catch {
        // ignore
      }
    }
  }

  async function runAction(url, body, onSuccess) {
    if (state.busy) return;
    state.busy = true;
    let failed = false;
    if (state.modalOpen) renderModal();
    try {
      const res = await apiJson(url, {
        method: 'POST',
        body: JSON.stringify(body || {}),
      });
      if (res?.overview) {
        state.overview = res.overview;
        state.fetchedAt = Date.now();
      }
      if (onSuccess) onSuccess(res);
      refreshFishingState();
    } catch (err) {
      failed = true;
      setToast('error', err.message || '操作失败');
    } finally {
      state.busy = false;
      if (failed) void fetchOverview(true);
      renderCard();
      if (state.modalOpen) renderModal();
    }
  }

  function syncSnowLayer() {
    const ov = state.overview;
    const shouldShow =
      ov &&
      (ov.phase === 'preview' || ov.phase === 'active' || ov.phase === 'grace') &&
      state.snowEnabled;
    let layer = document.getElementById(SNOW_ID);
    if (!shouldShow) {
      if (layer) layer.remove();
      return;
    }
    if (layer) return;
    layer = document.createElement('div');
    layer.id = SNOW_ID;
    layer.className = 'xmas-snow-layer';
    layer.setAttribute('aria-hidden', 'true');
    // Stagger the entire fall cycle so the first frame already covers the viewport.
    // CSS limits the number of animated flakes per screen size, including after rotation.
    let html = '';
    for (let i = 0; i < 96; i += 1) {
      const near = i % 6 === 0;
      const crystal = near || i % 3 === 1;
      const left = (2 + ((i * 61.803 + 7) % 96)).toFixed(2);
      const phase = (0.37 + i * 0.754877666) % 1;
      const seconds = (near ? 8 : crystal ? 11 : 14) + (i * 7 % 13) * 0.48;
      const size = (near ? 22 : crystal ? 13 : 4) + (i * 3 % (crystal ? 7 : 4));
      const drift = (i % 4 < 2 ? 1 : -1) * (12 + (i * 11 % 27));
      const turn = drift > 0 ? 300 : -240;
      const style = `left:${left}%;--size:${size}px;--drift:${drift}px;--turn:${turn}deg;animation-duration:${seconds}s;animation-delay:-${(phase * seconds).toFixed(2)}s`;
      html += `<span class="xmas-flake ${crystal ? 'winter-crystal' : 'winter-powder'}" style="${style}"></span>`;
    }
    layer.innerHTML = html;
    document.body.appendChild(layer);
  }

  const symbols = {
    wish: '<path d="M10 3 7 11 1 13 7 15 10 22 13 15 19 13 13 11ZM19 2v6m-3-3h6"/>',
    kings: '<path d="m3 6 5 4 4-7 4 7 5-4-2 11H5ZM6 21h12"/>',
    tree: '<path d="M12 2 5 11h3l-5 7h18l-5-7h3ZM12 18v4"/>',
    calendar: '<rect x="4" y="5" width="16" height="16" rx="3"/><path d="M8 3v5m8-5v5M4 11h16M9 16h6"/>',
    collection: '<path d="M3 12q8-11 15-1l4-4v10l-4-4Q11 23 3 12ZM9 7q4 5 0 10M6 12h.5"/>',
    shop: '<path d="M4 11v10h16V11M2 10l3-7h14l3 7q-1 4-5 1-5 3-10 0-4 3-5-1Zm8 11v-6h4v6"/>',
    snow: '<path d="M12 2v20M3 7l18 10M3 17 21 7M9 4l3 3 3-3M9 20l3-3 3 3M3 10l4-1-1-4m12 0-1 4 4 1M3 14l4 1-1 4m12 0-1-4 4-1"/>',
    gift: '<rect x="3" y="8" width="18" height="5" rx="1"/><path d="M5 13v8h14v-8M12 8v13M12 8C0 8 8-4 12 8 16-4 24 8 12 8Z"/>',
    bell: '<path d="M6 10a6 6 0 0 1 12 0c0 6 3 6 3 8H3c0-2 3-2 3-8ZM10 21h4M12 2v2"/>',
  };
  function icon(key) {
    return `<svg class="winter-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" stroke-linecap="round" aria-hidden="true">${symbols[key]}</svg>`;
  }
  function snowToggle() {
    return `<button type="button" class="winter-toggle" data-xmas-toggle-snow="1" aria-pressed="${state.snowEnabled}" aria-label="${state.snowEnabled ? '关闭' : '开启'}飘雪">${icon('snow')}飘雪</button>`;
  }
  function phaseInfo(ov) {
    if (ov.phase === 'preview') return '距开启 ' + fmtCountdown(ov.config.startsAt);
    if (ov.phase === 'grace') return '兑奖剩余 ' + fmtCountdown(ov.config.redeemEndsAt);
    return '活动剩余 ' + fmtCountdown(ov.config.endsAt);
  }
  // Refresh text in place so reading a long reward list never resets its scroll position.
  setInterval(() => {
    const ov = state.overview;
    if (!ov || document.hidden || !['preview', 'active', 'grace'].includes(ov.phase)) return;
    const until = ov.phase === 'preview' ? ov.config.startsAt : ov.phase === 'active' ? ov.config.endsAt : ov.config.redeemEndsAt;
    const blessing = ov.tree.blessing;
    if (Date.now() >= Date.parse(until) || (blessing && Date.now() >= Date.parse(blessing.endsAt))) {
      if (!state.busy) void fetchOverview(false);
      return;
    }
    document.querySelectorAll('.winter-clock').forEach(el => { el.textContent = phaseInfo(ov); });
    const timer = document.querySelector('.winter-blessing-clock');
    if (timer && blessing) timer.textContent = fmtCountdown(blessing.endsAt);
  }, 30_000);

  function renderCard() {
    const card = document.getElementById(CARD_ID);
    if (!card) return;
    const ov = state.overview;
    if (!ov || ov.phase === 'hidden' || ov.phase === 'ended') {
      card.style.display = 'none';
      return;
    }
    card.style.display = '';
    const p = ov.player;
    const sub = ov.phase === 'preview' ? '共筑圣诞树 · 拆礼袜 · 收集限定鱼'
      : ov.phase === 'grace' ? `雪屋积分 ${fmtNum(p.snowPoints)} · 礼袜 ${fmtNum(p.stockings)}`
      : `圣诞树 ${ov.tree.currentStage} 阶 · 铃铛 ${fmtNum(p.bells)} · 礼袜 ${fmtNum(p.stockings)}`;
    card.innerHTML = `
      <div class="winter-scene xmas-card-inner">
        <div class="winter-kicker">圣诞冬潮祭　·　<span class="winter-clock">${esc(phaseInfo(ov))}</span></div>
        <strong class="winter-title">星雪极光夜</strong>
        <div class="xmas-card-sub">${sub}</div>
        <div class="xmas-card-actions">
          <button type="button" class="primary-button winter-btn" data-xmas-open="tree">${ov.phase === 'preview' ? '预览活动' : '进入会场'}<span aria-hidden="true">→</span></button>
          ${snowToggle()}
          ${ov.hasRedDot ? '<span class="xmas-red-dot">可领取</span>' : ''}
        </div>
      </div>`;
  }

  function renderTreeTab(ov) {
    const { tree, player: p } = ov;
    const pct = Math.min(100, tree.totalBells / Math.max(1, tree.maxTargetBells) * 100);
    const isActive = ov.phase === 'active';
    const next = tree.stages.find(st => !st.unlocked);
    const target = next?.requiredBells ?? tree.nextRepeatBlessingAt;
    const hint = ov.phase === 'grace' ? '最终装点进度' : target ? `还差 <b>${fmtNum(target - tree.totalBells)}</b> 枚${next ? '点亮下一阶' : '续时 6 小时'}` : '已点亮全部阶段';
    const blessingBox = tree.blessing ? `
      <div class="winter-blessing">${icon('snow')}<div><strong>${esc(tree.blessing.blessingName)} · 剩余 <span class="winter-blessing-clock">${esc(fmtCountdown(tree.blessing.endsAt))}</span></strong>
      <div>${esc(tree.blessing.blessingDesc)} · 圣诞限定鱼概率翻倍</div></div></div>` : '';

    const quickAmounts = [10, 50, 200];
    const donateAll = p.bells >= 10 ? Math.min(100_000, p.bells) : 0;

    const stagesHtml = tree.stages
      .map((st) => {
        const statusCls = st.claimed ? 'is-claimed' : st.canClaim ? 'is-ready' : st.unlocked ? 'is-unlocked' : '';
        let btnHtml = '';
        if (st.claimed) {
          btnHtml = `<span class="xmas-tag-done">已领取</span>`;
        } else if (st.canClaim) {
          btnHtml = `<button type="button" class="primary-button winter-btn" data-xmas-claim-stage="${st.stage}" ${state.busy ? 'disabled' : ''}>领取宝箱</button>`;
        } else if (st.unlocked && p.bellsDonated <= 0) {
          btnHtml = `<span class="xmas-tag-lock">${ov.phase === 'grace' ? '未参与装点' : '装点 1 次可领'}</span>`;
        } else {
          btnHtml = `<span class="xmas-tag-lock">${fmtNum(st.requiredBells)} 铃铛</span>`;
        }
        return `
          <div class="xmas-stage-card ${statusCls}">
            <div class="xmas-stage-head">
              <strong><span class="winter-step">${st.stage}</span>${esc(st.name)}</strong>
              ${btnHtml}
            </div>
            <div class="xmas-stage-bless">${icon('snow')}${esc(st.blessingDesc)}</div>
            <div class="xmas-stage-reward">${icon('gift')}${esc(st.rewardText)}</div>
          </div>
        `;
      })
      .join('');

    return `
      ${blessingBox}
      <section class="winter-tree">
        <div class="winter-pair"><strong>${icon('tree')} 全服共筑圣诞树</strong><span>已点亮 ${tree.currentStage} / ${tree.maxStage} 阶</span></div>
        <div class="winter-meter"><b>${fmtNum(tree.totalBells)}</b> / ${fmtNum(tree.maxTargetBells)} 枚铃铛</div>
        <div class="xmas-progress" role="progressbar" aria-label="圣诞树进度" aria-valuenow="${Math.floor(pct)}" aria-valuemin="0" aria-valuemax="100"><div class="xmas-progress-fill" style="width:${pct}%"></div></div>
        <div class="winter-pair xmas-muted"><span>${hint}</span><span>${Math.floor(pct)}%</span></div>
        <div class="winter-wallet">
          <span>我的铃铛<b>${fmtNum(p.bells)}</b></span><span>今日掉落<b>${p.dailyBellsDropped} / ${p.dailyBellCap}</b></span><span>累计装点<b>${fmtNum(p.bellsDonated)}</b></span>
        </div>
        ${isActive ? `<div class="xmas-donate-btns">
          ${quickAmounts.map(amt => `<button type="button" class="secondary-button winter-btn" data-xmas-decorate="${amt}" ${state.busy || p.bells < amt ? 'disabled' : ''}>${icon('bell')}${amt}</button>`).join('')}
          <button type="button" class="primary-button winter-btn" data-xmas-decorate="${donateAll}" ${state.busy || donateAll < 10 ? 'disabled' : ''}>${p.bells > 100000 ? '挂 10 万' : '全部挂上'}</button>
        </div>` : ''}
        <div class="winter-note">${ov.phase === 'grace' ? '装点已结束，还可以领取已解锁的奖励。' : (isActive ? '每次至少挂 10 枚铃铛。' : '活动开启后可挂铃铛。') + '每挂 1 枚可得 1 雪屋积分，另有遗物或炉岩碳回馈。'}</div>
      </section>
      <h3 class="winter-heading">${icon('gift')}阶段祝福与共建宝箱</h3>
      <div class="xmas-stage-grid">${stagesHtml}</div>
    `;
  }

  function renderCalendarTab(ov) {
    const cal = ov.calendar;
    const p = ov.player;
    const canAct = ov.phase === 'active' || ov.phase === 'grace';

    const daysHtml = cal.days
      .map((d) => {
        const cls = [
          'xmas-day-card',
          d.isGolden ? 'is-golden' : '',
          d.isToday ? 'is-today' : '',
          d.claimed ? 'is-claimed' : '',
        ].join(' ');
        let footer = '';
        if (d.claimed) {
          footer = `<span class="xmas-tag-done">已拆开</span>`;
        } else if (d.canClaim) {
          footer = `<button type="button" class="primary-button winter-btn" data-xmas-cal-claim="${esc(d.date)}" ${state.busy ? 'disabled' : ''}>拆开礼袜</button>`;
        } else if (d.isPast) {
          footer = `<span class="xmas-tag-lock">已错过</span>`;
        } else {
          footer = `<span class="xmas-tag-lock">未到日期</span>`;
        }
        return `
          <div class="${cls}">
            <div class="xmas-day-head">
              <strong>${esc(d.label)}${d.specialLabel ? ` · ${esc(d.specialLabel)}` : ''}</strong>
              <span>${d.isGolden ? '🌟' : '🧦'}</span>
            </div>
            <div class="xmas-day-reward">${esc(d.rewardText)}</div>
            <div class="xmas-day-foot">${footer}</div>
          </div>
        `;
      })
      .join('');

    const milestonesHtml = cal.milestones
      .map((m) => {
        let btn = '';
        if (m.claimed) btn = `<span class="xmas-tag-done">已领取</span>`;
        else if (m.canClaim) btn = `<button type="button" class="primary-button winter-btn" data-xmas-cal-ms="${m.requiredDays}" ${state.busy ? 'disabled' : ''}>领取</button>`;
        else btn = `<span class="xmas-tag-lock">${cal.claimedCount}/${m.requiredDays} 天</span>`;
        return `
          <div class="xmas-ms-card ${m.claimed ? 'is-claimed' : m.canClaim ? 'is-ready' : ''}">
            <div>
              <strong>${esc(m.title)}</strong>
              <div class="xmas-muted">${esc(m.rewardText)}</div>
            </div>
            ${btn}
          </div>
        `;
      })
      .join('');

    const openAllCount = Math.min(100, p.stockings);
    const recentDropsHtml =
      state.lastStockingDrops && state.lastStockingDrops.length > 0
        ? `<div class="xmas-drops-box">
            <div class="xmas-drops-title">本次开启明细：</div>
            <div class="xmas-drops-list">
              ${state.lastStockingDrops
                .slice(0, 20)
                .map((it) => `<span class="xmas-drop-chip ${it.isJackpot ? 'is-jackpot' : ''}">${esc(it.label)}</span>`)
                .join('')}
            </div>
          </div>`
        : '';

    return `
      <div class="xmas-stocking-panel">
        <div class="xmas-stocking-left">
          <div class="xmas-stocking-title">${icon('gift')} 圣诞礼袜 · 持有 ${fmtNum(p.stockings)} 只</div>
          <div class="xmas-muted">今日钓鱼已掉落 ${p.dailyStockingsDropped}/${p.dailyStockingCap} 只${p.stockingDropBp != null ? ' · 每杆 ' + (p.stockingDropBp / 100) + '%' : ''}</div>
          <div class="xmas-muted">每日上限 12 只，平安夜、圣诞节和元旦 18 只。</div>
          <div class="xmas-muted">${p.stockingGuidanceBp != null ? '普通礼袜 · 奥秘指引 ' + (p.stockingGuidanceBp / 100) + '% · 奇异结晶 ' + (p.stockingExoticBp / 100) + '%' : ''}</div>
        </div>
        <div class="xmas-stocking-btns">
          <button type="button" class="secondary-button winter-btn" data-xmas-open-stocking="1" ${!canAct || state.busy || p.stockings < 1 ? 'disabled' : ''}>开 1 只</button>
          <button type="button" class="secondary-button winter-btn" data-xmas-open-stocking="10" ${!canAct || state.busy || p.stockings < 10 ? 'disabled' : ''}>开 10 只</button>
          <button type="button" class="primary-button winter-btn" data-xmas-open-stocking="${openAllCount}" ${!canAct || state.busy || openAllCount < 1 ? 'disabled' : ''}>${p.stockings > 100 ? '开启' : '全开'}${openAllCount > 0 ? ` (${openAllCount})` : ''}</button>
        </div>
      </div>
      ${recentDropsHtml}
      <div class="xmas-section-label">累计拆袜 · ${cal.claimedCount} 天</div>
      <div class="xmas-ms-grid">${milestonesHtml}</div>
      <div class="xmas-section-label">圣诞日历 · 金色日期可拆超级礼袜</div>
      <div class="xmas-day-grid">${daysHtml}</div>
    `;
  }

  function renderCollectionTab(ov) {
    const col = ov.collection;
    const p = ov.player;
    const canAct = ov.phase === 'active' || ov.phase === 'grace';

    const milestonesHtml = col.milestones
      .map((m) => {
        let btn = '';
        if (m.claimed) btn = `<span class="xmas-tag-done">已领取</span>`;
        else if (m.canClaim) btn = `<button type="button" class="primary-button winter-btn" data-xmas-col-ms="${m.requiredCount}" ${state.busy ? 'disabled' : ''}>领取奖励</button>`;
        else btn = `<span class="xmas-tag-lock">${col.discoveredCount}/${m.requiredCount} 种</span>`;
        return `
          <div class="xmas-ms-card ${m.claimed ? 'is-claimed' : m.canClaim ? 'is-ready' : ''}">
            <div>
              <strong>${esc(m.title)}</strong>
              <div class="xmas-muted">${esc(m.rewardText)}</div>
            </div>
            ${btn}
          </div>
        `;
      })
      .join('');

    const fishHtml = col.fish
      .map((f) => {
        return `
          <div class="xmas-fish-card ${f.discovered ? 'is-discovered' : 'is-locked'}" style="--xmas-fish-accent:${esc(f.accentColor)}">
            <div class="xmas-fish-top">
              <span class="xmas-fish-icon">${esc(f.icon)}</span>
              <div>
                <div class="xmas-fish-name">${esc(f.name)}</div>
                <span class="xmas-fish-rarity">${esc(f.rarityLabel)}限定</span>
              </div>
              <span class="xmas-fish-owned">${f.discovered ? `持有 ${fmtNum(f.ownedCount)}` : '未发现'}</span>
            </div>
            <p class="xmas-fish-desc">${esc(f.description)}</p>
            <div class="xmas-fish-foot">
              <span>累计钓获 ${fmtNum(f.totalCaught)} 条</span>
              <span>兑换价：${f.exchangeBells} 铃铛 / ${f.exchangeEssence} 精粹</span>
            </div>
          </div>
        `;
      })
      .join('');

    return `
      <div class="xmas-col-banner">
        <div>
          <strong>圣诞纪念册 · ${col.discoveredCount} / ${col.totalCount} 种</strong>
          <div class="xmas-muted">常规海图、虚空裂隙均可钓获。${p.fishDropBp != null ? '每杆 ' + (p.fishDropBp / 100) + '%，祝福期间 ' + (p.fishDropBp / 50) + '%' : '祝福期间概率翻倍'}，未收录鱼权重 ×3.5。保底进度 ${p.fishPityCasts} / ${p.fishPityTarget} 杆。</div>
        </div>
        <div class="xmas-col-actions">
          <button type="button" class="secondary-button winter-btn" data-xmas-exchange="bells" ${!canAct || state.busy || !col.fish.some(f => f.ownedCount > 1) ? 'disabled' : ''}>换铃铛 · 各留 1</button>
          <button type="button" class="secondary-button winter-btn" data-xmas-exchange="essence" ${!canAct || state.busy || !col.fish.some(f => f.ownedCount > 1) ? 'disabled' : ''}>换精粹 · 各留 1</button>
        </div>
      </div>
      <div class="xmas-ms-grid">${milestonesHtml}</div>
      <div class="xmas-fish-grid">${fishHtml}</div>
    `;
  }

  function renderShopTab(ov) {
    const p = ov.player;
    const cosmetics = ov.shop.items.filter((i) => i.category === 'cosmetic');
    const supplies = ov.shop.items.filter((i) => i.category === 'supply');

    const renderList = (list) =>
      list
        .map((it) => {
          let btn = '';
          if (it.alreadyOwnedCosmetic) {
            btn = `<span class="xmas-tag-done">已拥有</span>`;
          } else if (it.remaining <= 0) {
            btn = `<span class="xmas-tag-lock">已兑完</span>`;
          } else {
            btn = `<button type="button" class="primary-button winter-btn" data-xmas-buy="${esc(it.id)}" ${!it.canBuy || state.busy ? 'disabled' : ''}>${it.canBuy ? fmtNum(it.cost) + ' 兑换' : ov.phase === 'preview' ? '待开放' : '余额不足'}</button>`;
          }
          const frame = it.rewards?.avatarFrameId;
          const avatar = document.querySelector('.account-button img')?.getAttribute('src') || '/api/avatars/moonfall-scout/image';
          const previewHtml = frame ? `
            <button type="button" class="winter-try" data-frame-preview="${esc(it.name)}" aria-label="试戴${esc(it.name)}">
              <span class="vr-frame-preview" data-avatar-frame="${esc(frame)}"><img src="${esc(avatar)}" alt=""/></span>
              <span>放大试戴</span>
            </button>` : '';
          return `
            <div class="xmas-shop-card ${it.alreadyOwnedCosmetic || it.remaining <= 0 ? 'is-soldout' : ''}">
              ${previewHtml}
              <div class="xmas-shop-head">
                <div style="display:flex;align-items:center;gap:8px">
                  <strong>${esc(it.name.replace('光环边框 · ', ''))}</strong>
                </div>
                <span class="xmas-shop-limit">${it.purchased > it.limit ? '已兑换 ' + it.purchased : '限购 ' + it.purchased + '/' + it.limit}</span>
              </div>
              <div class="xmas-muted">${esc(it.description)}</div>
              <div class="xmas-shop-foot">
                <span class="xmas-shop-price">${it.canBuy ? '积分或铃铛' : fmtNum(it.cost) + ' 积分 / 铃铛'}</span>
                ${btn}
              </div>
            </div>
          `;
        })
        .join('');

    return `
      <div class="xmas-shop-balance">
        <span>雪屋积分 <strong>${fmtNum(p.snowPoints)}</strong></span>
        <span>铃铛 <strong>${fmtNum(p.bells)}</strong></span>
        <span>合计可用 <strong>${fmtNum(p.totalSpendable)}</strong></span>
      </div>
      <div class="xmas-section-label">节日限定外观 · 优先扣雪屋积分</div>
      <div class="xmas-shop-grid">${renderList(cosmetics)}</div>
      <div class="xmas-section-label">成长物资与礼袜补给</div>
      <div class="xmas-shop-grid">${renderList(supplies)}</div>
    `;
  }

  function festivalButton(item, locked) {
    if (item.claimed) return '<span class="xmas-tag-done">已领取</span>';
    if (!item.canClaim) return `<span class="xmas-tag-lock">${locked}</span>`;
    return `<button type="button" class="primary-button winter-btn" data-winter-claim="${esc(item.id)}" ${state.busy ? 'disabled' : ''}>领取</button>`;
  }

  function winterProgress(value, max, label) {
    const pct = Math.min(100, value / max * 100);
    return `<div class="xmas-progress" role="progressbar" aria-label="${label}" aria-valuenow="${Math.floor(pct)}" aria-valuemin="0" aria-valuemax="100"><div class="xmas-progress-fill" style="width:${pct}%"></div></div>`;
  }

  function festivalRows(items, unit) {
    return `<div class="winter-prizes">${items.map(m => {
      const frame = m.rewards.avatarFrameId;
      const avatar = document.querySelector('.account-button img')?.getAttribute('src') || '/api/avatars/moonfall-scout/image';
      return `<div class="winter-prize ${m.canClaim ? 'is-ready' : ''}">
        <div><strong>${fmtNum(m.threshold)} ${unit}</strong>
          <div class="winter-loot">${icon('gift')}${esc(m.rewardText)}</div></div>
        ${festivalButton(m, '未达成')}
        ${frame ? `<button type="button" class="winter-try" data-frame-preview="${esc(m.rewardText)}" aria-label="试戴${esc(m.rewardText)}">
          <span class="vr-frame-preview" data-avatar-frame="${esc(frame)}"><img src="${esc(avatar)}" alt=""></span><span>放大试戴</span></button>` : ''}
      </div>`;
    }).join('')}</div>`;
  }

  function renderTreePanel(ov) {
    if (!ov.festival) return renderTreeTab(ov);
    const rows = ov.festival.contribution;
    const total = ov.player.bellsDonated;
    const next = rows.find(m => m.threshold > total);
    const target = (next || rows[rows.length - 1]).threshold;
    const switcher = `<div class="winter-switch">${[['global', '全服共筑', ov.tree.stages], ['personal', '个人贡献', rows]].map(([id, label, list]) =>
      `<button type="button" data-winter-tree="${id}" aria-pressed="${state.treeView === id}">${label}${list.some(m => m.canClaim) ? '<i class="xmas-tab-dot" aria-label="可领取"></i>' : ''}</button>`).join('')}</div>`;
    if (state.treeView === 'global') return switcher + renderTreeTab(ov);
    return switcher + `<section class="winter-tree">
      <div class="winter-pair"><strong>${icon('bell')}我的装点</strong><span>${next ? '还差 ' + fmtNum(target - total) + ' 枚到下一档' : '已达成全部档位'}</span></div>
      <div class="winter-meter"><b>${fmtNum(total)}</b> / ${fmtNum(target)} 枚铃铛</div>
      ${winterProgress(total, target, '个人贡献')}
      <div class="winter-note">已计入本次活动的历史装点。许愿和兑换不会扣除贡献。</div>
    </section>${festivalRows(rows, '枚铃铛')}`;
  }

  function renderWishTab(ov) {
    const f = ov.festival;
    const points = ov.player.snowPoints;
    const next = f.milestones.find(m => m.threshold > f.wishes);
    const target = (next || f.milestones[f.milestones.length - 1]).threshold;
    const odds = list => list.map(d => `<div class="winter-pair"><span>${esc(d.label)}</span><b>${d.bp / 100}%</b></div>`).join('');
    const active = ov.phase === 'active';
    return `<section class="winter-tree winter-well">
      <div class="winter-pair"><strong>${icon('wish')}极光许愿</strong><span>雪屋积分 <b>${fmtNum(points)}</b></span></div>
      <div class="winter-meter"><b>${fmtNum(f.wishes)}</b> 次许愿 · ${next ? '距下一档还差 ' + (target - f.wishes) + ' 次' : '累计奖励全部达成'}</div>
      ${winterProgress(f.wishes, target, '累计许愿')}
      <div class="winter-note">${!f.canWish ? '圣诞树五阶解锁' + (active ? '，全服还差 ' + fmtNum(ov.tree.maxTargetBells - ov.tree.totalBells) + ' 枚铃铛。' : '。') :
        points < f.cost ? (active ? '积分不足，挂铃铛可获得雪屋积分。' : '积分不足，装点已结束。') :
        '只消耗雪屋积分，与雪屋商店共用余额。'}</div>
      <div class="winter-actions">${[1, 10].map(n => `<button type="button" class="${n === 1 ? 'secondary' : 'primary'}-button winter-btn" data-winter-wish="${n}" ${state.busy || !f.canWish || points < n*f.cost ? 'disabled' : ''}>${n === 1 ? '许愿一次' : '许愿十次'}<small>${fmtNum(n*f.cost)} 积分</small></button>`).join('')}</div>
      ${state.lastWish ? `<div role="status" class="winter-blessing">${icon('gift')}上次许愿获得${esc(state.lastWish)}</div>` : ''}
      <details class="winter-odds"><summary>奖励概率与限量规则</summary>
        ${odds(f.odds)}<p>许愿获得的奥秘指引每人限 1 件，${f.guideWon ? '已获得，概率已转给神话结晶。' : '抽中后概率转给神话结晶，十连内同样生效。'}</p>
        <strong>超级礼袜 · 每只独立开出一项</strong>${odds(f.superOdds)}
      </details></section>
      <h3 class="winter-heading">${icon('gift')}累计许愿奖励</h3>${festivalRows(f.milestones, '次许愿')}`;
  }

  function confirmWish(count) {
    const { festival: f, player } = state.overview;
    if (state.busy || !f?.canWish || player.snowPoints < count*f.cost || document.querySelector('.winter-confirm')) return;
    const dialog = document.createElement('dialog');
    dialog.className = 'winter-confirm';
    dialog.setAttribute('aria-label', '确认极光许愿');
    dialog.innerHTML = `<form method="dialog"><strong>${icon('wish')} 极光许愿 ×${count}</strong>
      <p>消耗 <b>${fmtNum(count*f.cost)}</b> 雪屋积分，剩余 ${fmtNum(player.snowPoints-count*f.cost)} 积分。</p>
      <div class="winter-actions"><button class="secondary-button" value="cancel" autofocus>取消</button>
      <button class="primary-button" value="confirm">确认许愿</button></div></form>`;
    dialog.addEventListener('close', () => {
      dialog.remove();
      if (dialog.returnValue !== 'confirm') return;
      state.lastWish = null;
      void runAction('/api/events/christmas/wish', { count, expectedWishes: f.wishes }, res => {
        state.lastWish = res.rewardText;
      });
    }, { once: true });
    document.body.appendChild(dialog);
    dialog.showModal();
  }

  function kingArt(key) {
    const dragon = key === 'dragon' || key === 'time';
    const whale = key === 'whale';
    const body = dragon ? 'M12 29Q18 11 41 21C66 50 67 13 96 26Q83 27 75 38C58 60 36 24 28 31L18 34Z'
      : whale ? 'M11 30Q17 6 49 16Q74 28 94 26C70 32 52 56 24 43Q11 39 11 30Z'
      : 'M10 30Q28 7 54 18Q76 28 94 27Q78 30 57 41Q30 52 10 30Z';
    return `<svg class="winter-king-art" viewBox="0 0 118 62" aria-hidden="true">
      <defs><linearGradient id="scale-${key}" x2=".15" y2="1"><stop stop-color="#fff"/><stop offset=".5" stop-color="currentColor"/><stop offset="1" stop-color="#275174"/></linearGradient></defs>
      <ellipse cx="57" cy="33" rx="53" ry="17" stroke="currentColor" transform="rotate(-14 57 33)" fill="none" opacity=".55"/>
      ${key === 'time' ? '<g class="winter-burst" stroke-width="2.4" stroke-linecap="round"><path d="M82 12l7-7m-7 16 9 5" stroke="#ff97a9"/><path d="m77 10-1-8m-5 11-9-6" stroke="#ffeb8a"/><path d="m71 19-8 6m22-9 10-1" stroke="#75ffef"/></g>' : ''}
      ${key === 'dragon' ? '<path class="winter-flame" fill="#ff731a" d="M32 24Q54 22 51 8L65 24Q84 22 77 6Q90 13 85 31L59 42Z"/>' : ''}
      <g fill="url(#scale-${key})" stroke="#fff6cb" stroke-width="1.2" stroke-linejoin="round">
        <path d="M88 27Q95 10 113 12L104 25 98 27Q109 31 111 42Q92 40 88 27Z"/>
        <path d="${body}"/><path d="M37 31Q48 33 61 49Q42 47 37 31Z"/>
        ${whale ? '<path d="M32 19 24 6M27 12 17 9M28 14 32 4M40 18 50 4M45 12 43 4M46 11 57 8" stroke="#ffe590" stroke-width="2.6"/>' :
          dragon ? '<path d="M21 23 32 6 33 14 52 9 40 20 49 25 33 24Z"/><path d="M16 32Q3 44 23 47M18 34Q18 40 31 41" fill="none"/>' :
          '<path d="M40 16Q56 4 70 10L60 21ZM37 20Q48 29 37 39" />'}
      </g><circle cx="23" cy="26" r="3" fill="#052453" stroke="#fff"/><circle cx="22" cy="25" r="1" fill="white"/>
      <path class="winter-spark" fill="#fff6c7" d="M73 4l2 7 7 2-7 2-2 7-2-7-7-2 7-2ZM32 41l2 6 6 2-6 2-2 6-2-6-6-2 6-2Z"/>
      ${key === 'time' ? '<circle cx="69" cy="33" r="10" fill="#48347a" stroke="#ffe6a3"/><path d="M69 25v8l6 3" stroke="white" stroke-width="2" fill="none"/>' : ''}
    </svg>`;
  }

  function renderKingTab(ov) {
    const f = ov.festival;
    return `<section class="winter-tree">
      <div class="winter-pair"><strong>${icon('kings')}圣诞鱼王</strong><span>已收集 ${f.kings.filter(k=>k.count).length} / ${f.kings.length}</span></div>
      <div class="winter-meter"><b>${f.kingPity}</b> / ${f.kingTarget} 条限定鱼 · 鱼王保底</div>
      ${winterProgress(f.kingPity, f.kingTarget, '鱼王保底')}
      <div class="winter-note">${ov.phase === 'grace' ? '垂钓已结束，还可领取首钓奖励。' : `每钓到一条圣诞限定鱼，有 ${f.kingChance*100}% 机会额外获得鱼王。最多 ${f.kingTarget} 条必出，保底优先补齐已开放的图鉴。获得鱼王后重新计数。`}</div>
    </section><div class="winter-kings">${f.kings.map(k => `<article class="winter-tree winter-king" data-king="${esc(k.key)}">
      <div class="winter-specimen">${kingArt(k.key)}<div><strong>${esc(k.name)}</strong>
        <div>${k.upcoming ? '跨年限定 · 12 月 31 日开放' : k.count ? '已钓 ' + fmtNum(k.count) + ' 条' : '尚未钓获'}</div>
        ${k.count ? `<div>最重 ${(k.bestGrams / 1000).toFixed(3)} kg</div>` : ''}</div></div>
      <div class="winter-pair"><div class="winter-loot">${icon('gift')}首钓 · ${esc(k.rewardText)}</div>${festivalButton(k, k.upcoming ? '待开放' : '未达成')}</div></article>`).join('')}</div>`;
  }

  function renderModal() {
    let backdrop = document.getElementById(MODAL_ID);
    if (!state.modalOpen) {
      if (backdrop) backdrop.remove();
      return;
    }
    if (!backdrop) {
      backdrop = document.createElement('div');
      backdrop.id = MODAL_ID;
      backdrop.className = 'vr-modal-backdrop xmas-modal-backdrop';
      document.body.appendChild(backdrop);
    }
    const ov = state.overview;
    if (!ov) {
      backdrop.innerHTML = `<div class="vr-modal xmas-modal"><div class="vr-modal-header"><h2>🎄 星雪极光夜 · 圣诞冬潮祭</h2><button type="button" class="vr-close" data-xmas-close="1">✕</button></div><div class="vr-modal-body">加载中...</div></div>`;
      return;
    }

    const previousTab = backdrop.querySelector('.xmas-tab.is-active')?.dataset.xmasTab;
    const modalScroll = previousTab === state.activeTab ? backdrop.querySelector('.xmas-modal')?.scrollTop || 0 : 0;
    const scrollTop = previousTab === state.activeTab ? backdrop.querySelector('.xmas-modal-body')?.scrollTop || 0 : 0;
    const showOdds = !!backdrop.querySelector('.winter-odds[open]');
    const restoreTabFocus = document.activeElement?.classList.contains('xmas-tab');
    const tabs = [
      { id: 'tree', label: '圣诞树', dot: ov.tree.stages.some(s => s.canClaim) || ov.festival?.contribution.some(m => m.canClaim) },
      { id: 'calendar', label: '拆礼袜', dot: ov.calendar.days.some(d => d.canClaim) || ov.calendar.milestones.some(m => m.canClaim) || ov.player.stockings > 0 },
      { id: 'collection', label: '纪念册', dot: ov.collection.milestones.some(m => m.canClaim) },
      ...(ov.festival ? [
        { id: 'wish', label: '许愿', dot: ov.festival.milestones.some(m => m.canClaim) },
        { id: 'kings', label: '鱼王', dot: ov.festival.kings.some(m => m.canClaim) },
      ] : []),
      { id: 'shop', label: '雪屋', dot: false },
    ];
    const date = iso => new Date(iso).toLocaleDateString('zh-CN', { timeZone: 'Asia/Shanghai', month: '2-digit', day: '2-digit' });

    let bodyHtml = '';
    if (state.activeTab === 'tree') bodyHtml = renderTreePanel(ov);
    else if (state.activeTab === 'wish' && ov.festival) bodyHtml = renderWishTab(ov);
    else if (state.activeTab === 'kings' && ov.festival) bodyHtml = renderKingTab(ov);
    else if (state.activeTab === 'calendar') bodyHtml = renderCalendarTab(ov);
    else if (state.activeTab === 'collection') bodyHtml = renderCollectionTab(ov);
    else bodyHtml = renderShopTab(ov);

    backdrop.innerHTML = `
      <div class="vr-modal xmas-modal" role="dialog" aria-modal="true" aria-labelledby="winter-title">
        <header class="winter-scene winter-header">
          <div class="winter-kicker">圣诞冬潮祭　·　${date(ov.config.startsAt)} – ${date(ov.config.endsAt)}</div>
          <h2 id="winter-title" class="winter-title">星雪极光夜</h2>
          <div class="winter-timer winter-clock">${esc(phaseInfo(ov))}</div>
          ${snowToggle()}
          <button type="button" class="vr-close" data-xmas-close="1" aria-label="关闭活动">×</button>
        </header>
        <div class="vr-tabs xmas-tabs" aria-label="活动分区">
          ${tabs.map(t => `<button type="button" class="vr-tab xmas-tab ${state.activeTab === t.id ? 'is-active' : ''}" data-xmas-tab="${t.id}" aria-pressed="${state.activeTab === t.id}">${icon(t.id)}${esc(t.label)}${t.dot ? '<span class="xmas-tab-dot" aria-label="可领取"></span>' : ''}</button>`).join('')}
        </div>
        ${state.toast ? `<div class="vr-toast vr-toast--${esc(state.toastKind)}">${esc(state.toast)}</div>` : ''}
        <div class="vr-modal-body xmas-modal-body">${bodyHtml}</div>
      </div>
    `;
    if (showOdds) backdrop.querySelector('.winter-odds')?.setAttribute('open', '');
    backdrop.querySelector('.xmas-modal').scrollTop = modalScroll;
    backdrop.querySelector('.xmas-modal-body').scrollTop = scrollTop;
    if (restoreTabFocus) backdrop.querySelector('.xmas-tab.is-active').focus({ preventScroll: true });
  }

  function openModal(tab) {
    state.activeTab = tab || state.activeTab || 'tree';
    state.modalOpen = true;
    renderModal();
    void fetchOverview(true);
  }

  function closeModal() {
    state.modalOpen = false;
    state.lastStockingDrops = null;
    state.lastWish = null;
    renderModal();
  }

  document.addEventListener('click', (ev) => {
    const target = ev.target;
    if (!(target instanceof Element)) return;

    if (target.id === MODAL_ID || target.closest('[data-xmas-close]')) {
      closeModal();
      return;
    }

    if (target.closest('[data-xmas-toggle-snow]')) {
      saveSnowPref(!state.snowEnabled);
      return;
    }

    const openBtn = target.closest('[data-xmas-open]');
    if (openBtn) {
      openModal(openBtn.getAttribute('data-xmas-open') || 'tree');
      return;
    }

    const tabBtn = target.closest('[data-xmas-tab]');
    if (tabBtn) {
      state.toast = null;
      state.activeTab = tabBtn.getAttribute('data-xmas-tab') || 'tree';
      renderModal();
      return;
    }

    const treeSwitch = target.closest('[data-winter-tree]');
    if (treeSwitch) {
      state.treeView = treeSwitch.dataset.winterTree;
      renderModal();
      document.querySelector('.xmas-modal-body').scrollTop = 0;
      return;
    }
    const claim = target.closest('[data-winter-claim]');
    if (claim) {
      void runAction('/api/events/christmas/festival/claim', { id: claim.dataset.winterClaim },
        res => setToast('success', '已获得' + res.rewardText));
      return;
    }
    const wish = target.closest('[data-winter-wish]');
    if (wish) {
      confirmWish(Number(wish.dataset.winterWish));
      return;
    }

    const decBtn = target.closest('[data-xmas-decorate]');
    if (decBtn) {
      const amt = Number(decBtn.getAttribute('data-xmas-decorate') || 0);
      if (amt >= 10) {
        void runAction('/api/events/christmas/tree/decorate', { amount: amt }, (res) => {
          const extra = res.triggeredStageName ? ` 🎉 触发全服祝福：${res.triggeredStageName}！` : '';
          setToast('success', `成功挂上 ${fmtNum(res.donatedBells)} 枚铃铛，获得 ${fmtNum(res.snowPointsGained)} 雪屋积分 + ${res.feedbackRewardText}${extra}`);
        });
      }
      return;
    }

    const stageBtn = target.closest('[data-xmas-claim-stage]');
    if (stageBtn) {
      const stage = Number(stageBtn.getAttribute('data-xmas-claim-stage') || 0);
      if (stage >= 1) {
        void runAction('/api/events/christmas/tree/claim-stage', { stage }, (res) => {
          setToast('success', `已领取「${res.stageName}」共建宝箱：${res.rewardText}`);
        });
      }
      return;
    }

    const calBtn = target.closest('[data-xmas-cal-claim]');
    if (calBtn) {
      const date = calBtn.getAttribute('data-xmas-cal-claim') || '';
      void runAction('/api/events/christmas/calendar/claim', { date }, (res) => {
        setToast('success', `已拆开「${res.label}」圣诞袜：${res.rewardText}`);
      });
      return;
    }

    const calMsBtn = target.closest('[data-xmas-cal-ms]');
    if (calMsBtn) {
      const requiredDays = Number(calMsBtn.getAttribute('data-xmas-cal-ms') || 0);
      void runAction('/api/events/christmas/calendar/claim-milestone', { requiredDays }, (res) => {
        setToast('success', `已领取「${res.title}」奖励：${res.rewardText}`);
      });
      return;
    }

    const stockBtn = target.closest('[data-xmas-open-stocking]');
    if (stockBtn) {
      const count = Number(stockBtn.getAttribute('data-xmas-open-stocking') || 1);
      if (count >= 1) {
        void runAction('/api/events/christmas/stockings/open', { count }, (res) => {
          state.lastStockingDrops = res.drops || [];
          setToast('success', `已开启 ${res.openedCount} 只圣诞礼袜：${res.summaryText}`);
        });
      }
      return;
    }

    const colMsBtn = target.closest('[data-xmas-col-ms]');
    if (colMsBtn) {
      const requiredCount = Number(colMsBtn.getAttribute('data-xmas-col-ms') || 0);
      void runAction('/api/events/christmas/collection/claim', { requiredCount }, (res) => {
        setToast('success', `已领取「${res.title}」奖励：${res.rewardText}`);
      });
      return;
    }

    const exBtn = target.closest('[data-xmas-exchange]');
    if (exBtn) {
      const targetKind = exBtn.getAttribute('data-xmas-exchange') || 'bells';
      void runAction('/api/events/christmas/collection/exchange', { target: targetKind, keepOne: true }, (res) => {
        setToast('success', `已兑换 ${res.exchangedFish} 条多余圣诞鱼，获得 ${res.rewardText}`);
      });
      return;
    }

    const buyBtn = target.closest('[data-xmas-buy]');
    if (buyBtn) {
      const itemId = buyBtn.getAttribute('data-xmas-buy') || '';
      void runAction('/api/events/christmas/shop/redeem', { itemId }, (res) => {
        setToast('success', `兑换成功「${res.itemName}」：${res.rewardText}`);
      });
    }
  });

  document.addEventListener('keydown', (ev) => {
    if (ev.key === 'Escape' && state.modalOpen && !document.querySelector('.frame-try-dialog[open], .winter-confirm[open]')) closeModal();
  });

  window.setInterval(() => {
    if (!document.hidden && state.modalOpen && !document.querySelector('dialog[open]')) void fetchOverview(false);
  }, 15000);

  let mountScheduled = false;

  function ensureMounted() {
    mountScheduled = false;
    const configBody = document.querySelector('.fishing-page .config-body, .config-body');
    if (!configBody) return;
    if (document.getElementById(CARD_ID)) return;

    const card = document.createElement('div');
    card.id = CARD_ID;
    card.className = 'xmas-fishing-card';
    card.style.display = 'none';
    const firstChild = configBody.firstElementChild;
    if (firstChild) {
      configBody.insertBefore(card, firstChild);
    } else {
      configBody.appendChild(card);
    }
    renderCard();
    void fetchOverview(false);
  }

  function scheduleMount() {
    if (mountScheduled) return;
    mountScheduled = true;
    window.requestAnimationFrame(ensureMounted);
  }

  const observer = new MutationObserver((mutations) => {
    for (const m of mutations) {
      if (
        m.target instanceof Element &&
        (m.target.closest(`#${CARD_ID}`) || m.target.closest(`#${MODAL_ID}`) || m.target.closest(`#${SNOW_ID}`))
      ) {
        continue;
      }
      if (!document.getElementById(CARD_ID) && document.querySelector('.config-body')) {
        scheduleMount();
        return;
      }
    }
  });

  if (document.body) {
    observer.observe(document.body, { childList: true, subtree: true });
    scheduleMount();
    void fetchOverview(false);
  } else {
    document.addEventListener('DOMContentLoaded', () => {
      observer.observe(document.body, { childList: true, subtree: true });
      scheduleMount();
      void fetchOverview(false);
    });
  }
})();
