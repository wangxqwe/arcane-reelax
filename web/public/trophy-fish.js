(() => {
  const EVENT_TAB_ATTR = 'data-trophy-fish-tab';
  const EVENT_ROOT_ID = 'trophy-fish-root';
  const TOURN_TAB_ATTR = 'data-trophy-weekly-tab';
  const TOURN_ROOT_ID = 'trophy-weekly-root';
  const TOAST_ID = 'tf-live-toast';

  let data = null;
  let activeEventSubTab = 'biomes'; // 'biomes' | 'feed'
  let selectedBiomeId = '';
  let isEventViewActive = false;
  let isWeeklyViewActive = false;
  let fetchSeq = 0;
  let activeFetchController = null;
  let lastEventHtml = '';
  let lastWeeklyHtml = '';
  let pollTicks = 0;
  const TOAST_STORAGE_KEY = 'tf_last_toasted_event_id';
  let lastSeenEventId = null;
  try { lastSeenEventId = window.sessionStorage.getItem(TOAST_STORAGE_KEY) || null; } catch {}

  const RARITY_LABELS = {
    common: '普通',
    uncommon: '优秀',
    fine: '精良',
    rare: '稀有',
    epic: '史诗',
    legendary: '传说',
    mythic: '神话',
    exotic: '奇异',
    arcane: '奥秘',
  };

  const TIER_META = {
    normal: { label: '普通', cls: 'tf-tier-normal' },
    plump: { label: '肥硕', cls: 'tf-tier-plump' },
    trophy: { label: '巨物', cls: 'tf-tier-trophy' },
    legendary_trophy: { label: '传奇巨物', cls: 'tf-tier-legendary' },
  };

  const TROPHY_SVG = `<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 9H4.5a2.5 2.5 0 0 1 0-5H6"/><path d="M18 9h1.5a2.5 2.5 0 0 0 0-5H18"/><path d="M4 22h16"/><path d="M10 14.66V17c0 .55-.47.98-.97 1.21C7.85 18.75 7 20.24 7 22"/><path d="M14 14.66V17c0 .55.47.98.97 1.21C16.15 18.75 17 20.24 17 22"/><path d="M18 2H6v7a6 6 0 0 0 12 0V2Z"/></svg>`;

  const fmt = (n) => Number(n || 0).toLocaleString('zh-CN');
  const fmtDateTime = (iso) => (iso ? new Date(iso).toLocaleString('zh-CN') : '—');
  const fmtCountdown = (iso) => {
    if (!iso) return '--:--:--';
    const ms = Math.max(0, Date.parse(iso) - Date.now());
    const sec = Math.floor(ms / 1000);
    const d = Math.floor(sec / 86400);
    const h = Math.floor((sec % 86400) / 3600);
    const m = Math.floor((sec % 3600) / 60);
    if (d > 0) return `${d}天 ${String(h).padStart(2, '0')}时 ${String(m).padStart(2, '0')}分`;
    const s = sec % 60;
    return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  };

  function escapeHtml(str) {
    return String(str ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function rarityBadge(rarity) {
    const label = RARITY_LABELS[rarity] || rarity;
    return `<span class="tf-rarity tf-rarity-${escapeHtml(rarity)}">${escapeHtml(label)}</span>`;
  }

  function tierBadge(tier) {
    const meta = TIER_META[tier] || TIER_META.normal;
    return `<span class="tf-tier ${meta.cls}">${escapeHtml(meta.label)}</span>`;
  }

  function showWorldRecordToast(ev) {
    if (!ev || ev.kind !== 'world_record') return;
    let el = document.getElementById(TOAST_ID);
    if (!el) {
      el = document.createElement('div');
      el.id = TOAST_ID;
      el.className = 'tf-live-toast';
      el.setAttribute('role', 'status');
      document.body.appendChild(el);
    }
    const tierInfo = TIER_META[ev.tier] || TIER_META.normal;
    el.innerHTML = `
      <span class="tf-live-toast-icon">${TROPHY_SVG}</span>
      <div class="tf-live-toast-body">
        <strong>全服鱼王新纪录</strong>
        <span>${escapeHtml(ev.nickname)} 在【${escapeHtml(ev.biomeName)}】钓起 <b>${escapeHtml(ev.weightKg)} kg</b> 的 ${escapeHtml(tierInfo.label)}「${escapeHtml(ev.fishName)}」</span>
      </div>
    `;
    el.classList.add('tf-live-toast--show');
    window.clearTimeout(el._hideTimer);
    el._hideTimer = window.setTimeout(() => {
      el.classList.remove('tf-live-toast--show');
    }, 6500);
  }

  function updateUrlParams(mutator) {
    try {
      const url = new URL(window.location.href);
      mutator(url.searchParams);
      const next = url.toString();
      if (next !== window.location.href) {
        window.history.replaceState({}, '', next);
      }
    } catch {}
  }

  async function fetchOverview(biomeId, opts) {
    const force = Boolean(opts && opts.force);
    if (!force && activeFetchController) return null;
    if (activeFetchController) {
      try { activeFetchController.abort(); } catch {}
    }
    const controller = typeof AbortController === 'function' ? new AbortController() : null;
    activeFetchController = controller;
    const seq = ++fetchSeq;
    try {
      const targetBiome = biomeId || selectedBiomeId;
      const qs = targetBiome ? `?biomeId=${encodeURIComponent(targetBiome)}` : '';
      const res = await fetch(`/api/events/trophy-fish${qs}`, {
        credentials: 'same-origin',
        cache: 'no-store',
        headers: { Accept: 'application/json' },
        signal: controller ? controller.signal : undefined,
      });
      if (!res.ok || seq !== fetchSeq) return null;
      const json = await res.json();
      if (seq !== fetchSeq) return null;
      data = json;
      if (!selectedBiomeId && json?.activeBiomeId) {
        selectedBiomeId = json.activeBiomeId;
      }
      const latest = (json?.recentEvents || []).find((e) => e.kind === 'world_record');
      if (latest) {
        const ageMs = latest.createdAt ? Math.max(0, Date.now() - Date.parse(latest.createdAt)) : Infinity;
        const isNewEvent = latest.id !== lastSeenEventId;
        if (isNewEvent && (lastSeenEventId !== null || ageMs <= 45_000)) {
          showWorldRecordToast(latest);
        }
        if (isNewEvent) {
          lastSeenEventId = latest.id;
          try { window.sessionStorage.setItem(TOAST_STORAGE_KEY, latest.id); } catch {}
        }
      }
      if (isEventViewActive) renderEventPanel();
      if (isWeeklyViewActive) renderWeeklyPanel();
      return json;
    } catch {
      return null;
    } finally {
      if (activeFetchController === controller) {
        activeFetchController = null;
      }
    }
  }

  // ============ 1. 赛事 → 每周巨物赛 ============
  function renderWeeklyPanel() {
    const root = document.getElementById(TOURN_ROOT_ID);
    if (!root) return;
    if (!data) {
      root.innerHTML = `<section class="tf-panel"><div class="tf-empty">正在读取每周巨物赛…</div></section>`;
      return;
    }
    const w = data.weekly;
    if (!w) {
      root.innerHTML = `<section class="tf-panel"><div class="tf-empty">当前暂无进行中的每周巨物赛。</div></section>`;
      return;
    }

    const myEntry = w.myEntry;
    const lbRows = (w.leaderboard || []).length
      ? w.leaderboard.map((row) => `
          <tr>
            <td class="tf-col-rank">${row.rank <= 3 ? `<span class="tf-rank-medal tf-rank-${row.rank}">#${row.rank}</span>` : `#${row.rank}`}</td>
            <td><strong>${escapeHtml(row.nickname)}</strong></td>
            <td class="tf-col-weight"><strong>${escapeHtml(row.weightKg)} kg</strong> ${tierBadge(row.tier)}</td>
            <td class="tf-col-time">${escapeHtml(fmtDateTime(row.caughtAt))}</td>
          </tr>
        `).join('')
      : `<tr><td colspan="4" class="tf-empty">本周还没有钓手上榜，快去【${escapeHtml(w.biomeName)}】钓起「${escapeHtml(w.fishName)}」抢占榜首。</td></tr>`;

    const rewardRows = (w.rewardTiers || []).map((t) => `
      <div class="tf-reward-row">
        <span class="tf-reward-rank">${escapeHtml(t.label)}</span>
        <span class="tf-reward-val">${escapeHtml(t.summary)}</span>
      </div>
    `).join('');

    const historyHtml = (data.weeklyHistory || []).length
      ? `
        <section class="tf-panel">
          <div class="tf-panel-head">
            <div>
              <h2>往期巨物赛战报</h2>
              <p>每周一北京时间 00:00 自动轮换目标鱼并结算上期排名奖励</p>
            </div>
          </div>
          <div class="tf-history-list">
            ${data.weeklyHistory.map((h) => {
              const top3 = (h.winners || []).slice(0, 3);
              return `
                <div class="tf-history-item">
                  <div class="tf-history-head">
                    <strong>${escapeHtml(h.weekKey)} · ${escapeHtml(h.fishName)}</strong>
                    <span class="tf-muted">${escapeHtml(h.biomeName)} · ${fmt(h.participantCount || 0)} 人参赛</span>
                  </div>
                  <div class="tf-history-winners">
                    ${top3.length
                      ? top3.map((win) => `<span>#${win.rank} ${escapeHtml(win.nickname)}（${(Number(win.weightGrams || 0) / 1000).toFixed(2)} kg）</span>`).join('')
                      : '<span class="tf-muted">本期无人上榜</span>'}
                  </div>
                </div>
              `;
            }).join('')}
          </div>
        </section>
      `
      : '';

    const nextHtml = `
      <div class="tf-shell">
        <section class="tf-summary-strip" aria-label="本周巨物赛概览">
          <div class="tf-summary-main">
            <span class="tf-overline">每周巨物锦标赛 · ${escapeHtml(w.weekKey)}</span>
            <h2>本周目标鱼：${escapeHtml(w.fishName)} ${rarityBadge(w.rarity)}</h2>
            <p>所属海域：<strong>${escapeHtml(w.biomeName)}</strong> · 本周内钓起目标鱼自动计入单条最重成绩，每周日 23:59 自动发奖</p>
          </div>
          <dl class="tf-summary-stats">
            <div>
              <dt>距离结算</dt>
              <dd>${escapeHtml(fmtCountdown(w.endsAt))}</dd>
            </div>
            <div>
              <dt>参赛人数</dt>
              <dd>${fmt(w.participantCount || 0)} 人</dd>
            </div>
            <div>
              <dt>我的本周最佳</dt>
              <dd>${myEntry ? `${escapeHtml(myEntry.weightKg)} kg（#${myEntry.rank}）` : '尚未钓获'}</dd>
            </div>
          </dl>
        </section>

        <div class="tf-toolbar">
          <span class="tf-muted">无需手动报名，在目标海域钓起「${escapeHtml(w.fishName)}」即自动参与称重排名</span>
          <div class="tf-toolbar-actions">
            <a class="secondary-button" href="/events?tab=trophy-fish">查看海域鱼王榜</a>
            <button type="button" class="secondary-button" id="tf-weekly-refresh-btn">刷新榜单</button>
          </div>
        </div>

        <div class="tf-two-col">
          <section class="tf-panel">
            <div class="tf-panel-head">
              <div>
                <h2>实时 TOP 20 榜单</h2>
                <p>按本周单条最重体重降序排列，同重按先钓获优先</p>
              </div>
            </div>
            <div class="tf-table-wrap">
              <table class="tf-table">
                <thead><tr><th>排名</th><th>钓手</th><th>最重体重</th><th>钓获时间</th></tr></thead>
                <tbody>${lbRows}</tbody>
              </table>
            </div>
          </section>

          <section class="tf-panel">
            <div class="tf-panel-head">
              <div>
                <h2>周赛排名奖励</h2>
                <p>结算后自动发放至账户与道具背包</p>
              </div>
            </div>
            <div class="tf-reward-list">${rewardRows}</div>
          </section>
        </div>

        ${historyHtml}
      </div>
    `;
    if (nextHtml !== lastWeeklyHtml || !root.firstElementChild) {
      lastWeeklyHtml = nextHtml;
      root.innerHTML = nextHtml;
    }
  }

  // ============ 2. 世界事件 → 巨物鱼王榜（海域鱼王榜 + 全服巨物墙） ============
  function renderBiomesPanel() {
    const biomes = data?.biomes || [];
    const activeId = selectedBiomeId || data?.activeBiomeId || '';
    const isBiomeSwitching = Boolean(activeId && data?.activeBiomeId && activeId !== data.activeBiomeId);
    const fishList = data?.biomeFish || [];

    const biomeButtons = biomes.map((b) => `
      <button type="button" class="tf-biome-btn ${b.id === activeId ? 'is-active' : ''}" data-tf-biome="${escapeHtml(b.id)}">
        ${escapeHtml(b.name)}
      </button>
    `).join('');

    const rows = isBiomeSwitching
      ? `<tr><td colspan="4" class="tf-empty">正在读取该海域鱼王纪录…</td></tr>`
      : fishList.length
      ? fishList.map((f) => {
          const rec = f.record;
          const mine = f.myBest;
          const statusHtml = rec && mine
            ? (mine.weightGrams >= rec.weightGrams
              ? '<span class="tf-record-holder-tag">当前纪录保持者</span>'
              : `<span class="tf-muted">距纪录差 ${((rec.weightGrams - mine.weightGrams) / 1000).toFixed(2)} kg</span>`)
            : '';
          return `
            <tr>
              <td>
                <div class="tf-fish-cell">
                  <strong>${escapeHtml(f.name)}</strong>
                  ${rarityBadge(f.rarity)}
                </div>
              </td>
              <td>
                ${rec
                  ? `<div class="tf-cell-main"><strong>${escapeHtml(rec.weightKg)} kg</strong> ${tierBadge(rec.tier)}</div><div class="tf-muted">保持者：${escapeHtml(rec.nickname)}</div>`
                  : '<span class="tf-muted">虚位以待</span>'}
              </td>
              <td>
                ${mine
                  ? `<div class="tf-cell-main"><strong>${escapeHtml(mine.weightKg)} kg</strong> ${tierBadge(mine.tier)}</div>${statusHtml}`
                  : '<span class="tf-muted">未钓获</span>'}
              </td>
              <td class="tf-col-num">${mine ? `${fmt(mine.trophyCount)} 条` : '—'}</td>
            </tr>
          `;
        }).join('')
      : `<tr><td colspan="4" class="tf-empty">该海域暂无鱼种记录。</td></tr>`;

    return `
      <section class="tf-panel">
        <div class="tf-panel-head">
          <div>
            <h2>海域全服鱼王纪录</h2>
            <p>钓起「巨物」或「传奇巨物」且打破全服纪录（超出原纪录 ≥1% 且 ≥0.05 kg）即自动发奖，不限每日次数</p>
          </div>
        </div>
        <div class="tf-biome-bar">${biomeButtons}</div>
        <div class="tf-table-wrap">
          <table class="tf-table">
            <thead><tr><th>鱼种</th><th>全服纪录</th><th>我的最高</th><th>巨物数</th></tr></thead>
            <tbody>${rows}</tbody>
          </table>
        </div>
      </section>
    `;
  }

  function renderFeedPanel() {
    const events = data?.recentEvents || [];
    if (!events.length) {
      return `<section class="tf-panel"><div class="tf-empty">暂无全服巨物动态，快去抛竿创造第一条纪录。</div></section>`;
    }
    const items = events.map((e) => {
      const isRecord = e.kind === 'world_record';
      return `
        <div class="tf-feed-item ${isRecord ? 'tf-feed-record' : 'tf-feed-legendary'}">
          <div class="tf-feed-head">
            <span class="tf-feed-tag">${isRecord ? '全服新纪录' : '传奇巨物'}</span>
            <strong>${escapeHtml(e.nickname)}</strong>
            <span class="tf-muted">在【${escapeHtml(e.biomeName)}】钓起</span>
            <strong>${escapeHtml(e.weightKg)} kg</strong>
            ${tierBadge(e.tier)}
            <strong>${escapeHtml(e.fishName)}</strong>
            ${rarityBadge(e.rarity)}
          </div>
          <div class="tf-feed-meta">
            ${e.prevWeightKg ? `<span>原纪录 ${escapeHtml(e.prevWeightKg)} kg</span>` : ''}
            ${e.rewardSummary ? `<span class="tf-feed-reward">破纪录奖励：${escapeHtml(e.rewardSummary)}</span>` : ''}
            <span class="tf-muted">${escapeHtml(fmtDateTime(e.createdAt))}</span>
          </div>
        </div>
      `;
    }).join('');
    return `
      <section class="tf-panel">
        <div class="tf-panel-head">
          <div>
            <h2>全服巨物墙</h2>
            <p>最近 40 条全服破纪录与传奇巨物钓获实况</p>
          </div>
        </div>
        <div class="tf-feed-list">${items}</div>
      </section>
    `;
  }

  function renderEventPanel() {
    const root = document.getElementById(EVENT_ROOT_ID);
    if (!root) return;
    if (!data) {
      root.innerHTML = `<section class="tf-panel"><div class="tf-empty">正在读取巨物鱼王榜…</div></section>`;
      return;
    }

    const ps = data.playerStats || { heldRecords: 0, totalTrophies: 0, todayRewardCount: 0 };
    const rewardSummary = data.worldRecordRewardSummary || '神话结晶×1 + 传说结晶×2 + 灯塔免费抽奖×1 + 炉岩碳×3';
    const myTodayRewards = data.myTodayRewards || [];
    const bodyHtml = activeEventSubTab === 'biomes' ? renderBiomesPanel() : renderFeedPanel();

    const myTodayRewardsHtml = myTodayRewards.length
      ? `
        <div class="tf-today-reward-list">
          ${myTodayRewards.map((item) => `
            <div class="tf-today-reward-row">
              <div class="tf-today-reward-left">
                ${tierBadge(item.tier)}
                <strong>${escapeHtml(item.fishName)}</strong>
                ${rarityBadge(item.rarity)}
                <span class="tf-muted">（${escapeHtml(item.biomeName)} · ${escapeHtml(item.weightKg)} kg${item.prevWeightKg ? `，原纪录 ${escapeHtml(item.prevWeightKg)} kg` : ''}）</span>
              </div>
              <div class="tf-today-reward-right">
                <span class="tf-feed-reward">+${escapeHtml(item.rewardSummary)}</span>
                <span class="tf-muted">${escapeHtml(fmtDateTime(item.createdAt))}</span>
              </div>
            </div>
          `).join('')}
        </div>
      `
      : `<div class="tf-today-reward-empty">今日暂未触发巨物破纪录领奖，钓起「巨物」或「传奇巨物」并刷新全服纪录即可领取。</div>`;

    const nextHtml = `
      <div class="tf-shell">
        <section class="tf-summary-strip" aria-label="我的巨物统计">
          <div class="tf-summary-main">
            <span class="tf-overline">全服称重排行</span>
            <h2>巨物称重 & 海域鱼王榜</h2>
            <p>每次抛竿自动称重并划分普通 / 肥硕 / 巨物 / 传奇巨物 4 档品相，钓起巨物破纪录即得统一奖励</p>
          </div>
          <dl class="tf-summary-stats">
            <div>
              <dt>持有全服纪录</dt>
              <dd>${fmt(ps.heldRecords)} 项</dd>
            </div>
            <div>
              <dt>累计钓获巨物</dt>
              <dd>${fmt(ps.totalTrophies)} 条</dd>
            </div>
            <div>
              <dt>今日破纪录领奖</dt>
              <dd>${fmt(ps.todayRewardCount)} 次</dd>
            </div>
          </dl>
        </section>

        <section class="tf-panel tf-record-guide-panel" aria-label="巨物破纪录即时奖励与今日领奖记录">
          <div class="tf-panel-head tf-panel-head-inline">
            <div>
              <h2>巨物破纪录即时奖励（不限次数）</h2>
              <p>钓起 <strong>巨物</strong> 或 <strong>传奇巨物</strong> 且打破全服纪录（超出原纪录 ≥1% 且 ≥0.05 kg），不分鱼类品质统一发放一份奖励</p>
            </div>
            <span class="tf-guide-quota">统一奖励：${escapeHtml(rewardSummary)}</span>
          </div>
          <div class="tf-today-reward-box">
            <div class="tf-today-reward-title">
              <strong>我今日的破纪录领奖内容</strong>
              <span class="tf-muted">共 ${fmt(myTodayRewards.length)} 份</span>
            </div>
            ${myTodayRewardsHtml}
          </div>
        </section>

        <div class="tf-toolbar">
          <div class="segmented-control" role="group" aria-label="巨物鱼王榜视图">
            <button type="button" aria-pressed="${activeEventSubTab === 'biomes' ? 'true' : 'false'}" data-tf-subtab="biomes">海域鱼王榜</button>
            <button type="button" aria-pressed="${activeEventSubTab === 'feed' ? 'true' : 'false'}" data-tf-subtab="feed">全服巨物墙</button>
          </div>
          <div class="tf-toolbar-actions">
            <a class="secondary-button" href="/tournaments?type=trophy-weekly">前往每周巨物赛</a>
            <button type="button" class="secondary-button" id="tf-refresh-btn">刷新</button>
          </div>
        </div>

        ${bodyHtml}
      </div>
    `;
    if (nextHtml !== lastEventHtml || !root.firstElementChild) {
      lastEventHtml = nextHtml;
      root.innerHTML = nextHtml;
    }
  }

  function bindEventRootDelegation(root) {
    if (root.dataset.tfDelegated) return;
    root.dataset.tfDelegated = '1';
    root.addEventListener('click', (e) => {
      const target = e.target instanceof Element ? e.target : null;
      if (!target) return;
      if (target.closest('#tf-refresh-btn')) {
        fetchOverview(selectedBiomeId, { force: true });
        return;
      }
      const subBtn = target.closest('[data-tf-subtab]');
      if (subBtn) {
        const nextSub = subBtn.getAttribute('data-tf-subtab') || 'biomes';
        if (nextSub !== activeEventSubTab) {
          activeEventSubTab = nextSub;
          renderEventPanel();
        }
        return;
      }
      const biomeBtn = target.closest('[data-tf-biome]');
      if (biomeBtn) {
        const bid = biomeBtn.getAttribute('data-tf-biome');
        if (bid && (bid !== selectedBiomeId || data?.activeBiomeId !== bid)) {
          selectedBiomeId = bid;
          renderEventPanel();
          fetchOverview(bid, { force: true });
        }
      }
    });
  }

  function bindWeeklyRootDelegation(root) {
    if (root.dataset.tfDelegated) return;
    root.dataset.tfDelegated = '1';
    root.addEventListener('click', (e) => {
      const target = e.target instanceof Element ? e.target : null;
      if (!target) return;
      if (target.closest('#tf-weekly-refresh-btn')) {
        fetchOverview(selectedBiomeId, { force: true });
      }
    });
  }

  // ============ 3. Mount into 世界事件 (.events-page) ============
  function setOtherEventChildrenHidden(eventsPage, hidden) {
    Array.from(eventsPage.children).forEach((child) => {
      if (child.classList?.contains('world-event-tabs') || child.id === EVENT_ROOT_ID) return;
      child.style.display = hidden ? 'none' : '';
    });
  }

  function openEventTab() {
    const eventsPage = document.querySelector('.events-page');
    const tabBar = eventsPage?.querySelector('.world-event-tabs');
    if (!eventsPage || !tabBar) return;
    isEventViewActive = true;
    // Clear conflicting world-event URL params BEFORE dispatching tab event so observers never ping-pong
    updateUrlParams((params) => {
      params.delete('event');
      params.set('tab', 'trophy-fish');
    });
    window.dispatchEvent(new CustomEvent('reelax:world-event-tab', { detail: { active: 'trophy-fish' } }));
    tabBar.querySelectorAll('button[role="tab"]').forEach((btn) => {
      btn.setAttribute('aria-selected', btn.hasAttribute(EVENT_TAB_ATTR) ? 'true' : 'false');
    });
    setOtherEventChildrenHidden(eventsPage, true);
    let root = document.getElementById(EVENT_ROOT_ID);
    if (!root) {
      root = document.createElement('div');
      root.id = EVENT_ROOT_ID;
      lastEventHtml = '';
      tabBar.insertAdjacentElement('afterend', root);
    }
    bindEventRootDelegation(root);
    root.style.display = '';
    renderEventPanel();
    fetchOverview(selectedBiomeId, { force: true });
  }

  function closeEventTab(restoreNative) {
    isEventViewActive = false;
    const root = document.getElementById(EVENT_ROOT_ID);
    if (root) root.style.display = 'none';
    if (restoreNative) {
      updateUrlParams((params) => {
        if (params.get('tab') === 'trophy-fish') params.delete('tab');
        if (params.get('event') === 'golden-tide') params.delete('event');
      });
      const eventsPage = document.querySelector('.events-page');
      if (eventsPage) {
        Array.from(eventsPage.children).forEach((child) => {
          if (child.classList?.contains('world-event-tabs') || child.id === EVENT_ROOT_ID || child.id === 'golden-tide-root') return;
          child.style.display = '';
        });
      }
    }
  }

  function ensureEventsTab() {
    if (!window.location.pathname.startsWith('/events')) {
      isEventViewActive = false;
      return;
    }
    const eventsPage = document.querySelector('.events-page');
    const tabBar = eventsPage?.querySelector('.world-event-tabs');
    if (!eventsPage || !tabBar) {
      isEventViewActive = false;
      return;
    }

    let tabBtn = tabBar.querySelector(`button[${EVENT_TAB_ATTR}]`);
    if (!tabBtn) {
      tabBtn = document.createElement('button');
      tabBtn.type = 'button';
      tabBtn.setAttribute('role', 'tab');
      tabBtn.setAttribute('aria-selected', 'false');
      tabBtn.setAttribute(EVENT_TAB_ATTR, '1');
      tabBtn.innerHTML = `${TROPHY_SVG}<span>巨物鱼王榜</span>`;
      tabBtn.addEventListener('click', (e) => {
        e.preventDefault();
        e.stopPropagation();
        openEventTab();
      });
      tabBar.appendChild(tabBtn);
    }

    tabBar.querySelectorAll(`button[role="tab"]:not([${EVENT_TAB_ATTR}])`).forEach((btn) => {
      if (btn.dataset.tfBound) return;
      btn.dataset.tfBound = '1';
      btn.addEventListener('click', () => {
        const isGoldenTide = btn.hasAttribute('data-golden-tide-tab');
        tabBtn.setAttribute('aria-selected', 'false');
        closeEventTab(!isGoldenTide);
      });
    });

    const urlTab = new URLSearchParams(window.location.search).get('tab');
    if (urlTab === 'trophy-fish' && !isEventViewActive) {
      openEventTab();
    }
  }

  // ============ 4. Mount into 赛事 (.tournament-page) ============
  function setOtherTournamentChildrenHidden(tournPage, hidden) {
    Array.from(tournPage.children).forEach((child) => {
      if (child.classList?.contains('page-heading') || child.classList?.contains('tournament-type-switch') || child.id === TOURN_ROOT_ID) return;
      child.style.display = hidden ? 'none' : '';
    });
  }

  function openWeeklyTournamentTab() {
    const tournPage = document.querySelector('.tournament-page');
    const switcher = tournPage?.querySelector('.tournament-type-switch');
    if (!tournPage || !switcher) return;
    isWeeklyViewActive = true;
    switcher.querySelectorAll('button').forEach((btn) => {
      btn.setAttribute('aria-pressed', btn.hasAttribute(TOURN_TAB_ATTR) ? 'true' : 'false');
    });
    setOtherTournamentChildrenHidden(tournPage, true);
    let root = document.getElementById(TOURN_ROOT_ID);
    if (!root) {
      root = document.createElement('div');
      root.id = TOURN_ROOT_ID;
      lastWeeklyHtml = '';
      switcher.insertAdjacentElement('afterend', root);
    }
    bindWeeklyRootDelegation(root);
    root.style.display = '';
    updateUrlParams((params) => {
      params.set('type', 'trophy-weekly');
    });
    renderWeeklyPanel();
    fetchOverview(selectedBiomeId, { force: true });
  }

  function closeWeeklyTournamentTab() {
    isWeeklyViewActive = false;
    updateUrlParams((params) => {
      if (params.get('type') === 'trophy-weekly') params.delete('type');
    });
    const root = document.getElementById(TOURN_ROOT_ID);
    if (root) root.style.display = 'none';
    const tournPage = document.querySelector('.tournament-page');
    if (tournPage) {
      setOtherTournamentChildrenHidden(tournPage, false);
    }
  }

  function ensureTournamentTab() {
    if (!window.location.pathname.startsWith('/tournaments')) {
      isWeeklyViewActive = false;
      return;
    }
    const tournPage = document.querySelector('.tournament-page');
    const switcher = tournPage?.querySelector('.tournament-type-switch');
    if (!tournPage || !switcher) {
      isWeeklyViewActive = false;
      return;
    }

    let tabBtn = switcher.querySelector(`button[${TOURN_TAB_ATTR}]`);
    if (!tabBtn) {
      tabBtn = document.createElement('button');
      tabBtn.type = 'button';
      tabBtn.setAttribute('aria-pressed', isWeeklyViewActive ? 'true' : 'false');
      tabBtn.setAttribute(TOURN_TAB_ATTR, '1');
      tabBtn.innerHTML = `${TROPHY_SVG}<span>每周巨物赛</span>`;
      tabBtn.addEventListener('click', (e) => {
        e.preventDefault();
        e.stopPropagation();
        openWeeklyTournamentTab();
      });
      switcher.appendChild(tabBtn);
    }

    switcher.querySelectorAll(`button:not([${TOURN_TAB_ATTR}])`).forEach((btn) => {
      if (btn.dataset.tfTournBound) return;
      btn.dataset.tfTournBound = '1';
      btn.addEventListener('click', () => {
        tabBtn.setAttribute('aria-pressed', 'false');
        closeWeeklyTournamentTab();
      });
    });

    const urlType = new URLSearchParams(window.location.search).get('type');
    if (urlType === 'trophy-weekly' && !isWeeklyViewActive) {
      openWeeklyTournamentTab();
    }
  }

  window.addEventListener('reelax:world-event-tab', (e) => {
    if (e.detail?.active !== 'trophy-fish' && isEventViewActive) {
      closeEventTab(false);
    }
  });

  let rafScheduled = false;
  function scheduleSync() {
    if (rafScheduled) return;
    rafScheduled = true;
    requestAnimationFrame(() => {
      rafScheduled = false;
      ensureEventsTab();
      ensureTournamentTab();
    });
  }

  function init() {
    const target = document.getElementById('root') || document.body;
    const observer = new MutationObserver((records) => {
      for (const r of records) {
        const node = r.target;
        if (
          node instanceof Element
          && (
            node.closest(`#${EVENT_ROOT_ID}`)
            || node.closest(`#${TOURN_ROOT_ID}`)
            || node.closest('#golden-tide-root')
            || node.id === TOAST_ID
          )
        ) {
          continue;
        }
        scheduleSync();
        return;
      }
    });
    observer.observe(target, { childList: true, subtree: true });
    window.addEventListener('popstate', scheduleSync);
    scheduleSync();
    // Initial fetch shortly after load so baseline event ID is ready immediately
    window.setTimeout(() => {
      if (document.visibilityState === 'visible') {
        fetchOverview(selectedBiomeId);
      }
    }, 1500);
    window.setInterval(() => {
      if (document.visibilityState !== 'visible') return;
      pollTicks += 1;
      if (isEventViewActive || isWeeklyViewActive || pollTicks % 3 === 0) {
        fetchOverview(selectedBiomeId);
      }
    }, 15_000);
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
