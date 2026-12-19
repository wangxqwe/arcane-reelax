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
    activeTab: 'tree', // 'tree' | 'calendar' | 'collection' | 'shop'
    busy: false,
    toast: null,
    toastKind: 'info',
    lastStockingDrops: null,
    snowEnabled: loadSnowPref(),
  };

  function loadSnowPref() {
    try {
      const v = localStorage.getItem(SNOW_PREF_KEY);
      return v === null ? true : v === '1';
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
    if (state.loading) return;
    if (!force && state.overview && Date.now() - state.fetchedAt < 30_000) return;
    state.loading = true;
    try {
      const data = await apiJson('/api/events/christmas/state', { method: 'GET' });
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
      setToast('error', err.message || '操作失败');
    } finally {
      state.busy = false;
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
    const glyphs = ['❄', '❅', '✦', '•'];
    let html = '';
    for (let i = 0; i < 20; i += 1) {
      const left = ((i * 5.2 + (i % 3) * 1.7) % 98).toFixed(1);
      const dur = (11 + (i % 7) * 2.1).toFixed(1);
      const delay = (-((i * 1.9) % 14)).toFixed(1);
      const size = (10 + (i % 4) * 3).toFixed(0);
      const opacity = (0.28 + (i % 5) * 0.1).toFixed(2);
      const glyph = glyphs[i % glyphs.length];
      html += `<span class="xmas-flake" style="left:${left}%;font-size:${size}px;opacity:${opacity};animation-duration:${dur}s;animation-delay:${delay}s">${glyph}</span>`;
    }
    layer.innerHTML = html;
    document.body.appendChild(layer);
  }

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
    const tree = ov.tree;
    const isPreview = ov.phase === 'preview';
    const isGrace = ov.phase === 'grace';
    const pct = Math.min(100, Math.round((tree.totalBells / Math.max(1, tree.maxTargetBells)) * 100));

    let badgeHtml = '';
    let subHtml = '';
    if (isPreview) {
      badgeHtml = `<span class="xmas-pill xmas-pill--preview">预热预告 · ${esc(fmtCountdown(ov.config.startsAt))}后开启</span>`;
      subHtml = `12/23 00:00 ~ 01/03 23:59 全服开启 · 挂机掉铃铛与圣诞鱼、共筑圣诞树、每日拆礼袜、2款光环与2个限定称号免费拿`;
    } else if (isGrace) {
      badgeHtml = `<span class="xmas-pill xmas-pill--grace">兑奖宽限期 · 剩余 ${esc(fmtCountdown(ov.config.redeemEndsAt))}</span>`;
      subHtml = `掉落已结束，请及时开启剩余礼袜、领取阶段宝箱并兑换雪屋商店（可用积分 ${fmtNum(p.totalSpendable)}）`;
    } else {
      badgeHtml = tree.blessing
        ? `<span class="xmas-pill xmas-pill--blessing">✨ ${esc(tree.blessing.blessingName)} 生效中（剩 ${esc(fmtCountdown(tree.blessing.endsAt))}）</span>`
        : `<span class="xmas-pill xmas-pill--active">活动进行中 · 剩 ${esc(fmtCountdown(ov.config.endsAt))}</span>`;
      subHtml = `圣诞树 ${tree.currentStage}/${tree.maxStage} 阶（${pct}%） · 铃铛 ${fmtNum(p.bells)} · 雪屋积分 ${fmtNum(p.snowPoints)} · 礼袜 ${fmtNum(p.stockings)} · 圣诞鱼 ${ov.collection.discoveredCount}/${ov.collection.totalCount}`;
    }

    card.innerHTML = `
      <div class="xmas-card-inner">
        <div class="xmas-card-left">
          <div class="xmas-card-title-row">
            <span class="xmas-card-title">🎄 星雪极光夜 · 圣诞冬潮祭</span>
            ${badgeHtml}
            ${ov.hasRedDot ? '<span class="xmas-red-dot" title="有可领取奖励">有可领</span>' : ''}
          </div>
          <div class="xmas-card-sub">${subHtml}</div>
        </div>
        <div class="xmas-card-actions">
          <button type="button" class="secondary-button xmas-btn-sm" data-xmas-toggle-snow="1">${state.snowEnabled ? '❄️ 关飘雪' : '❄️ 开飘雪'}</button>
          <button type="button" class="primary-button xmas-btn-sm" data-xmas-open="tree">${isPreview ? '预览活动' : '进入会场'}</button>
        </div>
      </div>
    `;
  }

  function renderTreeTab(ov) {
    const tree = ov.tree;
    const p = ov.player;
    const pct = Math.min(100, Math.round((tree.totalBells / Math.max(1, tree.maxTargetBells)) * 100));
    const isActive = ov.phase === 'active';
    const isPreview = ov.phase === 'preview';

    const blessingBox = tree.blessing
      ? `<div class="xmas-blessing-banner">
          <div>
            <strong>✨ 全服祝福生效中：${esc(tree.blessing.blessingName)}（${tree.blessing.stage} 阶）</strong>
            <div class="xmas-muted">${esc(tree.blessing.blessingDesc)} · 圣诞限定鱼概率翻倍</div>
          </div>
          <span class="xmas-countdown">剩余 ${esc(fmtCountdown(tree.blessing.endsAt))}</span>
        </div>`
      : `<div class="xmas-blessing-banner xmas-blessing-banner--idle">
          <div>
            <strong>🌟 全服共筑星辉圣诞树</strong>
            <div class="xmas-muted">装点铃铛 1:1 转化为雪屋积分（不亏本，逛商店直接可用）并即时回馈遗物/炉岩碳；每点亮一阶全服开启数小时强力祝福！</div>
          </div>
        </div>`;

    const quickAmounts = [10, 50, 200];
    const donateAll = p.bells >= 10 ? Math.min(100_000, p.bells) : 0;

    const stagesHtml = tree.stages
      .map((st) => {
        const statusCls = st.claimed ? 'is-claimed' : st.canClaim ? 'is-ready' : st.unlocked ? 'is-unlocked' : '';
        let btnHtml = '';
        if (st.claimed) {
          btnHtml = `<span class="xmas-tag-done">已领取</span>`;
        } else if (st.canClaim) {
          btnHtml = `<button type="button" class="primary-button xmas-btn-sm" data-xmas-claim-stage="${st.stage}" ${state.busy ? 'disabled' : ''}>领取宝箱</button>`;
        } else if (st.unlocked && p.bellsDonated <= 0) {
          btnHtml = `<span class="xmas-tag-lock">装点 1 次可领</span>`;
        } else {
          btnHtml = `<span class="xmas-tag-lock">需 ${fmtNum(st.requiredBells)} 铃铛</span>`;
        }
        return `
          <div class="xmas-stage-card ${statusCls}">
            <div class="xmas-stage-head">
              <strong>第 ${st.stage} 阶 · ${esc(st.name)}</strong>
              ${btnHtml}
            </div>
            <div class="xmas-stage-bless">✨ 全服祝福：${esc(st.blessingDesc)}</div>
            <div class="xmas-stage-reward">🎁 共建宝箱：${esc(st.rewardText)}</div>
          </div>
        `;
      })
      .join('');

    return `
      ${blessingBox}
      <div class="xmas-tree-hero">
        <div class="xmas-tree-visual">
          <div class="xmas-tree-emoji">🎄</div>
          <div class="xmas-tree-stage-label">当前 ${tree.currentStage} / ${tree.maxStage} 阶</div>
        </div>
        <div class="xmas-tree-meta">
          <div class="xmas-tree-nums">
            <span>全服已挂上 <strong>${fmtNum(tree.totalBells)}</strong> / ${fmtNum(tree.maxTargetBells)} 枚圣诞铃铛</span>
            <span>${pct}%</span>
          </div>
          <div class="xmas-progress"><div class="xmas-progress-fill" style="width:${pct}%"></div></div>
          ${tree.nextRepeatBlessingAt ? `<div class="xmas-muted" style="margin-top:6px">🎄 满阶后每再累计 30,000 铃铛续杯 6 小时五阶「冬潮圣夜」（下次触发：${fmtNum(tree.nextRepeatBlessingAt)}）</div>` : ''}
          <div class="xmas-donate-row">
            <span class="xmas-donate-info">我的铃铛：<b>${fmtNum(p.bells)}</b>（今日钓鱼已掉 ${p.dailyBellsDropped}/${p.dailyBellCap}） · 已装点：<b>${fmtNum(p.bellsDonated)}</b></span>
            <div class="xmas-donate-btns">
              ${quickAmounts
                .map(
                  (amt) =>
                    `<button type="button" class="secondary-button xmas-btn-sm" data-xmas-decorate="${amt}" ${!isActive || state.busy || p.bells < amt ? 'disabled' : ''}>挂 ${amt} 铃铛</button>`,
                )
                .join('')}
              <button type="button" class="primary-button xmas-btn-sm" data-xmas-decorate="${donateAll}" ${!isActive || state.busy || donateAll < 10 ? 'disabled' : ''}>一键全挂${donateAll >= 10 ? ` (${fmtNum(donateAll)})` : ''}</button>
            </div>
          </div>
          ${isPreview ? '<div class="xmas-muted" style="margin-top:6px">活动将于 12/23 00:00 正式开放装点与掉落。</div>' : ''}
        </div>
      </div>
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
          footer = `<button type="button" class="primary-button xmas-btn-sm" data-xmas-cal-claim="${esc(d.date)}" ${state.busy ? 'disabled' : ''}>拆开礼袜</button>`;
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
        else if (m.canClaim) btn = `<button type="button" class="primary-button xmas-btn-sm" data-xmas-cal-ms="${m.requiredDays}" ${state.busy ? 'disabled' : ''}>领取</button>`;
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
          <div class="xmas-stocking-title">🧦 圣诞礼袜盲盒（当前持有 <strong>${fmtNum(p.stockings)}</strong> 只）</div>
          <div class="xmas-muted">今日钓鱼已掉落 ${p.dailyStockingsDropped}/${p.dailyStockingCap} 只 · 随机开出遗物、炉岩碳、鱼肉精粹、遗物碎片礼盒、传说/神话/奇异结晶、灯塔免费抽奖、奥秘指引</div>
        </div>
        <div class="xmas-stocking-btns">
          <button type="button" class="secondary-button xmas-btn-sm" data-xmas-open-stocking="1" ${!canAct || state.busy || p.stockings < 1 ? 'disabled' : ''}>开 1 只</button>
          <button type="button" class="secondary-button xmas-btn-sm" data-xmas-open-stocking="10" ${!canAct || state.busy || p.stockings < 1 ? 'disabled' : ''}>开 10 只</button>
          <button type="button" class="primary-button xmas-btn-sm" data-xmas-open-stocking="${openAllCount}" ${!canAct || state.busy || openAllCount < 1 ? 'disabled' : ''}>一键全开${openAllCount > 0 ? ` (${openAllCount})` : ''}</button>
        </div>
      </div>
      ${recentDropsHtml}
      <div class="xmas-section-label">📅 累计拆袜里程碑（当前已拆 ${cal.claimedCount} 天，累计 7 天即可拿满全勤大奖）</div>
      <div class="xmas-ms-grid">${milestonesHtml}</div>
      <div class="xmas-section-label">🎁 12 天圣诞日历（高亮金色为平安夜 / 圣诞节 / 元旦超级礼袜）</div>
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
        else if (m.canClaim) btn = `<button type="button" class="primary-button xmas-btn-sm" data-xmas-col-ms="${m.requiredCount}" ${state.busy ? 'disabled' : ''}>领取奖励</button>`;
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
          <strong>🐟 圣诞限定纪念册（已收集 ${col.discoveredCount} / ${col.totalCount} 种）</strong>
          <div class="xmas-muted">常规海图与虚空裂隙钓鱼均可额外钓获（全服圣诞祝福期间概率翻倍，未收录新鱼权重 ×3.5，防非保底：${p.fishPityCasts} / ${p.fishPityTarget} 杆必出）；独立纪念册不影响常规图鉴进度。</div>
        </div>
        <div class="xmas-col-actions">
          <button type="button" class="secondary-button xmas-btn-sm" data-xmas-exchange="bells" ${!canAct || state.busy || col.totalOwnedCount < 1 ? 'disabled' : ''}>多余换铃铛（各留1条）</button>
          <button type="button" class="secondary-button xmas-btn-sm" data-xmas-exchange="essence" ${!canAct || state.busy || col.totalOwnedCount < 1 ? 'disabled' : ''}>多余换鱼肉精粹（各留1条）</button>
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
            btn = `<button type="button" class="primary-button xmas-btn-sm" data-xmas-buy="${esc(it.id)}" ${!it.canBuy || state.busy ? 'disabled' : ''}>${fmtNum(it.cost)} 兑换</button>`;
          }
          const previewHtml = it.rewards?.avatarFrameId
            ? `<span class="vr-frame-preview xmas-shop-frame-preview" data-avatar-frame="${esc(it.rewards.avatarFrameId)}">❄️</span>`
            : '';
          return `
            <div class="xmas-shop-card ${it.alreadyOwnedCosmetic || it.remaining <= 0 ? 'is-soldout' : ''}">
              <div class="xmas-shop-head">
                <div style="display:flex;align-items:center;gap:8px">
                  ${previewHtml}
                  <strong>${esc(it.name)}</strong>
                </div>
                <span class="xmas-shop-limit">限购 ${it.purchased}/${it.limit}</span>
              </div>
              <div class="xmas-muted">${esc(it.description)}</div>
              <div class="xmas-shop-foot">
                <span class="xmas-shop-price">需要 ${fmtNum(it.cost)} 积分/铃铛</span>
                ${btn}
              </div>
            </div>
          `;
        })
        .join('');

    return `
      <div class="xmas-shop-balance">
        <span>🏠 雪屋积分：<strong>${fmtNum(p.snowPoints)}</strong>（装点圣诞树 1:1 获得）</span>
        <span>🔔 圣诞铃铛：<strong>${fmtNum(p.bells)}</strong></span>
        <span>✨ 合计可用：<strong>${fmtNum(p.totalSpendable)}</strong>（兑换优先扣雪屋积分）</span>
      </div>
      <div class="xmas-section-label">👑 节日限定外观（也可通过圣诞树 5 阶与集齐 6/6 圣诞鱼免费解锁）</div>
      <div class="xmas-shop-grid">${renderList(cosmetics)}</div>
      <div class="xmas-section-label">🎁 成长物资与礼袜补给</div>
      <div class="xmas-shop-grid">${renderList(supplies)}</div>
    `;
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

    const phaseLabel =
      ov.phase === 'preview'
        ? `预热预告 · 距离开启 ${fmtCountdown(ov.config.startsAt)}`
        : ov.phase === 'grace'
          ? `兑奖宽限期 · 距离结束 ${fmtCountdown(ov.config.redeemEndsAt)}`
          : `活动进行中（12/23 ~ 01/03）· 剩余 ${fmtCountdown(ov.config.endsAt)}`;

    const tabs = [
      { id: 'tree', label: `🎄 星辉圣诞树 (${ov.tree.currentStage}/${ov.tree.maxStage})`, dot: ov.tree.stages.some((s) => s.canClaim) },
      { id: 'calendar', label: `🧦 日历与礼袜 (${ov.player.stockings})`, dot: ov.calendar.days.some((d) => d.canClaim) || ov.calendar.milestones.some((m) => m.canClaim) || ov.player.stockings > 0 },
      { id: 'collection', label: `🐟 圣诞纪念册 (${ov.collection.discoveredCount}/${ov.collection.totalCount})`, dot: ov.collection.milestones.some((m) => m.canClaim) },
      { id: 'shop', label: `🏠 雪屋商店 (${fmtNum(ov.player.totalSpendable)})`, dot: false },
    ];

    let bodyHtml = '';
    if (state.activeTab === 'tree') bodyHtml = renderTreeTab(ov);
    else if (state.activeTab === 'calendar') bodyHtml = renderCalendarTab(ov);
    else if (state.activeTab === 'collection') bodyHtml = renderCollectionTab(ov);
    else bodyHtml = renderShopTab(ov);

    backdrop.innerHTML = `
      <div class="vr-modal xmas-modal" role="dialog" aria-modal="true">
        <div class="vr-modal-header xmas-modal-header">
          <div>
            <h2>🎄 星雪极光夜 · 圣诞冬潮祭</h2>
            <p class="vr-modal-sub">${esc(phaseLabel)} · 全服共建无内卷排行</p>
          </div>
          <div style="display:flex;align-items:center;gap:8px">
            <button type="button" class="secondary-button xmas-btn-sm" data-xmas-toggle-snow="1">${state.snowEnabled ? '❄️ 关飘雪' : '❄️ 开飘雪'}</button>
            <button type="button" class="vr-close" data-xmas-close="1" aria-label="关闭">✕</button>
          </div>
        </div>
        <div class="vr-tabs xmas-tabs">
          ${tabs
            .map(
              (t) =>
                `<button type="button" class="vr-tab xmas-tab ${state.activeTab === t.id ? 'is-active' : ''}" data-xmas-tab="${t.id}">${esc(t.label)}${t.dot ? ' <span class="xmas-tab-dot">●</span>' : ''}</button>`,
            )
            .join('')}
        </div>
        ${state.toast ? `<div class="vr-toast vr-toast--${esc(state.toastKind)}">${esc(state.toast)}</div>` : ''}
        <div class="vr-modal-body xmas-modal-body">${bodyHtml}</div>
      </div>
    `;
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
      state.activeTab = tabBtn.getAttribute('data-xmas-tab') || 'tree';
      renderModal();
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
    if (ev.key === 'Escape' && state.modalOpen) closeModal();
  });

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
