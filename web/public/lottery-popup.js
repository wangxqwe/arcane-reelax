(function () {
  if (window.__REELAX_LOTTERY_LOADED__) return;
  window.__REELAX_LOTTERY_LOADED__ = true;

  const MODAL_ID = 'reelax-lottery-backdrop';
  const SIDEBAR_ID = 'timed-lottery';
  const SEEN_OPEN_KEY = 'reelax_lottery_seen_open_v1';
  const SEEN_DRAWN_KEY = 'reelax_lottery_seen_drawn_v1';
  const PING_STORAGE_KEY = 'reelax_lottery_ping';

  const SIDEBAR_ICON_SVG = '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2 9a3 3 0 0 1 0 6v2a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-2a3 3 0 0 1 0-6V7a2 2 0 0 0-2-2H4a2 2 0 0 0-2 2Z"/><path d="M13 5v2"/><path d="M13 17v2"/><path d="M13 11v2"/></svg>';

  const state = {
    data: null, // { current, openList, recent, serverTime }
    serverOffsetMs: 0,
    loading: false,
    busy: false,
    modalOpen: false,
    activeTab: 'current', // 'current' | 'history'
    selectedOpenId: null,
    toast: null,
    toastKind: 'success',
    triggeredZeroIds: new Set(),
    lastModalSig: '',
    lastSidebarSig: '',
    lastFetchAt: 0,
  };

  function esc(v) {
    return String(v ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function loadSeenSet(key) {
    try {
      const raw = localStorage.getItem(key);
      const arr = raw ? JSON.parse(raw) : [];
      return new Set(Array.isArray(arr) ? arr.slice(-40) : []);
    } catch {
      return new Set();
    }
  }

  function markSeen(key, id) {
    if (!id) return;
    try {
      const set = loadSeenSet(key);
      set.add(id);
      localStorage.setItem(key, JSON.stringify([...set].slice(-40)));
    } catch {
      // ignore storage errors
    }
  }

  function hasSeen(key, id) {
    if (!id) return true;
    return loadSeenSet(key).has(id);
  }

  function serverNowMs() {
    return Date.now() + state.serverOffsetMs;
  }

  function fmtCountdown(iso) {
    const target = Date.parse(iso || '');
    if (!Number.isFinite(target)) return '00:00:00';
    const ms = Math.max(0, target - serverNowMs());
    if (ms <= 0) return '00:00:00';
    const sec = Math.floor(ms / 1000);
    const d = Math.floor(sec / 86400);
    const h = Math.floor((sec % 86400) / 3600);
    const m = Math.floor((sec % 3600) / 60);
    const s = sec % 60;
    const pad = (n) => String(n).padStart(2, '0');
    if (d > 0) return `${d}天 ${pad(h)}:${pad(m)}:${pad(s)}`;
    return `${pad(h)}:${pad(m)}:${pad(s)}`;
  }

  // Minute-granularity badge for the sidebar so React doesn't re-render the sidebar every second.
  function fmtShortBadge(iso) {
    const target = Date.parse(iso || '');
    if (!Number.isFinite(target)) return '进行中';
    const sec = Math.max(0, Math.floor((target - serverNowMs()) / 1000));
    if (sec <= 0) return '开奖中';
    if (sec < 60) return '<1分';
    if (sec < 3600) return `${Math.ceil(sec / 60)}分`;
    const h = Math.floor(sec / 3600);
    const m = Math.floor((sec % 3600) / 60);
    return m > 0 ? `${h}时${m}分` : `${h}小时`;
  }

  function fmtTime(iso) {
    if (!iso) return '—';
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return String(iso);
    const pad = (n) => String(n).padStart(2, '0');
    return `${d.getMonth() + 1}/${d.getDate()} ${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
  }

  function fmtTicket(no) {
    if (no == null) return '自动参与';
    return `#${String(no).padStart(4, '0')}`;
  }

  function isAuthPage() {
    const p = location.pathname || '';
    return p.startsWith('/login') || p.startsWith('/register') || p.startsWith('/admin');
  }

  function refreshFishingState() {
    if (typeof window.__REELAX_REFRESH_FISHING_STATE__ === 'function') {
      try { window.__REELAX_REFRESH_FISHING_STATE__(); } catch {}
    }
    if (window.__REELAX_SIDEBAR__?.refreshPlayer) {
      try { window.__REELAX_SIDEBAR__.refreshPlayer(); } catch {}
    }
  }

  function setToast(kind, msg) {
    state.toastKind = kind;
    state.toast = msg;
    if (state.modalOpen) renderModal(true);
    if (msg) {
      window.setTimeout(() => {
        if (state.toast === msg) {
          state.toast = null;
          if (state.modalOpen) renderModal(true);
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
    try { data = text ? JSON.parse(text) : null; } catch { data = null; }
    if (!res.ok) {
      const err = new Error(data?.error?.message || data?.message || `请求失败 (${res.status})`);
      err.status = res.status;
      throw err;
    }
    return data;
  }

  function getActiveLottery() {
    const d = state.data;
    if (!d) return null;
    const openList = Array.isArray(d.openList) ? d.openList : [];
    if (openList.length > 0) {
      if (state.selectedOpenId) {
        const hit = openList.find((x) => x.id === state.selectedOpenId);
        if (hit) return hit;
      }
      return openList[0];
    }
    return d.current || null;
  }

  function syncSidebarItem() {
    if (!window.__REELAX_SIDEBAR__) return;
    const d = state.data;
    const active = getActiveLottery();
    const recent = Array.isArray(d?.recent) ? d.recent : [];
    const visible = Boolean(active || recent.length > 0);

    let badge = '';
    let dot = false;
    let dotLabel = '';
    if (active && active.status === 'open') {
      badge = fmtShortBadge(active.drawAt);
      if (active.entryMode === 'enroll' && active.myEntry && !active.myEntry.joined && active.myEntry.eligible) {
        dot = true;
        dotLabel = '有进行中的抽奖可免费参与';
      }
    } else if (active && active.status === 'drawn') {
      badge = active.myWin ? '已中奖' : '已开奖';
      if (!hasSeen(SEEN_DRAWN_KEY, active.id)) {
        dot = true;
        dotLabel = active.myWin ? '恭喜中奖，点击查看' : '抽奖已开奖，点击查看名单';
      }
    }

    const sig = `${visible}|${state.modalOpen}|${badge}|${dot}|${dotLabel}`;
    if (sig === state.lastSidebarSig) return;
    state.lastSidebarSig = sig;

    window.__REELAX_SIDEBAR__.update(SIDEBAR_ID, {
      hidden: !visible,
      active: state.modalOpen,
      badge,
      dot,
      dotLabel,
    });
  }

  function maybeAutoOpen(prevData, nextData) {
    // Wait until the tab is actually visible so we don't silently mark it seen in a background tab.
    if (document.hidden || isAuthPage() || state.modalOpen || !nextData) return;

    const openList = Array.isArray(nextData.openList) ? nextData.openList : [];
    const unseenOpen = openList.find((item) => item && item.autoPopup && !hasSeen(SEEN_OPEN_KEY, item.id));
    if (unseenOpen) {
      markSeen(SEEN_OPEN_KEY, unseenOpen.id);
      openModal('current', unseenOpen.id, true);
      return;
    }

    // Auto-popup draw result once if player won, joined, or an open lottery just finished drawing.
    const current = nextData.current;
    if (current && current.status === 'drawn' && !hasSeen(SEEN_DRAWN_KEY, current.id)) {
      const wasOpenBefore = Boolean(
        prevData && Array.isArray(prevData.openList) && prevData.openList.some((x) => x.id === current.id)
      );
      if (current.myWin || current.myEntry?.joined || wasOpenBefore) {
        markSeen(SEEN_DRAWN_KEY, current.id);
        openModal('current', null, true);
        if (current.myWin) refreshFishingState();
      }
    }
  }

  async function fetchActive(force) {
    if (isAuthPage()) return;
    if (state.loading) return;
    const now = Date.now();
    if (!force && now - state.lastFetchAt < 1500) return;
    state.loading = true;
    state.lastFetchAt = now;
    const prevData = state.data;
    try {
      const res = await apiJson('/api/events/lottery/active', { method: 'GET' });
      if (res?.serverTime) {
        const srv = Date.parse(res.serverTime);
        if (Number.isFinite(srv)) state.serverOffsetMs = srv - Date.now();
      }
      state.data = res;
      if (state.modalOpen) {
        const cur = getActiveLottery();
        if (cur?.status === 'drawn') {
          markSeen(SEEN_DRAWN_KEY, cur.id);
          if (cur.myWin && (!prevData || prevData.current?.status !== 'drawn')) {
            refreshFishingState();
          }
        }
        renderModal(false);
      }
      maybeAutoOpen(prevData, res);
    } catch {
      // unauthenticated or transient network error
    } finally {
      state.loading = false;
      syncSidebarItem();
    }
  }

  async function joinLottery(lotteryId) {
    if (state.busy || !lotteryId) return;
    state.busy = true;
    renderModal(true);
    try {
      const res = await apiJson(`/api/events/lottery/${encodeURIComponent(lotteryId)}/join`, {
        method: 'POST',
        body: JSON.stringify({}),
      });
      if (res?.overview) {
        if (res.overview.serverTime) {
          const srv = Date.parse(res.overview.serverTime);
          if (Number.isFinite(srv)) state.serverOffsetMs = srv - Date.now();
        }
        state.data = res.overview;
      }
      markSeen(SEEN_OPEN_KEY, lotteryId);
      setToast('success', `报名成功！你的抽奖码为 ${fmtTicket(res?.ticketNo)}，倒计时结束后将自动开奖。`);
    } catch (err) {
      setToast('error', err.message || '报名失败，请稍后重试');
      void fetchActive(true);
    } finally {
      state.busy = false;
      syncSidebarItem();
      if (state.modalOpen) renderModal(true);
    }
  }

  function renderTierCards(tiers) {
    if (!Array.isArray(tiers) || tiers.length === 0) return '';
    return `<div class="rl-tiers">${tiers.map((t) => `
      <div class="rl-tier" data-color="${esc(t.badgeColor || 'gold')}">
        <div class="rl-tier-head">
          <span class="rl-tier-name">${esc(t.name)}</span>
          <span class="rl-tier-count">抽 ${Number(t.winnerCount || 0)} 人</span>
        </div>
        <div class="rl-tier-reward">${esc(t.rewardText || '幸运奖')}</div>
      </div>
    `).join('')}</div>`;
  }

  function renderWinnerGroups(lot) {
    const winners = Array.isArray(lot.winners) ? lot.winners : [];
    if (winners.length === 0) {
      return '<div class="rl-empty">本期暂无符合条件的参与玩家，无人中奖。</div>';
    }
    const groups = new Map();
    for (const w of winners) {
      const key = `${w.tierRank}:${w.tierId}`;
      if (!groups.has(key)) {
        groups.set(key, {
          tierName: w.tierName,
          tierBadgeColor: w.tierBadgeColor || 'gold',
          rewardText: w.rewardText,
          list: [],
        });
      }
      groups.get(key).list.push(w);
    }

    return `<div class="rl-winner-groups">${[...groups.values()].map((g) => `
      <div class="rl-winner-group">
        <div class="rl-winner-group-head">
          <span class="rl-tier" data-color="${esc(g.tierBadgeColor)}" style="border:0;padding:0;background:transparent">
            <span class="rl-tier-name">${esc(g.tierName)}（${g.list.length}人）</span>
          </span>
          <small style="color:var(--text-soft);font-size:12px">${esc(g.rewardText)}</small>
        </div>
        <div class="rl-winner-grid">
          ${g.list.map((w) => `
            <div class="rl-winner-chip ${w.isMe ? 'is-me' : ''}">
              <img class="rl-winner-avatar" src="${esc(w.avatarUrl || '/avatars/moonfall-scout.webp')}" alt="" loading="lazy" />
              <div class="rl-winner-meta">
                <div class="rl-winner-name">${esc(w.nickname)}${w.isMe ? '<span class="rl-me-tag">我</span>' : ''}</div>
                <div class="rl-winner-sub">
                  ${w.reincarnationRound > 0 ? `${w.reincarnationRound}转 ` : ''}Lv.${Number(w.level || 1)} · ${esc(fmtTicket(w.ticketNo))}
                </div>
              </div>
            </div>
          `).join('')}
        </div>
      </div>
    `).join('')}</div>`;
  }

  function calcEstRate(lot) {
    if (!lot || !lot.participantCount || lot.participantCount <= 0) return '100.0%';
    return `${Math.min(100, (lot.totalPrizeSlots / lot.participantCount) * 100).toFixed(1)}%`;
  }

  function renderCurrentBody() {
    const d = state.data;
    const openList = Array.isArray(d?.openList) ? d.openList : [];
    const lot = getActiveLottery();
    if (!lot) {
      return '<div class="rl-empty">当前没有正在进行的抽奖活动，敬请期待下一场全服幸运抽奖！</div>';
    }

    const isOpen = lot.status === 'open';
    const entry = lot.myEntry || { joined: false, ticketNo: null, eligible: true, ineligibleReason: null };
    const win = lot.myWin;

    let switcherHtml = '';
    if (openList.length > 1) {
      switcherHtml = `<div class="rl-open-switcher">${openList.map((item) => `
        <button type="button" class="rl-open-chip ${item.id === lot.id ? 'is-active' : ''}" data-rl-pick="${esc(item.id)}">
          ${esc(item.title)}
        </button>
      `).join('')}</div>`;
    }

    let actionHtml = '';
    if (isOpen) {
      if (lot.entryMode === 'auto_active') {
        actionHtml = `
          <div class="rl-action-card ${entry.eligible ? 'rl-action-card--joined' : ''}">
            <div class="rl-action-info">
              <div class="rl-action-title">
                ${entry.eligible ? '✅ 已自动获得本期抽奖资格' : '⚠️ 暂未达到参与门槛'}
              </div>
              <div class="rl-action-sub">
                ${entry.eligible
                  ? '本期面向近 24 小时活跃玩家自动开奖，无需手动报名，倒计时归零后自动抽签发奖。'
                  : esc(entry.ineligibleReason || '暂未满足参与条件')}
              </div>
            </div>
          </div>
        `;
      } else if (entry.joined) {
        actionHtml = `
          <div class="rl-action-card rl-action-card--joined">
            <div class="rl-action-info">
              <div class="rl-action-title">
                <span>✅ 已成功参与抽奖</span>
                <span class="rl-ticket-code">抽奖码 ${esc(fmtTicket(entry.ticketNo))}</span>
              </div>
              <div class="rl-action-sub">
                当前共 <b data-rl-participants>${Number(lot.participantCount || 0)}</b> 人参与，抽取 <b>${Number(lot.totalPrizeSlots || 0)}</b> 位幸运渔夫（当前参考中奖率约 <span data-rl-est-rate>${calcEstRate(lot)}</span>）。开奖后奖励将自动发放至账户。
              </div>
            </div>
          </div>
        `;
      } else {
        actionHtml = `
          <div class="rl-action-card">
            <div class="rl-action-info">
              <div class="rl-action-title">
                ${entry.eligible ? '🎟️ 免费报名参与本期抽奖' : '⚠️ 暂未满足参与门槛'}
              </div>
              <div class="rl-action-sub">
                ${entry.eligible
                  ? '点击右侧按钮即可领取专属抽奖码，每人限领 1 签，倒计时结束自动公平抽签。'
                  : esc(entry.ineligibleReason || '暂未满足参与条件')}
              </div>
            </div>
            <button
              type="button"
              class="rl-join-btn"
              data-rl-join="${esc(lot.id)}"
              ${(!entry.eligible || state.busy) ? 'disabled' : ''}
            >
              ${state.busy ? '报名中…' : '立即免费参与'}
            </button>
          </div>
        `;
      }
    } else if (lot.status === 'drawn') {
      if (win) {
        actionHtml = `
          <div class="rl-action-card rl-action-card--win">
            <div class="rl-action-info">
              <div class="rl-action-title">
                <span>🎉 恭喜中奖！获得【${esc(win.tierName)}】</span>
                ${win.ticketNo != null ? `<span class="rl-ticket-code">${esc(fmtTicket(win.ticketNo))}</span>` : ''}
              </div>
              <div class="rl-action-sub">
                奖品：<b>${esc(win.rewardText)}</b>${win.rewardGranted ? '（游戏内奖励已自动发放至你的账户）' : ''}
              </div>
            </div>
          </div>
        `;
      } else {
        actionHtml = `
          <div class="rl-action-card">
            <div class="rl-action-info">
              <div class="rl-action-title">本期抽奖已开奖</div>
              <div class="rl-action-sub">
                ${entry.joined ? '很遗憾本期未能中奖，祝你下次好运！' : '本期抽奖已于 ' + esc(fmtTime(lot.drawnAt || lot.drawAt)) + ' 完成抽签。'}
              </div>
            </div>
          </div>
        `;
      }
    }

    return `
      ${switcherHtml}
      ${actionHtml}
      <div>
        <div class="rl-section-head" style="margin-bottom:8px">
          <h3>奖项档次（共 ${lot.tiers.length} 档 · 抽 ${lot.totalPrizeSlots} 人）</h3>
          <small>从高档到低档依次抽取，同场每人最多中 1 项</small>
        </div>
        ${renderTierCards(lot.tiers)}
      </div>
      ${lot.status === 'drawn' ? `
        <div>
          <div class="rl-section-head" style="margin-bottom:8px">
            <h3>中奖名单（${lot.winnerCount} 人）</h3>
            <small>开奖时间：${esc(fmtTime(lot.drawnAt || lot.drawAt))}</small>
          </div>
          ${renderWinnerGroups(lot)}
        </div>
      ` : ''}
    `;
  }

  function renderHistoryBody() {
    const recent = Array.isArray(state.data?.recent) ? state.data.recent : [];
    if (recent.length === 0) {
      return '<div class="rl-empty">暂无往期开奖记录。</div>';
    }
    return `<div class="rl-history-list">${recent.map((lot) => `
      <div class="rl-history-card">
        <div class="rl-history-head">
          <strong>${esc(lot.title)}</strong>
          <span>开奖时间：${esc(fmtTime(lot.drawnAt || lot.drawAt))} · 参与 ${Number(lot.participantCount || 0)} 人 · 中奖 ${Number(lot.winnerCount || 0)} 人</span>
        </div>
        ${lot.myWin ? `
          <div class="rl-toast rl-toast--success" style="margin-top:8px">
            🎉 你在本期获得了【${esc(lot.myWin.tierName)}】：${esc(lot.myWin.rewardText)}
          </div>
        ` : ''}
        <div style="margin-top:10px">${renderWinnerGroups(lot)}</div>
      </div>
    `).join('')}</div>`;
  }

  function computeModalSig() {
    const d = state.data;
    const lot = getActiveLottery();
    const openIds = Array.isArray(d?.openList) ? d.openList.map((x) => x.id).join(',') : '';
    const recentIds = Array.isArray(d?.recent) ? d.recent.map((x) => `${x.id}:${x.winnerCount}`).join(',') : '';
    return JSON.stringify([
      state.activeTab,
      state.busy,
      state.toastKind,
      state.toast,
      openIds,
      recentIds,
      lot ? [
        lot.id,
        lot.status,
        lot.drawAt,
        lot.drawnAt,
        lot.winnerCount,
        lot.myEntry?.joined,
        lot.myEntry?.ticketNo,
        lot.myEntry?.eligible,
        lot.myWin?.id,
      ] : null,
    ]);
  }

  function patchLiveNumbers(modalEl) {
    const lot = getActiveLottery();
    if (!lot || !modalEl) return;
    const pCount = String(Number(lot.participantCount || 0));
    modalEl.querySelectorAll('[data-rl-participants]').forEach((el) => {
      if (el.textContent !== pCount) el.textContent = pCount;
    });
    const rate = calcEstRate(lot);
    modalEl.querySelectorAll('[data-rl-est-rate]').forEach((el) => {
      if (el.textContent !== rate) el.textContent = rate;
    });
    if (lot.status === 'open') {
      const cdEl = modalEl.querySelector('[data-rl-countdown]');
      if (cdEl) {
        const targetMs = Date.parse(lot.drawAt || '');
        const text = Number.isFinite(targetMs) && targetMs - serverNowMs() > 0 ? fmtCountdown(lot.drawAt) : '开奖中…';
        if (cdEl.textContent !== text) cdEl.textContent = text;
      }
    }
  }

  function renderModal(forceFull) {
    let backdrop = document.getElementById(MODAL_ID);
    if (!state.modalOpen) {
      state.lastModalSig = '';
      if (backdrop) backdrop.remove();
      syncSidebarItem();
      return;
    }

    let modalEl;
    if (!backdrop) {
      backdrop = document.createElement('div');
      backdrop.id = MODAL_ID;
      modalEl = document.createElement('div');
      modalEl.className = 'rl-modal';
      modalEl.setAttribute('role', 'dialog');
      modalEl.setAttribute('aria-modal', 'true');
      modalEl.setAttribute('aria-label', '幸运抽奖');
      backdrop.appendChild(modalEl);
      document.body.appendChild(backdrop);
      forceFull = true;
    } else {
      modalEl = backdrop.querySelector('.rl-modal');
      if (!modalEl) {
        modalEl = document.createElement('div');
        modalEl.className = 'rl-modal';
        modalEl.setAttribute('role', 'dialog');
        modalEl.setAttribute('aria-modal', 'true');
        modalEl.setAttribute('aria-label', '幸运抽奖');
        backdrop.appendChild(modalEl);
        forceFull = true;
      }
    }

    const nextSig = computeModalSig();
    if (!forceFull && nextSig === state.lastModalSig) {
      // Structure unchanged: patch live numbers only so there is zero DOM rebuild and zero flicker.
      patchLiveNumbers(modalEl);
      syncSidebarItem();
      return;
    }
    state.lastModalSig = nextSig;

    const prevBody = modalEl.querySelector('.rl-body');
    const prevScrollTop = prevBody ? prevBody.scrollTop : 0;

    const lot = getActiveLottery();
    const recentCount = Array.isArray(state.data?.recent) ? state.data.recent.length : 0;
    const isOpen = lot?.status === 'open';
    const reqText = lot && (lot.minReincarnation > 0 || lot.minLevel > 1)
      ? `${lot.minReincarnation > 0 ? `${lot.minReincarnation}转 ` : ''}Lv.${lot.minLevel}+`
      : '无门槛';

    // Update inner content of the persistent .rl-modal element so open animation never replays.
    modalEl.innerHTML = `
      <header class="rl-hero">
        <button type="button" class="rl-close" data-rl-close aria-label="关闭弹窗">&times;</button>
        <div class="rl-hero-top">
          <span class="rl-pill ${isOpen ? 'rl-pill--open' : 'rl-pill--drawn'}">
            ${isOpen ? '● 倒计时抽奖进行中' : lot ? '★ 本期已开奖' : '幸运抽奖'}
          </span>
          ${lot ? `<span class="rl-pill rl-pill--mode">${lot.entryMode === 'auto_active' ? '活跃自动参与' : '免费报名抽签'} · ${esc(reqText)}</span>` : ''}
        </div>
        <h2 class="rl-title">${esc(lot ? lot.title : '全服幸运抽奖')}</h2>
        ${lot?.description ? `<p class="rl-desc">${esc(lot.description)}</p>` : ''}
        ${lot ? `
          <div class="rl-hero-stats">
            <div class="rl-countdown">
              <span class="rl-countdown-label">${isOpen ? '距离开奖' : '开奖时间'}</span>
              <span class="rl-countdown-time" data-rl-countdown="${esc(lot.drawAt || '')}">
                ${isOpen ? esc(fmtCountdown(lot.drawAt)) : esc(fmtTime(lot.drawnAt || lot.drawAt))}
              </span>
            </div>
            <div class="rl-meta-chips">
              <span>参与人数 <b data-rl-participants>${Number(lot.participantCount || 0)}</b></span>
              <span>中奖名额 <b>${Number(lot.totalPrizeSlots || 0)}</b></span>
            </div>
          </div>
        ` : ''}
      </header>

      <nav class="rl-tabs" role="tablist">
        <button type="button" role="tab" class="rl-tab ${state.activeTab === 'current' ? 'is-active' : ''}" data-rl-tab="current">
          ${isOpen ? '本期抽奖' : '最新开奖'}
        </button>
        <button type="button" role="tab" class="rl-tab ${state.activeTab === 'history' ? 'is-active' : ''}" data-rl-tab="history">
          往期记录${recentCount > 0 ? ` (${recentCount})` : ''}
        </button>
      </nav>

      <div class="rl-body">
        ${state.toast ? `<div class="rl-toast rl-toast--${state.toastKind === 'error' ? 'error' : 'success'}">${esc(state.toast)}</div>` : ''}
        ${state.activeTab === 'history' ? renderHistoryBody() : renderCurrentBody()}
      </div>
    `;

    const nextBody = modalEl.querySelector('.rl-body');
    if (nextBody && prevScrollTop > 0) nextBody.scrollTop = prevScrollTop;
    syncSidebarItem();
  }

  function openModal(tab, openId, skipRefetch) {
    state.modalOpen = true;
    state.activeTab = tab || 'current';
    if (openId) state.selectedOpenId = openId;
    const cur = getActiveLottery();
    if (cur?.status === 'open') markSeen(SEEN_OPEN_KEY, cur.id);
    if (cur?.status === 'drawn') markSeen(SEEN_DRAWN_KEY, cur.id);
    renderModal(true);
    if (!skipRefetch) void fetchActive(true);
  }

  function closeModal() {
    const cur = getActiveLottery();
    if (cur?.status === 'open') markSeen(SEEN_OPEN_KEY, cur.id);
    if (cur?.status === 'drawn') markSeen(SEEN_DRAWN_KEY, cur.id);
    state.modalOpen = false;
    state.toast = null;
    renderModal(false);
  }

  // Event delegation
  document.addEventListener('click', (ev) => {
    const target = ev.target;
    if (!(target instanceof Element)) return;

    if (target.id === MODAL_ID || target.closest('[data-rl-close]')) {
      closeModal();
      return;
    }

    const tabBtn = target.closest('[data-rl-tab]');
    if (tabBtn) {
      state.activeTab = tabBtn.getAttribute('data-rl-tab') || 'current';
      state.toast = null;
      renderModal(true);
      return;
    }

    const pickBtn = target.closest('[data-rl-pick]');
    if (pickBtn) {
      state.selectedOpenId = pickBtn.getAttribute('data-rl-pick');
      state.toast = null;
      renderModal(true);
      return;
    }

    const joinBtn = target.closest('[data-rl-join]');
    if (joinBtn) {
      const id = joinBtn.getAttribute('data-rl-join');
      if (id) void joinLottery(id);
    }
  });

  document.addEventListener('keydown', (ev) => {
    if (ev.key === 'Escape' && state.modalOpen) {
      closeModal();
    }
  });

  // Immediate check when returning to the game tab or receiving a cross-tab admin ping
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden && !isAuthPage()) {
      // First check if already-loaded data has an unseen auto-popup waiting for the tab to be visible.
      if (state.data) maybeAutoOpen(state.data, state.data);
      void fetchActive(true);
    }
  });

  window.addEventListener('focus', () => {
    if (!document.hidden && !isAuthPage()) {
      void fetchActive(false);
    }
  });

  window.addEventListener('storage', (ev) => {
    if (ev.key === PING_STORAGE_KEY && !isAuthPage()) {
      void fetchActive(true);
    }
  });

  // 1-second local countdown ticker + automatic settlement fetch at 00:00:00
  window.setInterval(() => {
    const active = getActiveLottery();
    if (!active || active.status !== 'open') return;
    const targetMs = Date.parse(active.drawAt || '');
    if (!Number.isFinite(targetMs)) return;

    const remaining = targetMs - serverNowMs();
    if (state.modalOpen) {
      const el = document.querySelector(`#${MODAL_ID} [data-rl-countdown]`);
      if (el) {
        const nextText = remaining > 0 ? fmtCountdown(active.drawAt) : '开奖中…';
        if (el.textContent !== nextText) el.textContent = nextText;
      }
    }
    syncSidebarItem();

    if (remaining <= 0 && !state.triggeredZeroIds.has(active.id)) {
      state.triggeredZeroIds.add(active.id);
      window.setTimeout(() => void fetchActive(true), 700);
      window.setTimeout(() => void fetchActive(true), 3200);
    }
  }, 1000);

  // Lightweight background poll for newly launched lotteries or live participant count updates
  window.setInterval(() => {
    if (document.hidden || isAuthPage()) return;
    void fetchActive(false);
  }, 6000);

  function init() {
    if (window.__REELAX_SIDEBAR__) {
      window.__REELAX_SIDEBAR__.register({
        id: SIDEBAR_ID,
        group: 'social',
        order: 12,
        label: '幸运抽奖',
        title: '全服限时倒计时幸运抽奖与往期中奖名单',
        iconSvg: SIDEBAR_ICON_SVG,
        hidden: true,
        onSidebarReady: () => { void fetchActive(false); },
        onClick: () => openModal('current'),
      });
      if (typeof window.__REELAX_SIDEBAR__.onRouteChange === 'function') {
        window.__REELAX_SIDEBAR__.onRouteChange(() => {
          if (!isAuthPage()) void fetchActive(false);
        });
      }
      syncSidebarItem();
    }
    if (!isAuthPage()) {
      window.setTimeout(() => void fetchActive(true), 800);
    }
  }

  window.__REELAX_LOTTERY__ = {
    open: () => openModal('current'),
    refresh: () => fetchActive(true),
  };

  if (document.body) {
    init();
  } else {
    document.addEventListener('DOMContentLoaded', init);
  }
})();
