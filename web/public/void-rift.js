(function () {
  if (window.__REELAX_VOID_RIFT_LOADED__) return;
  window.__REELAX_VOID_RIFT_LOADED__ = true;

  const CARD_ID = 'vr-fishing-card';
  const pages = window.__REELAX_SIDEBAR__;

  const RARITY_LABELS = {
    mythic: '神话',
    exotic: '奇异',
    arcane: '奥秘',
  };

  const state = {
    overview: null,
    overviewFetchedAt: 0,
    overviewLoading: false,
    fishpedia: null,
    fishpediaLoading: false,
    leaderboard: null,
    leaderboardLoading: false,
    pageOpen: false,
    activeTab: 'entry', // 'entry' | 'fishpedia' | 'milestones' | 'shop' | 'leaderboard'
    fishFilter: 'all', // 'all' | 'current' | 'truegod' | 'owned'
    busy: false,
    toast: null,
    toastKind: 'info',
  };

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

  function fmtWeight(grams) {
    const g = Number(grams || 0);
    if (g <= 0) return '-';
    return `${(g / 1000).toFixed(2)} kg`;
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
    renderPage();
    renderCard();
    if (msg) {
      window.setTimeout(() => {
        if (state.toast === msg) {
          state.toast = null;
          renderPage();
        }
      }, 4500);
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
    if (state.overviewLoading) return;
    if (!force && state.overview && Date.now() - state.overviewFetchedAt < 30_000) return;
    state.overviewLoading = true;
    state.loadError = null;
    try {
      const data = await apiJson('/api/events/void-rift', { method: 'GET' });
      state.overview = data;
      state.overviewFetchedAt = Date.now();
    } catch (err) {
      state.loadError = err.message || '加载失败，请稍后重试';
    } finally {
      state.overviewLoading = false;
      renderCard();
      if (state.pageOpen) renderPage();
    }
  }

  function fetchFishpedia() {
    return pages.loadSection(state, 'fishpedia', 'fishpedia', () => {
      return apiJson('/api/events/void-rift/fishpedia', { method: 'GET' });
    }, renderPage);
  }

  function fetchLeaderboard() {
    return pages.loadSection(state, 'shop', 'leaderboard', () => {
      return apiJson('/api/events/void-rift/leaderboard?limit=50', { method: 'GET' });
    }, renderPage);
  }

  function refreshGameState() {
    pages.refreshPlayer();
  }

  async function handleEnterDepth(depth) {
    if (state.busy) return;
    state.busy = true;
    renderPage();
    try {
      const data = await apiJson('/api/events/void-rift/enter', {
        method: 'POST',
        body: JSON.stringify({ depth }),
      });
      state.overview = data;
      state.overviewFetchedAt = Date.now();
      refreshGameState();
      setToast('success', `已切入虚空潮汐裂隙 · 深度 ${depth === 1 ? 'Ⅰ 阶' : depth === 2 ? 'Ⅱ 阶' : 'Ⅲ 阶'}！下次抛竿即按裂隙规则结算。`);
    } catch (err) {
      setToast('error', err.message || '进入裂隙失败');
    } finally {
      state.busy = false;
      renderCard();
      renderPage();
    }
  }

  async function handleLeaveRift() {
    if (state.busy) return;
    state.busy = true;
    renderPage();
    try {
      const data = await apiJson('/api/events/void-rift/leave', { method: 'POST', body: '{}' });
      state.overview = data;
      state.overviewFetchedAt = Date.now();
      refreshGameState();
      setToast('info', '已退出虚空潮汐裂隙，恢复常规海域垂钓。');
    } catch (err) {
      setToast('error', err.message || '退出裂隙失败');
    } finally {
      state.busy = false;
      renderCard();
      renderPage();
    }
  }

  async function handleClaimMilestone(milestoneId) {
    if (state.busy) return;
    state.busy = true;
    renderPage();
    try {
      const res = await apiJson(`/api/events/void-rift/milestones/${encodeURIComponent(milestoneId)}/claim`, {
        method: 'POST',
        body: '{}',
      });
      if (res.overview) {
        state.overview = res.overview;
        state.overviewFetchedAt = Date.now();
      }
      refreshGameState();
      setToast('success', `已领取「${res.claimedMilestone?.title || '里程碑'}」：${res.claimedMilestone?.rewardText || ''}`);
    } catch (err) {
      setToast('error', err.message || '领取失败');
    } finally {
      state.busy = false;
      renderCard();
      renderPage();
    }
  }

  async function handleRedeemShop(itemId) {
    if (state.busy) return;
    state.busy = true;
    renderPage();
    try {
      const res = await apiJson(`/api/events/void-rift/shop/${encodeURIComponent(itemId)}/redeem`, {
        method: 'POST',
        body: '{}',
      });
      if (res.overview) {
        state.overview = res.overview;
        state.overviewFetchedAt = Date.now();
      }
      refreshGameState();
      const extra = res.redeemedItem?.rewardType === 'avatar_frame'
        ? '（可前往「个人资料 → 编辑头像」佩戴光环边框）'
        : '';
      setToast('success', `兑换成功：${res.redeemedItem?.name || ''}${extra}`);
    } catch (err) {
      setToast('error', err.message || '兑换失败');
    } finally {
      state.busy = false;
      renderCard();
      renderPage();
    }
  }

  async function handleToggleLock(fishId, nextLocked) {
    if (state.busy) return;
    state.busy = true;
    try {
      state.fishpedia = await apiJson(`/api/events/void-rift/fish/${encodeURIComponent(fishId)}/lock`, {
        method: 'POST',
        body: JSON.stringify({ isLocked: nextLocked }),
      });
      setToast('info', nextLocked ? '已锁定该裂隙特殊鱼，防止批量出售或分解。' : '已解除锁定。');
    } catch (err) {
      setToast('error', err.message || '操作失败');
    } finally {
      state.busy = false;
      renderPage();
    }
  }

  async function handleSellFish(fishId) {
    if (state.busy) return;
    if (!fishId && !await pages.confirmAction('批量出售', '将出售全部未锁定的裂隙特殊鱼并获得金币。此操作无法撤销。')) return;
    state.busy = true;
    renderPage();
    try {
      const res = await apiJson('/api/events/void-rift/fish/sell', {
        method: 'POST',
        body: JSON.stringify({ fishId: fishId || null }),
      });
      if (res.fishpedia) state.fishpedia = res.fishpedia;
      refreshGameState();
      setToast('success', `成功出售 ${fmtNum(res.soldCount)} 条裂隙特殊鱼，获得 ${fmtNum(res.totalGold)} 金币！`);
    } catch (err) {
      setToast('error', err.message || '出售失败');
    } finally {
      state.busy = false;
      renderPage();
    }
  }

  async function handleDecomposeFish(fishId) {
    if (state.busy) return;
    if (!fishId && !await pages.confirmAction('批量分解', '将分解全部未锁定的裂隙特殊鱼，获得裂隙星尘和鱼肉精粹。此操作无法撤销。')) return;
    state.busy = true;
    renderPage();
    try {
      const res = await apiJson('/api/events/void-rift/fish/decompose', {
        method: 'POST',
        body: JSON.stringify({ fishId: fishId || null }),
      });
      if (res.fishpedia) state.fishpedia = res.fishpedia;
      void fetchOverview(true);
      setToast('success', `分解 ${fmtNum(res.decomposedCount)} 条裂隙特殊鱼，获得 裂隙星尘 +${fmtNum(res.totalStardust)}、鱼肉精粹 +${fmtNum(res.totalEssence)}！`);
    } catch (err) {
      setToast('error', err.message || '分解失败');
    } finally {
      state.busy = false;
      renderPage();
    }
  }

  const SIDEBAR_ID = 'void-rift';
  const SIDEBAR_ICON_SVG = '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M12 3a6 6 0 0 0 0 12 3 3 0 0 0 0-6"/><circle cx="12" cy="12" r="1.2"/></svg>';

  function syncSidebarItem() {
    if (!window.__REELAX_SIDEBAR__) return;
    const ov = state.overview;
    let badge = '';
    let dot = false;
    let dotLabel = '';
    let muted = false;
    if (ov) {
      const anyUnlocked = (ov.depths || []).some((d) => d.unlocked);
      const activeDepth = Number(ov.player?.activeDepth || 0);
      const claimableCount = (ov.milestones || []).filter((m) => m.canClaim).length;
      if (!anyUnlocked) {
        badge = '3转解锁';
        muted = true;
      } else if (claimableCount > 0) {
        badge = activeDepth > 0 ? '深潜中' : `可领 ${claimableCount}`;
        dot = true;
        dotLabel = `有 ${claimableCount} 项裂隙周里程碑可领取`;
      } else if (activeDepth > 0) {
        badge = activeDepth === 1 ? 'Ⅰ阶' : activeDepth === 2 ? 'Ⅱ阶' : 'Ⅲ阶';
      }
    }
    window.__REELAX_SIDEBAR__.update(SIDEBAR_ID, {
      badge,
      dot,
      dotLabel,
      muted,
    });
  }

  function showPage(params) {
    const rawTab = params.get('tab');
    const tab = rawTab === 'milestones' ? 'entry' : (rawTab === 'leaderboard' ? 'shop' : rawTab);
    const entering = !state.pageOpen;
    state.pageOpen = true;
    state.activeTab = ['entry', 'fishpedia', 'shop'].includes(tab) ? tab : 'entry';
    if (entering) void fetchOverview(true);
    if (state.activeTab === 'fishpedia') void fetchFishpedia();
    if (state.activeTab === 'shop') void fetchLeaderboard();
    renderPage();
  }

  function hidePage() {
    state.pageOpen = false;
    state.toast = null;
  }

  function renderCard() {
    const oldCard = document.getElementById(CARD_ID);
    if (oldCard) oldCard.remove();
    syncSidebarItem();
  }

  function buildEntryTabHtml(ov) {
    const theme = ov.theme;
    const p = ov.player;
    const depthCards = (ov.depths || []).map((d) => {
      const fx = d.scaledEffects;
      const lines = [
        `直接金币倍率 ×${fx.directGoldMult.toFixed(2)}`,
        `裂隙星尘 ×${fx.stardustMult.toFixed(2)} · 探索分 ×${fx.scoreMult.toFixed(2)}`,
        `神器掉落附赠炉岩碳 ×${fx.carbonOnArtifact}`,
        `变异率：神话 ${Math.round(d.mythicMutateChance * 100)}% / 奇异 ${Math.round(d.exoticMutateChance * 100)}% / 奥秘 ${Math.round(d.arcaneMutateChance * 100)}%`,
      ];
      if (d.trueGodUpgradeChance > 0) {
        lines.push(`★ Ⅲ 阶专属：奥秘变异额外 ${Math.round(d.trueGodUpgradeChance * 100)}% 升格为「虚空真神」`);
      }
      return `
        <div class="vr-depth-card ${d.active ? 'is-active' : ''} ${!d.unlocked ? 'is-locked' : ''}">
          <div class="vr-depth-head">
            <strong>${esc(d.name)}</strong>
            <span class="vr-tag ${d.active ? 'vr-tag--active' : d.unlocked ? 'vr-tag--ok' : 'vr-tag--locked'}">
              ${d.active ? '当前所在' : d.unlocked ? '已解锁' : '未解锁'}
            </span>
          </div>
          <div class="vr-depth-req">门槛：${esc(d.requirementText)}</div>
          <ul class="vr-depth-list">${lines.map((l) => `<li>${esc(l)}</li>`).join('')}</ul>
          <div class="vr-depth-foot">
            ${d.active
              ? `<button type="button" class="vr-btn vr-btn--ghost" data-vr-leave="1" ${state.busy ? 'disabled' : ''}>退出裂隙</button>`
              : `<button type="button" class="vr-btn vr-btn--primary" data-vr-enter="${d.depth}" ${!d.unlocked || state.busy ? 'disabled' : ''}>${d.unlocked ? '切入此阶裂隙' : '条件未达成'}</button>`}
          </div>
        </div>
      `;
    }).join('');

    return `
      <div class="vr-theme-banner" style="--vr-accent:${esc(theme.accentColor)}">
        <div class="vr-theme-banner-main">
          <div class="vr-theme-kicker">本周异界主题（${esc(ov.weekKey)} · 剩余 ${esc(fmtCountdown(ov.weekEndsAt))}）</div>
          <h3>${esc(theme.name)} <small>${esc(theme.subtitle)}</small></h3>
          <p class="vr-theme-affix">${esc(theme.affixSummary)}</p>
          <div class="vr-theme-sources">混合高阶鱼池：${(theme.sourceBiomeNames || []).map((n) => `<span>${esc(n)}</span>`).join('')} <small>（普通/优秀鱼权重 -20%）</small></div>
        </div>
        <div class="vr-theme-next">
          <div class="vr-theme-kicker">下周一 00:00 预告</div>
          <strong>${esc(ov.nextTheme.name)}</strong>
          <p>${esc(ov.nextTheme.affixSummary)}</p>
        </div>
      </div>

      <div class="vr-pity-bar">
        <span><b>裂隙变异防非保底</b>：</span>
        <span>神话 <b>${p.pity.mythic}/${p.pity.mythicMax}</b></span>
        <span>奇异 <b>${p.pity.exotic}/${p.pity.exoticMax}</b></span>
        <span>奥秘 <b>${p.pity.arcane}/${p.pity.arcaneMax}</b></span>
        <span class="vr-pity-note">（达上限后下次对应稀有度必变异为裂隙特殊鱼；裂隙内不触发千金引潮与个人/公会赛积分）</span>
      </div>

      <div class="vr-depth-grid">${depthCards}</div>
    `;
  }

  function buildFishpediaTabHtml(ov) {
    const fp = state.fishpedia;
    if (!fp) {
      return `<div class="vr-loading">正在加载虚空图鉴（21 种裂隙限定鱼）…</div>`;
    }
    const res = fp.resonance || ov.resonance;
    const tiersHtml = (res.tiers || []).map((t) => `
      <div class="vr-res-tier ${t.unlocked ? 'is-unlocked' : ''}">
        <span class="vr-res-badge">${esc(t.label)}</span>
        <span>${esc(t.detail)}</span>
      </div>
    `).join('');

    let list = fp.fish || [];
    if (state.fishFilter === 'current') list = list.filter((f) => f.isCurrentTheme);
    else if (state.fishFilter === 'truegod') list = list.filter((f) => f.isTrueGod);
    else if (state.fishFilter === 'owned') list = list.filter((f) => f.quantity > 0);

    const cardsHtml = list.map((f) => {
      const firstRewardParts = [`首获裂隙星尘 +${f.firstDiscoveryStardust}`];
      if (f.firstDiscoveryCarbon > 0) firstRewardParts.push(`炉岩碳 +${f.firstDiscoveryCarbon}`);
      if (f.firstDiscoveryMythicCrystal > 0) firstRewardParts.push(`神话结晶 +${f.firstDiscoveryMythicCrystal}`);
      if (f.firstDiscoveryExoticCrystal > 0) firstRewardParts.push(`奇异结晶 +${f.firstDiscoveryExoticCrystal}`);

      return `
        <div class="vr-fish-card ${f.discovered ? 'is-discovered' : 'is-undiscovered'} ${f.isTrueGod ? 'is-truegod' : ''}">
          <div class="vr-fish-head">
            <div class="vr-fish-art vr-fish-art--${esc(f.voidFilter)} ${!f.discovered ? 'is-silhouette' : ''}">
              <img src="${esc(f.imagePath)}" alt="${esc(f.name)}" loading="lazy" />
            </div>
            <div class="vr-fish-info">
              <div class="vr-fish-title-row">
                <strong>${esc(f.name)}</strong>
                <span class="vr-rarity vr-rarity--${esc(f.rarity)}">${f.isTrueGod ? '虚空真神' : esc(RARITY_LABELS[f.rarity] || f.rarity)}</span>
              </div>
              <div class="vr-fish-theme">
                ${esc(f.themeName)}${f.isCurrentTheme ? ' · <em class="vr-hot">本周可遇</em>' : ''}
              </div>
              <div class="vr-fish-stats">
                持有 <b>${fmtNum(f.quantity)}</b> · 累计 <b>${fmtNum(f.totalCaught)}</b> · 最重 <b>${esc(fmtWeight(f.bestWeightGrams))}</b>
              </div>
            </div>
          </div>
          <p class="vr-fish-desc">${esc(f.description)}</p>
          <div class="vr-fish-meta">
            <span>${esc(firstRewardParts.join(' / '))}</span>
            <span>售 ${fmtNum(f.sellPrice)} 金币 · 分解 ${f.decomposeStardust} 裂隙星尘 + ${f.decomposeEssence} 鱼肉精粹</span>
          </div>
          <div class="vr-fish-actions">
            ${f.discovered ? `<button type="button" class="vr-btn vr-btn--xs ${f.isLocked ? 'vr-btn--locked' : ''}" data-vr-lock="${esc(f.id)}" data-vr-lock-val="${f.isLocked ? '0' : '1'}">${f.isLocked ? '🔒 已锁定' : '🔓 未锁定'}</button>` : '<span class="vr-muted">账号绑定 · 不可交易</span>'}
            ${f.quantity > 0 && !f.isLocked ? `
              <button type="button" class="vr-btn vr-btn--xs" data-vr-sell="${esc(f.id)}" ${state.busy ? 'disabled' : ''}>出售全部</button>
              <button type="button" class="vr-btn vr-btn--xs vr-btn--primary" data-vr-decompose="${esc(f.id)}" ${state.busy ? 'disabled' : ''}>分解星尘</button>
            ` : ''}
          </div>
        </div>
      `;
    }).join('');

    return `
      <div class="vr-res-box">
        <div class="vr-res-title">虚空图鉴永久共鸣（已收集 <b>${res.discoveredCount} / ${res.totalCount}</b>，零消耗永久生效）</div>
        <div class="vr-res-grid">${tiersHtml}</div>
      </div>

      <div class="vr-toolbar">
        <div class="vr-filters">
          <button type="button" class="vr-chip ${state.fishFilter === 'all' ? 'is-active' : ''}" data-vr-filter="all">全部 (${fp.fish.length})</button>
          <button type="button" class="vr-chip ${state.fishFilter === 'current' ? 'is-active' : ''}" data-vr-filter="current">本周可遇</button>
          <button type="button" class="vr-chip ${state.fishFilter === 'truegod' ? 'is-active' : ''}" data-vr-filter="truegod">Ⅲ 阶虚空真神 (3)</button>
          <button type="button" class="vr-chip ${state.fishFilter === 'owned' ? 'is-active' : ''}" data-vr-filter="owned">背包持有</button>
        </div>
        <div class="vr-batch-actions">
          <button type="button" class="vr-btn vr-btn--xs" data-vr-sell="" ${state.busy ? 'disabled' : ''}>一键出售未锁</button>
          <button type="button" class="vr-btn vr-btn--xs vr-btn--primary" data-vr-decompose="" ${state.busy ? 'disabled' : ''}>一键分解未锁</button>
        </div>
      </div>

      <div class="vr-fish-grid">${cardsHtml || '<div class="vr-empty">当前筛选条件下暂无裂隙特殊鱼。</div>'}</div>
    `;
  }

  function buildMilestonesTabHtml(ov) {
    const score = Number(ov.player.weeklyScore || 0);
    const maxScore = 20000;
    const pct = Math.min(100, Math.round((score / maxScore) * 100));
    const rows = (ov.milestones || []).map((m) => `
      <div class="vr-mile-row ${m.claimed ? 'is-claimed' : m.canClaim ? 'is-ready' : ''}">
        <div class="vr-mile-info">
          <strong>${esc(m.title)} <small>（需 ${fmtNum(m.requiredScore)} 探索积分）</small></strong>
          <div class="vr-mile-reward">${esc(m.rewardText)}</div>
        </div>
        <div>
          ${m.claimed
            ? `<span class="vr-tag vr-tag--ok">已领取</span>`
            : m.canClaim
              ? `<button type="button" class="vr-btn vr-btn--primary" data-vr-claim="${esc(m.id)}" ${state.busy ? 'disabled' : ''}>领取奖励</button>`
              : `<span class="vr-tag vr-tag--locked">未达成 (${fmtNum(score)}/${fmtNum(m.requiredScore)})</span>`}
        </div>
      </div>
    `).join('');

    return `
      <div class="vr-mile-summary">
        <div>本周裂隙探索积分：<b>${fmtNum(score)}</b>（已抛竿 ${fmtNum(ov.player.weeklyCasts)} 杆 · 每周一 00:00 重置）</div>
        <div class="vr-progress"><div class="vr-progress-fill" style="width:${pct}%"></div></div>
      </div>
      <div class="vr-mile-list">${rows}</div>
    `;
  }

  function buildShopTabHtml(ov) {
    const stardust = Number(ov.player.stardust || 0);
    const items = (ov.shopItems || []).map((it) => {
      const isFrame = it.rewardType === 'avatar_frame';
      const canBuy = stardust >= it.costStardust && !it.alreadyOwned && (it.remaining === null || it.remaining > 0);
      return `
        <div class="vr-shop-card ${isFrame ? 'is-frame' : ''}">
          ${isFrame ? `<div class="vr-frame-preview-wrap"><span class="vr-frame-preview" data-avatar-frame="${esc(it.rewardId)}"><span>光环</span></span></div>` : ''}
          <div class="vr-shop-info">
            <strong>${esc(it.name)}</strong>
            <p>${esc(it.description)}</p>
            <div class="vr-shop-meta">
              <span class="vr-price">✦ ${fmtNum(it.costStardust)} 裂隙星尘</span>
              <span>${isFrame ? (it.alreadyOwned ? '已永久拥有' : '永久限兑 1 次') : `本周剩余 ${fmtNum(it.remaining)} / ${fmtNum(it.weeklyLimit)}`}</span>
            </div>
          </div>
          <div class="vr-shop-act">
            <button type="button" class="vr-btn ${canBuy ? 'vr-btn--primary' : ''}" data-vr-redeem="${esc(it.id)}" ${!canBuy || state.busy ? 'disabled' : ''}>
              ${it.alreadyOwned ? '已拥有' : it.remaining === 0 ? '已兑完' : '兑换'}
            </button>
          </div>
        </div>
      `;
    }).join('');

    return `
      <div class="vr-shop-head">
        <span>当前持有裂隙星尘：<b>✦ ${fmtNum(stardust)}</b></span>
        <span class="vr-muted">星尘永不过期；头像光环兑换后请前往「个人资料 → 头像」自由佩戴切换</span>
      </div>
      <div class="vr-shop-grid">${items}</div>
    `;
  }

  function buildLeaderboardTabHtml() {
    const lb = state.leaderboard;
    if (!lb) return `<div class="vr-loading">正在加载本周虚空深潜榜…</div>`;

    const rows = (lb.entries || []).map((e) => {
      const id = e.identity;
      const reinc = Number(id?.reincarnationRound || 0);
      const frameAttr = id?.avatar?.frameId ? `data-avatar-frame="${esc(id.avatar.frameId)}"` : '';
      return `
        <tr class="${e.isCurrentPlayer ? 'is-me' : ''}">
          <td><span class="vr-rank vr-rank--${e.rank <= 3 ? e.rank : 'other'}">#${e.rank}</span></td>
          <td>
            <div class="vr-lb-player">
              ${id?.avatar?.imagePath ? `<span class="player-name-avatar" ${frameAttr}><img src="${esc(id.avatar.imagePath)}" alt="" /></span>` : ''}
              <span>${esc(id?.nickname || '匿名钓手')}</span>
              ${reinc > 0 ? `<span class="vr-reinc-mini">${reinc}转</span>` : ''}
              <small>Lv.${fmtNum(id?.level || 1)}</small>
            </div>
          </td>
          <td>${fmtNum(e.casts)}</td>
          <td><b>${fmtNum(e.score)}</b></td>
        </tr>
      `;
    }).join('');

    return `
      <div class="vr-lb-head">
        <div>我的本周积分：<b>${fmtNum(lb.myScore)}</b>（${lb.myRank ? `第 ${lb.myRank} 名` : '暂未上榜'} · ${fmtNum(lb.myCasts)} 杆）</div>
        <div class="vr-lb-rewards">${(lb.rewardsSummary || []).map((r) => `<span><b>${esc(r.rank)}</b>：${esc(r.reward)}</span>`).join('')}</div>
      </div>
      <div class="vr-table-wrap">
        <table class="vr-table">
          <thead><tr><th>名次</th><th>钓手</th><th>裂隙杆数</th><th>探索积分</th></tr></thead>
          <tbody>${rows || '<tr><td colspan="4" class="vr-empty">本周尚无深潜记录，快来抢占头名！</td></tr>'}</tbody>
        </table>
      </div>
    `;
  }

  function renderPage() {
    if (!state.pageOpen) return;
    const ov = state.overview;
    let bodyHtml = `<div class="vr-loading">正在读取虚空潮汐裂隙状态…</div>`;
    if (ov) {
      if (state.activeTab === 'entry') {
        bodyHtml = `${buildEntryTabHtml(ov)}${buildMilestonesTabHtml(ov)}`;
      } else if (state.activeTab === 'fishpedia') {
        bodyHtml = buildFishpediaTabHtml(ov);
      } else if (state.activeTab === 'shop') {
        bodyHtml = `${buildShopTabHtml(ov)}${buildLeaderboardTabHtml()}`;
      }
    }

    const claimable = (ov?.milestones || []).filter((m) => m.canClaim).length;

    pages.render(SIDEBAR_ID, {
      subtitle: '<span>每周一 00:00</span> <span>轮换主题与词缀（3转终局玩法）</span>',
      meta: ov ? `裂隙星尘 ${fmtNum(ov.player.stardust)}` : '',
      active: state.activeTab,
      tabs: [
        ['entry', '裂隙出征', claimable],
        ['fishpedia', '虚空图鉴'],
        ['shop', '星尘与榜单'],
      ],
      body: bodyHtml, error: state.loadError, retry: () => fetchOverview(true), state,
    });
  }

  // Event delegation (single listener on document, zero re-bind cost)
  document.addEventListener('click', (ev) => {
    const target = ev.target instanceof Element ? ev.target : null;
    if (!target) return;

    if (!state.pageOpen) return;
    const enterBtn = target.closest('[data-vr-enter]');
    if (enterBtn) {
      const depth = Number(enterBtn.getAttribute('data-vr-enter'));
      if (depth >= 1 && depth <= 3) void handleEnterDepth(depth);
      return;
    }

    const leaveBtn = target.closest('[data-vr-leave]');
    if (leaveBtn) {
      void handleLeaveRift();
      return;
    }

    const claimBtn = target.closest('[data-vr-claim]');
    if (claimBtn) {
      void handleClaimMilestone(claimBtn.getAttribute('data-vr-claim'));
      return;
    }

    const redeemBtn = target.closest('[data-vr-redeem]');
    if (redeemBtn) {
      void handleRedeemShop(redeemBtn.getAttribute('data-vr-redeem'));
      return;
    }

    const filterBtn = target.closest('[data-vr-filter]');
    if (filterBtn) {
      state.fishFilter = filterBtn.getAttribute('data-vr-filter') || 'all';
      renderPage();
      return;
    }

    const lockBtn = target.closest('[data-vr-lock]');
    if (lockBtn) {
      const fishId = lockBtn.getAttribute('data-vr-lock');
      const nextVal = lockBtn.getAttribute('data-vr-lock-val') === '1';
      void handleToggleLock(fishId, nextVal);
      return;
    }

    const sellBtn = target.closest('[data-vr-sell]');
    if (sellBtn) {
      void handleSellFish(sellBtn.getAttribute('data-vr-sell') || '');
      return;
    }

    const decBtn = target.closest('[data-vr-decompose]');
    if (decBtn) {
      void handleDecomposeFish(decBtn.getAttribute('data-vr-decompose') || '');
      return;
    }
  });

  function initSidebarEntry() {
    const oldCard = document.getElementById(CARD_ID);
    if (oldCard) oldCard.remove();
    if (window.__REELAX_SIDEBAR__) {
      window.__REELAX_SIDEBAR__.register({
        id: SIDEBAR_ID,
        group: 'explore',
        order: 20,
        label: '虚空裂隙',
        title: '虚空潮汐裂隙（3转终局 · 每周轮换海图与星尘商店）',
        iconSvg: SIDEBAR_ICON_SVG,
        onSidebarReady: () => { if (!state.overview) void fetchOverview(false); },
        onShow: showPage,
        onHide: hidePage,
      });
      syncSidebarItem();
    }
  }

  if (document.body) {
    initSidebarEntry();
  } else {
    document.addEventListener('DOMContentLoaded', initSidebarEntry);
  }
})();
