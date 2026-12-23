(function () {
  if (window.__REELAX_TIDE_ECOLOGY_LOADED__) return;
  window.__REELAX_TIDE_ECOLOGY_LOADED__ = true;

  const FISHING_PANEL_ID = 'te-fishing-panel';
  const FISHPEDIA_BANNER_ID = 'te-fishpedia-banner';
  const pages = window.__REELAX_SIDEBAR__;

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

  const RARITY_COLORS = {
    common: '#94a3b8',
    uncommon: '#22c55e',
    fine: '#3b82f6',
    rare: '#a855f7',
    epic: '#ec4899',
    legendary: '#f59e0b',
    mythic: '#ef4444',
    exotic: '#06b6d4',
    arcane: '#eab308',
  };

  const state = {
    overview: null,
    overviewFetchedAt: 0,
    overviewLoading: false,
    bondsData: null,
    bondsFetchedAt: 0,
    bondsLoading: false,
    switchingStance: false,
    switchingBiomeId: null,
    statusMessage: null,
    statusKind: 'info',
    page: null, // 'migration' | 'bonds' | null
    bondFilter: 'all', // 'all' | 'unlocked' | 'incomplete' | 'tier2'
  };

  function esc(str) {
    return String(str ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function fmtCountdown(targetIso) {
    const ms = Math.max(0, Date.parse(targetIso || '') - Date.now());
    const totalSec = Math.floor(ms / 1000);
    const h = Math.floor(totalSec / 3600);
    const m = Math.floor((totalSec % 3600) / 60);
    const s = totalSec % 60;
    const pad = (n) => String(n).padStart(2, '0');
    return h > 0 ? `${pad(h)}:${pad(m)}:${pad(s)}` : `${pad(m)}:${pad(s)}`;
  }

  function fmtClockRange(startIso, endIso) {
    try {
      const fmt = new Intl.DateTimeFormat('zh-CN', {
        timeZone: 'Asia/Shanghai',
        hour: '2-digit',
        minute: '2-digit',
        hour12: false,
      });
      return `${fmt.format(new Date(startIso))} – ${fmt.format(new Date(endIso))}`;
    } catch {
      return '';
    }
  }

  function summarizeBonuses(summary) {
    if (!summary) return '暂无已激活共鸣';
    const parts = [];
    if (summary.xpBonusPct > 0) parts.push(`经验 +${summary.xpBonusPct}%`);
    if (summary.goldBonusPct > 0) parts.push(`金币 +${summary.goldBonusPct}%`);
    if (summary.weightBonusPct > 0) parts.push(`体重 +${summary.weightBonusPct}%`);
    if (summary.treasureBonusPct > 0) parts.push(`寻宝 +${summary.treasureBonusPct}%`);
    if (summary.highRarityBonusPct > 0) parts.push(`寻秘 +${summary.highRarityBonusPct}%`);
    return parts.length > 0 ? parts.join(' · ') : '点亮任意 1 组图鉴即可永久生效';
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
    if (state.overviewLoading) return;
    if (!force && state.overview && Date.now() - state.overviewFetchedAt < 35_000) return;
    state.overviewLoading = true;
    state.overviewError = null;
    try {
      const data = await apiJson('/api/fishing/ecology-overview', { method: 'GET' });
      state.overview = data;
      state.overviewFetchedAt = Date.now();
    } catch (err) {
      state.overviewError = err.message || '无法读取海域数据';
    } finally {
      state.overviewLoading = false;
      renderAll();
    }
  }

  async function fetchBonds(force) {
    if (state.bondsLoading) return;
    if (!force && state.bondsData && Date.now() - state.bondsFetchedAt < 20_000) return;
    state.bondsLoading = true;
    state.bondsError = null;
    renderPage();
    try {
      const data = await apiJson('/api/fishpedia/bonds', { method: 'GET' });
      state.bondsData = data;
      state.bondsFetchedAt = Date.now();
      if (state.overview && data?.summary) {
        state.overview.bondSummary = data.summary;
      }
    } catch (err) {
      state.bondsError = err.message || '加载图鉴羁绊失败';
    } finally {
      state.bondsLoading = false;
      renderAll();
    }
  }

  async function handleSwitchStance(stanceId) {
    if (state.switchingStance || !state.overview) return;
    if (state.overview.compass?.activeStanceId === stanceId) return;
    state.switchingStance = true;
    state.statusMessage = null;
    renderFishingPanel();
    try {
      const nextCompass = await apiJson('/api/fishing/tide-compass', {
        method: 'POST',
        body: JSON.stringify({ stanceId }),
      });
      state.overview.compass = nextCompass;
      state.statusKind = 'success';
      state.statusMessage = `已切换至「${nextCompass.activeStance?.name || stanceId}」（${nextCompass.activeStance?.benefitText || ''}）`;
      if (typeof window.__REELAX_REFRESH_FISHING_STATE__ === 'function') {
        try {
          window.__REELAX_REFRESH_FISHING_STATE__();
        } catch {}
      }
    } catch (err) {
      state.statusKind = 'error';
      state.statusMessage = err instanceof Error ? err.message : '切换失败，请稍后再试';
    } finally {
      state.switchingStance = false;
      renderFishingPanel();
    }
  }

  async function handleTravelToBiome(biomeId) {
    if (state.switchingBiomeId) return;
    state.switchingBiomeId = biomeId;
    state.travelError = null;
    renderPage();
    try {
      await pages.travel(biomeId);
      await fetchOverview(true);
    } catch (err) {
      state.travelError = err.message || '切换海域失败';
    } finally {
      state.switchingBiomeId = null;
      renderPage();
    }
  }

  const SIDEBAR_MIG_ID = 'tide-migration';
  const SIDEBAR_BONDS_ID = 'fishpedia-bonds';
  const SIDEBAR_MIG_ICON = '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2 12c3-4 6-4 9 0s6 4 9 0"/><path d="M2 17c3-4 6-4 9 0s6 4 9 0"/><path d="M2 7c3-4 6-4 9 0s6 4 9 0"/></svg>';
  const SIDEBAR_BONDS_ICON = '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71"/><path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71"/></svg>';

  function syncSidebarItems() {
    if (!window.__REELAX_SIDEBAR__) return;
    const ov = state.overview;
    const curMig = ov?.migration?.activeOnCurrentBiome;
    const migCount = (ov?.migration?.active || []).length;
    const bondSummary = state.bondsData?.summary || ov?.bondSummary;
    const bondUnlocked = bondSummary?.unlockedTier1Count ?? 0;
    const bondTotal = bondSummary?.totalBonds ?? 16;

    window.__REELAX_SIDEBAR__.update(SIDEBAR_MIG_ID, {
      badge: curMig ? curMig.name : (migCount > 0 ? `${migCount} 处` : ''),
      dot: Boolean(curMig),
      dotLabel: curMig ? `当前海域正处于「${curMig.name}」` : '',
    });
    window.__REELAX_SIDEBAR__.update(SIDEBAR_BONDS_ID, {
      badge: bondSummary ? `${bondUnlocked}/${bondTotal}` : '',
    });
  }

  function showPage(kind, params) {
    state.page = kind;
    if (kind === 'bonds') {
      const filter = params.get('tab');
      state.bondFilter = ['unlocked', 'tier2', 'incomplete'].includes(filter) ? filter : 'all';
      void fetchBonds(false);
    } else {
      state.travelError = null;
      void fetchOverview(true);
    }
    renderPage();
  }

  function hidePage() {
    state.page = null;
  }

  function renderFishingPanel() {
    const configBody = document.querySelector('.tool-panel.config-panel .config-body');
    const existing = document.getElementById(FISHING_PANEL_ID);
    if (!configBody) {
      if (existing) existing.remove();
      return;
    }

    let panel = existing;
    if (!panel) {
      panel = document.createElement('div');
      panel.id = FISHING_PANEL_ID;
      panel.className = 'te-fishing-panel';
      panel.setAttribute('data-te-ui', '1');
      configBody.appendChild(panel);
    } else if (panel.parentElement !== configBody) {
      configBody.appendChild(panel);
    }

    if (!state.overview) {
      panel.innerHTML = `<div class="te-loading">正在读取潮汐罗盘与海域生态…</div>`;
      return;
    }

    const { compass } = state.overview;
    const activeStance = compass?.activeStance;
    const cooldownMs = compass?.nextSwitchAt
      ? Math.max(0, Date.parse(compass.nextSwitchAt) - Date.now())
      : 0;
    const cooldownLabel = cooldownMs > 0 ? `冷却 ${fmtCountdown(compass.nextSwitchAt)}` : '随时免费切换';

    const stancesHtml = (compass?.stances || []).map((st) => {
      const isActive = st.id === compass.activeStanceId;
      const disabled = state.switchingStance || (!isActive && st.id !== 'balanced' && cooldownMs > 0);
      return `
        <button
          type="button"
          class="te-stance-btn${isActive ? ' is-active' : ''}"
          data-te-stance="${esc(st.id)}"
          title="${esc(st.name)}：${esc(st.benefitText)}（${esc(st.tradeoffText)}）"
          ${disabled ? 'disabled' : ''}
        >
          <span>${esc(st.shortName)}</span>
        </button>
      `;
    }).join('');

    const statusHtml = state.statusMessage
      ? `<div class="te-toast te-toast--${esc(state.statusKind)}">${esc(state.statusMessage)}</div>`
      : '';

    panel.innerHTML = `
      <div class="te-compass-box">
        <div class="te-row-head">
          <span class="te-title">
            <strong>潮汐罗盘</strong>
            <span class="te-tag te-tag--free">免费流派</span>
          </span>
          <span class="te-muted" data-te-compass-cd>${esc(cooldownLabel)}</span>
        </div>
        <div class="te-stance-row">${stancesHtml}</div>
        <div class="te-stance-desc">
          <b>${esc(activeStance?.name || '平潮指针')}</b>：${esc(activeStance?.benefitText || '全项基准')}
          ${activeStance && activeStance.id !== 'balanced' ? `<span class="te-tradeoff">（${esc(activeStance.tradeoffText)}）</span>` : ''}
        </div>
      </div>
      ${statusHtml}
    `;

    panel.querySelectorAll('[data-te-stance]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const sid = btn.getAttribute('data-te-stance');
        if (sid) void handleSwitchStance(sid);
      });
    });
    syncSidebarItems();
  }

  function renderFishpediaBanner() {
    const existing = document.getElementById(FISHPEDIA_BANNER_ID);
    if (existing) existing.remove();
    syncSidebarItems();
  }

  function renderPage() {
    if (state.page === 'migration') {
      const mig = state.overview?.migration;
      const curRange = mig ? fmtClockRange(mig.startsAt, mig.endsAt) : '';
      const nextRange = mig?.upcoming ? fmtClockRange(mig.upcoming.startsAt, mig.upcoming.endsAt) : '';
      const countdown = mig?.endsAt ? fmtCountdown(mig.endsAt) : '--:--';

      const cardsHtml = (mig?.active || []).map((entry) => {
        const isSwitching = state.switchingBiomeId === entry.biomeId;
        let actionHtml = '';
        if (entry.isCurrentBiome) {
          actionHtml = `<span class="te-tag te-tag--active">当前所在海域 · 生效中</span>`;
        } else if (entry.isUnlocked) {
          actionHtml = `<button type="button" class="primary-button te-travel-btn" data-te-travel="${esc(entry.biomeId)}" ${state.switchingBiomeId ? 'disabled' : ''}>${isSwitching ? '切换中…' : '前往钓鱼'}</button>`;
        } else {
          const req = entry.requiredReincarnationRound > 0
            ? `需 ${entry.requiredReincarnationRound}转 Lv.${entry.requiredLevel}`
            : `需 Lv.${entry.requiredLevel}`;
          actionHtml = `<span class="te-tag">未解锁（${esc(req)}）</span>`;
        }
        return `
          <article class="te-mig-card${entry.isCurrentBiome ? ' is-here' : ''}">
            ${/^b_\d+$/.test(entry.biomeId) ? `<img src="/illustrations/biomes/${entry.biomeId}.webp" alt="" />` : ''}
            <div class="te-mig-card-top">
              <div>
                <span class="te-tag te-tag--phen">${esc(entry.badge)}</span>
                <h4>${esc(entry.biomeName)} · ${esc(entry.name)}</h4>
              </div>
              ${actionHtml}
            </div>
            <p class="te-mig-effect"><strong>${esc(entry.shortEffect)}</strong></p>
            <p class="te-mig-desc">${esc(entry.description)}</p>
          </article>
        `;
      }).join('');

      const upcomingHtml = (mig?.upcoming?.entries || []).map((u) => `
        <span class="te-upcoming-pill"><b>${esc(u.biomeName)}</b> · ${esc(u.name)}（${esc(u.shortEffect)}）</span>
      `).join('');

      const root = pages.render(SIDEBAR_MIG_ID, {
        subtitle: mig ? `每 2 小时轮换 · 本轮 ${esc(curRange)}` : '每 2 小时轮换迁徙海域',
        meta: mig ? `剩余 <b data-te-mig-timer>${esc(countdown)}</b>` : '',
        error: state.overviewError,
        retry: () => fetchOverview(true),
        body: `
          ${state.travelError ? `<p role="alert" class="explore-error">${esc(state.travelError)}</p>` : ''}
          <div class="te-mig-grid">${cardsHtml || (state.overviewLoading ? '正在读取海域信息…' : '本轮暂无迁徙')}</div>
          ${upcomingHtml ? `<section class="te-upcoming-box">
            <h2 class="te-upcoming-title">下轮迁徙 · ${esc(nextRange)}</h2>
            <div class="te-upcoming-list">${upcomingHtml}</div>
          </section>` : ''}`,
      });
      root?.querySelectorAll('[data-te-travel]').forEach(btn => {
        btn.onclick = () => handleTravelToBiome(btn.dataset.teTravel);
      });
      return;
    }

    if (state.page === 'bonds') {
      const data = state.bondsData;
      const summary = data?.summary || state.overview?.bondSummary;
      const bonds = data?.bonds || [];
      const filtered = bonds.filter((b) => {
        if (state.bondFilter === 'unlocked') return b.tier1Unlocked;
        if (state.bondFilter === 'incomplete') return !b.tier1Unlocked;
        if (state.bondFilter === 'tier2') return b.tier1Unlocked && !b.tier2Unlocked;
        return true;
      });

      const statsHtml = summary ? `
        <div class="te-bond-summary">
          <div><span>钓鱼经验</span><b>+${summary.xpBonusPct}%</b></div>
          <div><span>直接金币</span><b>+${summary.goldBonusPct}%</b></div>
          <div><span>鱼体重</span><b>+${summary.weightBonusPct}%</b></div>
          <div><span>寻宝权重</span><b>+${summary.treasureBonusPct}%</b></div>
          <div><span>寻秘权重</span><b>+${summary.highRarityBonusPct}%</b></div>
        </div>
      ` : '';

      const filters = [
        { id: 'all', label: '全部' },
        { id: 'unlocked', label: '已点亮' },
        { id: 'tier2', label: '待升二阶' },
        { id: 'incomplete', label: '未点亮' },
      ];
      const cardsHtml = state.bondsLoading && !bonds.length
        ? `<div class="te-loading">正在载入 16 组生态图鉴羁绊…</div>`
        : filtered.length === 0
          ? `<div class="te-loading">当前筛选条件下暂无羁绊条目。</div>`
          : filtered.map((b) => {
              const diffTag = b.difficultyLabel
                ? `<span class="te-tag te-tag--diff-${esc(b.difficulty || 'starter')}">${esc(b.difficultyLabel)}</span>`
                : '';
              const badge = b.tier2Unlocked
                ? `<span class="te-tag te-tag--tier2">二阶巨物共鸣 · ${esc(b.bonusLabel)} +${b.tier2BonusPct}%</span>`
                : b.tier1Unlocked
                  ? `<span class="te-tag te-tag--active">一阶精通已激活 · ${esc(b.bonusLabel)} +${b.tier1BonusPct}%</span>`
                  : `<span class="te-tag">未激活 · ${esc(b.bonusLabel)} +${b.tier1BonusPct}% / 二阶 +${b.tier2BonusPct}%</span>`;
              const fishHtml = b.fishes.map((f) => {
                const rc = RARITY_COLORS[f.rarity] || '#94a3b8';
                const rl = RARITY_LABELS[f.rarity] || f.rarity;
                const req = Number(f.requiredCatches ?? 1);
                const cur = Number(f.totalCaught ?? 0);
                const done = Boolean(f.completed ?? f.discovered);
                const isTrophy = Boolean(f.isTrophyOrBetter);
                const progressText = isTrophy ? '★' : done ? '✓' : `${Math.min(cur, req)}/${req}`;
                return `
                  <span class="te-fish-pill${done ? ' is-got' : ''}${isTrophy ? ' is-plump' : ''}" title="${esc(f.biomeName)} · ${esc(rl)} · 累计钓获 ${cur}/${req} 条${f.bestWeightKg ? ` · 最重 ${f.bestWeightKg} kg` : ''}">
                    <i style="background:${rc}"></i>
                    <b>${esc(f.name)}</b>
                    <small>${esc(f.biomeName)}</small>
                    <em>${esc(progressText)}</em>
                  </span>
                `;
              }).join('');
              return `
                <article class="te-bond-card${b.tier2Unlocked ? ' is-t2' : b.tier1Unlocked ? ' is-t1' : ''}">
                  <div class="te-bond-head">
                    <div>
                      <h4>${esc(b.name)} ${diffTag}</h4>
                      <p>${esc(b.themeDesc)}</p>
                    </div>
                    ${badge}
                  </div>
                  <div class="te-bond-progress">
                    <span>一阶精通达标：<b>${b.completedCount ?? b.discoveredCount} / ${b.totalFishCount}</b></span>
                    <span>二阶巨物纪录：<b>${b.trophyCount ?? 0} / ${b.tier2RequiredTrophies ?? 4}</b></span>
                  </div>
                  <div class="te-fish-list">${fishHtml}</div>
                </article>
              `;
            }).join('');

      pages.render(SIDEBAR_BONDS_ID, {
        subtitle: '累计钓获达标后自动激活，收集巨物可升至二阶',
        meta: summary ? `已点亮 ${Number(summary.unlockedTier1Count)} / ${Number(summary.totalBonds || bonds.length)}` : '',
        tabs: filters.map(f => [f.id, f.label]), active: state.bondFilter,
        error: state.bondsError, retry: () => fetchBonds(true),
        body: `${statsHtml}
          <details class="explore-guide">
            <summary>羁绊激活条件</summary>
            <p>每组 8 种鱼全部达标后激活一阶，累计钓获无需消耗鱼获。普通至精良各 50 条，稀有、史诗各 20 条，传说 8 条，神话 3 条，奇异 2 条，奥秘 1 条。</p>
            <p>其中 4 种钓到巨物或传奇巨物后，二阶加成翻倍。</p>
          </details>
          <div class="te-bond-grid">${cardsHtml}</div>`,
      });
    }
  }

  function renderAll() {
    renderFishingPanel();
    renderFishpediaBanner();
    if (state.page) renderPage();
  }

  function updateTimersTick() {
    if (!state.overview) return;
    const mig = state.overview.migration;
    if (mig?.endsAt) {
      const remaining = Date.parse(mig.endsAt) - Date.now();
      if (remaining <= 0) {
        void fetchOverview(true);
        return;
      }
      const txt = fmtCountdown(mig.endsAt);
      document.querySelectorAll('[data-te-mig-timer]').forEach((el) => {
        if (el.tagName === 'B') {
          el.textContent = txt;
        } else {
          const suffix = el.textContent && el.textContent.includes('全部') ? ' · 查看全部' : ' · 查看/前往';
          el.textContent = `${txt}${suffix}`;
        }
      });
    }
    const compass = state.overview.compass;
    if (compass?.nextSwitchAt) {
      const cdEl = document.querySelector('[data-te-compass-cd]');
      const left = Date.parse(compass.nextSwitchAt) - Date.now();
      if (left <= 0) {
        compass.nextSwitchAt = null;
        renderFishingPanel();
      } else if (cdEl) {
        cdEl.textContent = `冷却 ${fmtCountdown(compass.nextSwitchAt)}`;
      }
    }
  }

  function initSidebarEntries() {
    if (window.__REELAX_SIDEBAR__) {
      window.__REELAX_SIDEBAR__.register({
        id: SIDEBAR_MIG_ID,
        group: 'explore',
        order: 40,
        label: '鱼群迁徙',
        title: '自然鱼群迁徙（每 2 小时轮换海域异象与前往钓鱼）',
        iconSvg: SIDEBAR_MIG_ICON,
        onSidebarReady: () => { if (!state.overview) void fetchOverview(false); },
        onShow: params => showPage('migration', params),
        onHide: hidePage,
      });
      window.__REELAX_SIDEBAR__.register({
        id: SIDEBAR_BONDS_ID,
        group: 'explore',
        order: 50,
        label: '图鉴羁绊',
        title: '生态图鉴羁绊（16 组零消耗永久收集共鸣）',
        iconSvg: SIDEBAR_BONDS_ICON,
        onShow: params => showPage('bonds', params),
        onHide: hidePage,
      });
      syncSidebarItems();
    }
  }

  let mountScheduled = false;
  function checkMount() {
    mountScheduled = false;
    const onFishing = Boolean(document.querySelector('.tool-panel.config-panel .config-body'));
    const oldBanner = document.getElementById(FISHPEDIA_BANNER_ID);
    if (oldBanner) oldBanner.remove();

    if (onFishing && !document.getElementById(FISHING_PANEL_ID)) {
      renderFishingPanel();
      void fetchOverview(false);
    }
  }

  function scheduleCheck() {
    if (mountScheduled) return;
    mountScheduled = true;
    window.requestAnimationFrame(checkMount);
  }

  const observer = new MutationObserver((mutations) => {
    for (const m of mutations) {
      if (m.target instanceof Element && m.target.closest('[data-te-ui="1"]')) {
        continue;
      }
      if (document.querySelector('.tool-panel.config-panel .config-body') && !document.getElementById(FISHING_PANEL_ID)) {
        scheduleCheck();
        return;
      }
    }
  });

  window.setInterval(updateTimersTick, 1000);

  if (document.body) {
    initSidebarEntries();
    observer.observe(document.body, { childList: true, subtree: true });
    scheduleCheck();
  } else {
    document.addEventListener('DOMContentLoaded', () => {
      initSidebarEntries();
      observer.observe(document.body, { childList: true, subtree: true });
      scheduleCheck();
    });
  }
})();
