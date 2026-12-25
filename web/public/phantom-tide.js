(function () {
  if (window.__REELAX_PHANTOM_TIDE_LOADED__) return;
  window.__REELAX_PHANTOM_TIDE_LOADED__ = true;

  const CARD_ID = 'pt-fishing-card';
  const FISHPEDIA_BANNER_ID = 'pt-fishpedia-banner';
  const pages = window.__REELAX_SIDEBAR__;

  const RARITY_LABELS = {
    common: '普通',
    uncommon: '罕见',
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
    variants: null,
    variantsLoading: false,
    feed: null,
    feedLoading: false,
    pageOpen: false,
    activeTab: 'spirits', // 'spirits' | 'dispatches' | 'variants' | 'workshop' | 'feed'
    selectedSpiritId: null,
    lockTraitSlot: null,
    feedRarities: { common: true, uncommon: true, fine: true, rare: false, epic: false },
    feedPreferBiomeOnly: false,
    dispatchSpiritId: '',
    dispatchBiomeId: '',
    dispatchDurationHours: 4,
    dispatchPaymentMode: 'fish',
    lastHatchResult: null,
    lastDispatchReport: null,
    variantFilter: {
      biomeId: 'all',
      rarity: 'all',
      variantType: 'all',
      onlyOwned: false,
      onlyExtractable: false,
      onlyGrandSlam: false,
      search: '',
      page: 1,
    },
    elixirVariantType: 'starlight',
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
    return `${(g / 1000).toFixed(2)}kg`;
  }

  function fmtCountdown(iso) {
    const ms = Math.max(0, Date.parse(iso || '') - Date.now());
    if (ms <= 0) return '已归来';
    const sec = Math.floor(ms / 1000);
    const h = Math.floor(sec / 3600);
    const m = Math.floor((sec % 3600) / 60);
    const s = sec % 60;
    const pad = (n) => String(n).padStart(2, '0');
    return `${pad(h)}:${pad(m)}:${pad(s)}`;
  }

  function starsText(stars) {
    const s = Math.max(0, Math.min(5, Number(stars || 0)));
    return '★'.repeat(s) + '☆'.repeat(5 - s);
  }

  const subscribers = new Set();
  let variantsReqToken = null;
  let feedReqToken = null;

  function notifySubscribers() {
    subscribers.forEach((fn) => {
      try { fn(); } catch {}
    });
  }

  function setToast(kind, msg) {
    state.toastKind = kind;
    state.toast = msg;
    renderPage();
    notifySubscribers();
    if (msg) {
      window.setTimeout(() => {
        if (state.toast === msg) {
          state.toast = null;
          renderPage();
          notifySubscribers();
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
    if (state.overviewLoading) return;
    if (!force && state.overview && Date.now() - state.overviewFetchedAt < 25_000) return;
    state.overviewLoading = true;
    state.loadError = null;
    try {
      const data = await apiJson('/api/phantom-tide/overview', { method: 'GET' });
      state.overview = data;
      state.overviewFetchedAt = Date.now();
      ensureDefaultSelections();
    } catch (err) {
      state.loadError = err.message || '加载失败，请稍后重试';
    } finally {
      state.overviewLoading = false;
      renderCard();
      renderFishpediaBanner();
      if (state.pageOpen) renderPage();
      notifySubscribers();
    }
  }

  function ensureDefaultSelections() {
    const ov = state.overview;
    if (!ov) return;
    const owned = (ov.spirits?.catalog || []).filter((c) => c.owned && c.instance);
    if (!state.selectedSpiritId || !owned.some((c) => c.instance.id === state.selectedSpiritId)) {
      state.selectedSpiritId = ov.spirits?.activeCompanion?.id || owned[0]?.instance?.id || null;
      state.lockTraitSlot = null;
    }
    const idleSpirits = owned.filter((c) => c.instance.status === 'idle');
    if (!state.dispatchSpiritId || !idleSpirits.some((c) => c.instance.id === state.dispatchSpiritId)) {
      state.dispatchSpiritId = idleSpirits[0]?.instance?.id || '';
    }
    const unlockedBiomes = ov.dispatches?.unlockedBiomes || [];
    if (!state.dispatchBiomeId || !unlockedBiomes.some((b) => b.id === state.dispatchBiomeId)) {
      const best = [...unlockedBiomes].sort((a, b) => (b.incompleteMasteryCount - a.incompleteMasteryCount) || (a.variantDiscoveredCount - b.variantDiscoveredCount))[0];
      state.dispatchBiomeId = best?.id || unlockedBiomes[0]?.id || 'b_001';
    }
  }

  async function fetchVariants() {
    const token = Symbol();
    variantsReqToken = token;
    state.variantsLoading = true;
    state.variantsError = null;
    if (state.pageOpen) renderPage();
    notifySubscribers();
    try {
      const f = state.variantFilter;
      const qs = new URLSearchParams({
        biomeId: f.biomeId,
        rarity: f.rarity,
        variantType: f.variantType,
        onlyOwned: f.onlyOwned ? '1' : '0',
        onlyExtractable: f.onlyExtractable ? '1' : '0',
        onlyGrandSlam: f.onlyGrandSlam ? '1' : '0',
        search: f.search || '',
        page: String(f.page || 1),
        pageSize: '24',
      });
      const data = await apiJson(`/api/phantom-tide/variants?${qs.toString()}`, { method: 'GET' });
      if (variantsReqToken === token) state.variants = data;
    } catch (err) {
      if (variantsReqToken === token) state.variantsError = err.message || '加载异色图鉴失败';
    } finally {
      if (variantsReqToken === token) {
        state.variantsLoading = false;
        if (state.pageOpen) renderPage();
        notifySubscribers();
      }
    }
  }

  async function fetchFeed() {
    const token = Symbol();
    feedReqToken = token;
    state.feedLoading = true;
    state.feedError = null;
    if (state.pageOpen) renderPage();
    notifySubscribers();
    try {
      const data = await apiJson('/api/phantom-tide/feed?limit=35', { method: 'GET' });
      if (feedReqToken === token) state.feed = data;
    } catch (err) {
      if (feedReqToken === token) state.feedError = err.message || '加载全服异色速报失败';
    } finally {
      if (feedReqToken === token) {
        state.feedLoading = false;
        if (state.pageOpen) renderPage();
        notifySubscribers();
      }
    }
  }

  function refreshFishingPanel() {
    pages.refreshPlayer();
  }

  const SIDEBAR_ID = 'phantom-tide';
  const SIDEBAR_ICON_SVG = '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3l2.2 4.8L19 10l-4.8 2.2L12 17l-2.2-4.8L5 10l4.8-2.2z"/><path d="M2 19c2-1.5 4-1.5 6 0s4 1.5 6 0 4-1.5 6 0"/></svg>';

  function syncSidebarItem() {
    if (!window.__REELAX_SIDEBAR__) return;
    const ov = state.overview;
    let badge = '';
    let dot = false;
    let dotLabel = '';
    if (ov) {
      const readyCount = Number(ov.dispatches?.readyCount || 0);
      const redDots = Number(ov.redDotCount || 0);
      const totalEggs = Number(ov.spirits?.normalEggs || 0) + Number(ov.spirits?.rareEggs || 0);
      if (readyCount > 0) {
        badge = `巡游 ${readyCount}`;
        dot = true;
        dotLabel = `有 ${readyCount} 支海灵巡游可领取`;
      } else if (ov.spirits?.canClaimStarterEgg) {
        badge = '领灵蛋';
        dot = true;
        dotLabel = '可免费领取引导海灵蛋';
      } else if (totalEggs > 0) {
        badge = `灵蛋 ${totalEggs}`;
        dot = true;
        dotLabel = `有 ${totalEggs} 颗海灵蛋待孵化`;
      } else if (redDots > 0) {
        badge = `可领 ${redDots}`;
        dot = true;
        dotLabel = `有 ${redDots} 项海灵与异色奖励可领取`;
      } else if (ov.spirits?.activeCompanion?.name) {
        badge = ov.spirits.activeCompanion.name;
      }
    }
    window.__REELAX_SIDEBAR__.update(SIDEBAR_ID, {
      badge,
      dot,
      dotLabel,
    });
  }

  function showPage(params) {
    // Legacy route compatibility: seamlessly redirect into consolidated destinations
    const tab = params.get('tab');
    if (tab === 'variants') {
      pages.go('/fishpedia?view=variants', { replace: true });
      return;
    }
    if (tab === 'workshop') {
      pages.open('arcane-aquarium', 'workshop', { shop: 'phantom' }, true);
      return;
    }
    if (tab === 'feed') {
      pages.open('arcane-aquarium', 'showcase', {}, true);
      return;
    }
    pages.open('arcane-aquarium', 'spirits', {}, true);
  }

  function hidePage() {
    clearTimeout(searchTimer);
    state.pageOpen = false;
    state.toast = null;
  }

  function renderCard() {
    const oldCard = document.getElementById(CARD_ID);
    if (oldCard) oldCard.remove();
    syncSidebarItem();
  }

  function renderFishpediaBanner() {
    const oldBanner = document.getElementById(FISHPEDIA_BANNER_ID);
    if (oldBanner) oldBanner.remove();
  }

  // ---- Tab 1: Spirits & Hatching ----
  function buildSpiritsTabHtml(ov) {
    const s = ov.spirits;
    const v = ov.variant;
    const catalog = s.catalog || [];
    const selectedEntry = catalog.find((c) => c.owned && c.instance && c.instance.id === state.selectedSpiritId) || null;

    const starterBanner = !s.starterEggClaimed ? `
      <div class="pt-section-card" style="border-color: rgba(16,185,129,0.5);">
        <div class="pt-section-head">
          <div>
            <h3>领取第一颗潮汐灵蛋</h3>
            <div class="pt-spirit-desc">累计抛竿 ${fmtNum(s.playerTotalCasts)} / ${fmtNum(s.starterEggRequiredCasts)} 杆。孵化海灵后可派遣巡游。</div>
          </div>
          <button type="button" class="pt-btn pt-btn--primary" data-pt-claim-starter="1" ${!s.canClaimStarterEgg || state.busy ? 'disabled' : ''}>
            ${s.canClaimStarterEgg ? '立即免费领取' : `还差 ${fmtNum(Math.max(0, s.starterEggRequiredCasts - s.playerTotalCasts))} 杆`}
          </button>
        </div>
      </div>
    ` : '';

    const hatchHtml = state.lastHatchResult ? `
      <div class="pt-section-card" style="border-color: rgba(245,158,11,0.55);">
        <div class="pt-section-head">
          <h3>本次孵化结果（${state.lastHatchResult.hatchedCount} 颗）</h3>
          <button type="button" class="pt-btn pt-btn--sm pt-btn--ghost" data-pt-clear-hatch="1">收起</button>
        </div>
        <div class="pt-hatch-results">
          ${(state.lastHatchResult.outcomes || []).map((o) => {
            const label = o.outcome === 'new' ? '全新海灵！'
              : o.outcome === 'shiny_upgrade' ? '✦ 闪光觉醒升级！'
                : o.outcome === 'star_up' ? `升至 ${o.starsAfter}★`
                  : o.outcome === 'marks' ? `满星转印记 +${o.marksGained}`
                    : '升星碎片 +1';
            return `
              <div class="pt-hatch-item">
                <div class="pt-spirit-art ${o.isShiny ? 'is-shiny' : ''}" style="width:42px;height:42px;">
                  <img src="${esc(o.imagePath)}" alt="${esc(o.name)}" />
                </div>
                <div style="min-width:0;font-size:12px;">
                  <strong>${esc(o.name)}${o.isShiny ? ' ✦' : ''}</strong>
                  <div style="color:var(--muted);">${esc(label)}</div>
                </div>
              </div>
            `;
          }).join('')}
        </div>
      </div>
    ` : '';

    const eggsHtml = `
      <div class="pt-egg-grid">
        <div class="pt-egg-card">
          <img src="${esc(s.eggAssets.normal.imagePath)}" alt="潮汐灵蛋" />
          <div class="pt-egg-info">
            <strong>潮汐灵蛋 ×${fmtNum(s.normalEggs)}</strong>
            <p>全水域钓鱼掉落（保底 ${fmtNum(s.eggDryCasts)}/${fmtNum(s.eggHardPity)} 杆）。90% 精良 / 10% 传说，3% 闪光。</p>
            <div class="pt-egg-btns">
              <button type="button" class="pt-btn pt-btn--primary pt-btn--sm" data-pt-hatch="normal" data-pt-count="1" ${s.normalEggs < 1 || state.busy ? 'disabled' : ''}>孵化 1 颗</button>
              <button type="button" class="pt-btn pt-btn--sm" data-pt-hatch="normal" data-pt-count="${Math.min(5, Math.max(1, s.normalEggs))}" ${s.normalEggs < 2 || state.busy ? 'disabled' : ''}>批量孵化 (${Math.min(5, s.normalEggs)})</button>
            </div>
          </div>
        </div>
        <div class="pt-egg-card">
          <img src="${esc(s.eggAssets.rare.imagePath)}" alt="星渊圣蛋" />
          <div class="pt-egg-info">
            <strong>星渊圣蛋 ×${fmtNum(s.rareEggs)}</strong>
            <p>必出传说海灵，5% 闪光（圣蛋闪光保底 ${s.shinyEggPity}/${s.shinyEggHardPity}）。可用 120 海灵印记兑换。</p>
            <div class="pt-egg-btns">
              <button type="button" class="pt-btn pt-btn--accent pt-btn--sm" data-pt-hatch="rare" data-pt-count="1" ${s.rareEggs < 1 || state.busy ? 'disabled' : ''}>孵化 1 颗</button>
              <button type="button" class="pt-btn pt-btn--sm" data-pt-open-tab="workshop">海灵印记兑换（${fmtNum(s.spiritMarks)}）</button>
            </div>
          </div>
        </div>
      </div>
    `;

    const rosterHtml = `
      <div class="pt-spirit-grid">
        ${catalog.map((entry) => {
          const sp = entry.species;
          const inst = entry.instance;
          const isSelected = inst && inst.id === state.selectedSpiritId;
          const statusBadge = !inst
            ? '<span class="pt-pill">未孵化</span>'
            : inst.status === 'companion'
              ? '<span class="pt-pill pt-pill--ready">随行出战中</span>'
              : inst.status === 'dispatched'
                ? '<span class="pt-pill pt-pill--elixir">巡游中</span>'
                : '<span class="pt-pill">空闲</span>';
          return `
            <button type="button" class="pt-spirit-card ${isSelected ? 'is-selected' : ''} ${!inst ? 'is-unowned' : ''}" ${inst ? `aria-pressed="${isSelected}" data-pt-select-spirit="${esc(inst.id)}"` : 'disabled'}>
              <div class="pt-spirit-top">
                <div class="pt-spirit-art ${!inst ? 'is-locked' : ''} ${inst?.isShiny ? 'is-shiny' : ''}">
                  <img src="${esc(sp.imagePath)}" alt="${esc(sp.name)}" />
                </div>
                <div class="pt-spirit-meta">
                  <div class="pt-spirit-name-row">
                    <strong>${esc(sp.name)}</strong>
                    <span class="pt-tier-tag pt-tier-tag--${esc(sp.tier)}">${sp.tier === 'legendary' ? '传说' : '精良'}</span>
                    ${inst?.isShiny ? '<span class="pt-tier-tag pt-tier-tag--legendary">✦闪光</span>' : ''}
                  </div>
                  <div style="display:flex;align-items:center;gap:6px;margin-top:3px;flex-wrap:wrap;">
                    <span class="pt-pill" style="border-color:${esc(sp.affinityColor)}">${esc(sp.affinityVariantName)}系</span>
                    ${statusBadge}
                  </div>
                  ${inst ? `<div style="margin-top:3px;font-size:12px;"><span class="pt-stars">${starsText(inst.stars)}</span> · Lv.${inst.level}${inst.needsBreakthrough ? ' <b style="color:#f59e0b;">可突破</b>' : ''}</div>` : ''}
                </div>
              </div>
              <div class="pt-spirit-desc">${esc(sp.passiveDesc)}</div>
              ${inst ? `
                <div class="pt-progress-track">
                  <div class="pt-progress-fill" style="width:${inst.expRequired > 0 ? Math.min(100, Math.round((inst.exp / inst.expRequired) * 100)) : 100}%"></div>
                </div>
              ` : `<div style="font-size:11px;color:var(--muted);">偏爱水域：${esc((sp.preferredBiomeNames || []).join('、'))}</div>`}
            </button>
          `;
        }).join('')}
      </div>
    `;

    let detailHtml = '';
    if (selectedEntry && selectedEntry.instance) {
      const sp = selectedEntry.species;
      const inst = selectedEntry.instance;
      const canLockTrait = inst.maxTraitSlots > 1;
      const rerollCost = state.lockTraitSlot !== null && canLockTrait ? s.traitRerollLockedCost : s.traitRerollCost;

      detailHtml = `
        <div class="pt-section-card" data-pt-detail tabindex="-1">
          <div class="pt-section-head">
            <div style="display:flex;align-items:center;gap:10px;">
              <div class="pt-spirit-art ${inst.isShiny ? 'is-shiny' : ''}" style="width:52px;height:52px;">
                <img src="${esc(sp.imagePath)}" alt="${esc(sp.name)}" />
              </div>
              <div>
                <h3>${esc(sp.name)} · Lv.${inst.level}/60 <span class="pt-stars">${starsText(inst.stars)}</span></h3>
                <div class="pt-spirit-desc">随行提供 ${esc(sp.affinityVariantName)}异色率 +${inst.companionVariantBonusPct}% · 👑巨物率 +${inst.companionTrophyRateBonusPct || 0}%${inst.companionWeightBonusPct > 0 ? ` · 鱼体重 +${inst.companionWeightBonusPct}%` : ''} · 偏爱水域：${esc((sp.preferredBiomeNames || []).join('、'))}</div>
              </div>
            </div>
            <div style="display:flex;gap:8px;flex-wrap:wrap;">
              ${inst.status === 'companion'
                ? `<button type="button" class="pt-btn pt-btn--ghost" data-pt-equip="" ${state.busy ? 'disabled' : ''}>卸下随行</button>`
                : `<button type="button" class="pt-btn pt-btn--primary" data-pt-equip="${esc(inst.id)}" ${inst.status === 'dispatched' || state.busy ? 'disabled' : ''}>${inst.status === 'dispatched' ? '巡游中无法随行' : '设为随行海灵'}</button>`}
            </div>
          </div>

          <div class="pt-detail-grid">
            <div class="pt-section-card" style="background:var(--surface);">
              <div class="pt-section-head">
                <h3>安全喂鱼升级</h3>
                <small style="color:var(--muted);">海灵露：<b>${fmtNum(s.spiritDew)}</b></small>
              </div>
              <div style="font-size:12px;color:var(--muted);">
                当前经验：<b>${fmtNum(inst.exp)}</b> / ${inst.expRequired > 0 ? fmtNum(inst.expRequired) : '已满级'}
                ${inst.stars < 5 ? ` · 升星碎片：<b>${inst.starShards}/${inst.nextStarShards}</b>` : ' · 已满星'}
              </div>
              <div class="pt-progress-track">
                <div class="pt-progress-fill" style="width:${inst.expRequired > 0 ? Math.min(100, Math.round((inst.exp / inst.expRequired) * 100)) : 100}%"></div>
              </div>
              <div class="pt-check-row">
                ${['common', 'uncommon', 'fine', 'rare', 'epic'].map((r) => `
                  <label><input type="checkbox" data-pt-feed-rarity="${r}" ${state.feedRarities[r] ? 'checked' : ''} />${esc(RARITY_LABELS[r])}</label>
                `).join('')}
                <label><input type="checkbox" data-pt-feed-prefer="1" ${state.feedPreferBiomeOnly ? 'checked' : ''} />仅喂偏爱水域(1.5×)</label>
              </div>
              <div style="font-size:11px;color:var(--muted);">自动跳过手动锁定鱼与未满级专精保护鱼，绝不消耗传说及以上鱼获，且精确截断不浪费多余鱼。</div>
              <div style="display:flex;gap:8px;flex-wrap:wrap;">
                ${inst.needsBreakthrough
                  ? `<button type="button" class="pt-btn pt-btn--accent" data-pt-breakthrough="${esc(inst.id)}" ${s.spiritDew < inst.breakthroughDewCost || state.busy ? 'disabled' : ''}>突破至 Lv.${inst.level + 1}（消耗 ${inst.breakthroughDewCost} 海灵露）</button>`
                  : `<button type="button" class="pt-btn pt-btn--primary" data-pt-feed="${esc(inst.id)}" ${inst.level >= 60 || state.busy ? 'disabled' : ''}>一键安全投喂</button>`}
              </div>
            </div>

            <div class="pt-section-card" style="background:var(--surface);">
              <div class="pt-section-head">
                <h3>特性词条（${inst.traits.length}/${inst.maxTraitSlots} 槽）</h3>
                <small style="color:var(--muted);">幻潮微光：<b>${fmtNum(v.phantomGleam)}</b></small>
              </div>
              <div class="pt-trait-list">
                ${(inst.traits || []).map((t, idx) => {
                  const locked = state.lockTraitSlot === idx;
                  return `
                    <div class="pt-trait-row ${locked ? 'is-locked' : ''}">
                      <div>
                        <strong>[${esc(t.tierLabel)}] ${esc(t.name)}</strong>
                        <div style="color:var(--muted);">${esc(t.text)}</div>
                      </div>
                      ${canLockTrait ? `<button type="button" class="pt-btn pt-btn--sm ${locked ? 'pt-btn--accent' : ''}" data-pt-lock-slot="${idx}">${locked ? '已锁定' : '锁定'}</button>` : ''}
                    </div>
                  `;
                }).join('')}
              </div>
              <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;">
                <small style="color:var(--muted);">3★(精良) / 5★(传说) / 闪光可增开词条槽</small>
                <button type="button" class="pt-btn pt-btn--primary pt-btn--sm" data-pt-reroll="${esc(inst.id)}" ${v.phantomGleam < rerollCost || state.busy ? 'disabled' : ''}>
                  洗练词条（${rerollCost} 微光）
                </button>
              </div>
            </div>
          </div>
        </div>
      `;
    }

    return `
      <div class="pt-stat-strip">
        <div class="pt-stat-box"><span>海灵收集</span><strong>${s.ownedCount} / ${s.totalSpeciesCount}</strong><small>重复自动升星 · 满星转印记</small></div>
        <div class="pt-stat-box"><span>海灵露（突破材料）</span><strong>${fmtNum(s.spiritDew)}</strong><small>副图巡游与随行拾取</small></div>
        <div class="pt-stat-box"><span>海灵印记</span><strong>${fmtNum(s.spiritMarks)}</strong><small>120 印记换 1 颗星渊圣蛋</small></div>
        <div class="pt-stat-box"><span>幻潮微光</span><strong>${fmtNum(v.phantomGleam)}</strong><small>多余异色标本提炼产出</small></div>
      </div>
      ${starterBanner}
      ${hatchHtml}
      ${eggsHtml}
      ${rosterHtml}
      ${detailHtml}
    `;
  }

  // ---- Tab 2: Sub-Biome Dispatches ----
  function buildDispatchesTabHtml(ov) {
    const d = ov.dispatches;
    const owned = (ov.spirits.catalog || []).filter((c) => c.owned && c.instance);
    const idleSpirits = owned.filter((c) => c.instance.status === 'idle');
    const selectedSpiritEntry = idleSpirits.find((c) => c.instance.id === state.dispatchSpiritId) || idleSpirits[0] || null;
    const preferredSet = new Set(selectedSpiritEntry?.species?.preferredBiomes || []);
    const activeBySlot = new Map((d.active || []).map((x) => [x.slotIndex, x]));

    const report = state.lastDispatchReport;
    const rareSummaryParts = report?.rarityCounts ? [
      report.rarityCounts.arcane ? `奥秘 ×${report.rarityCounts.arcane}` : '',
      report.rarityCounts.exotic ? `奇异 ×${report.rarityCounts.exotic}` : '',
      report.rarityCounts.mythic ? `神话 ×${report.rarityCounts.mythic}` : '',
      report.rarityCounts.legendary ? `传说 ×${report.rarityCounts.legendary}` : '',
    ].filter(Boolean) : [];
    const reportHtml = report ? `
      <div class="pt-section-card" style="border-color: rgba(16,185,129,0.55);">
        <div class="pt-section-head">
          <h3>巡游归来战报 · ${esc(report.spiritName)}（${esc(report.biomeName)}）</h3>
          <button type="button" class="pt-btn pt-btn--sm pt-btn--ghost" data-pt-clear-report="1">收起</button>
        </div>
        <div class="pt-stat-strip">
          <div class="pt-stat-box"><span>巡游垂钓渔获</span><strong>${fmtNum(report.totalFishCount)} 条</strong><small>${report.totalCasts ? `${fmtNum(report.totalCasts)} 杆 (${report.castIntervalSec}s/杆) · 继承运气 ${fmtNum(report.inheritedLuck)} (${report.luckInheritPct}%)` : '已存入背包并点亮图鉴'}</small></div>
          <div class="pt-stat-box"><span>发现异色鱼</span><strong>${(report.variantFishFound || []).length} 条</strong><small>已入异色图鉴并同步点亮图鉴</small></div>
          <div class="pt-stat-box"><span>巨物记录（羁绊二阶）</span><strong>${(report.trophiesFound || []).length} 种</strong><small>${(report.trophiesFound || []).length > 0 ? '已静默更新个人巨物最佳' : '本次未触发巨物'}</small></div>
          <div class="pt-stat-box"><span>海灵露 & 成长</span><strong>+${report.spiritDewGained} 露</strong><small>海灵经验 +${fmtNum(report.spiritExpGained)} (Lv.${report.spiritLevelAfter})</small></div>
          ${report.furnaceCarbonGained > 0 || report.bonusNormalEgg > 0
            ? `<div class="pt-stat-box"><span>额外惊喜</span><strong>${report.furnaceCarbonGained > 0 ? `炉岩碳 ×${report.furnaceCarbonGained}` : ''} ${report.bonusNormalEgg > 0 ? '潮汐灵蛋 ×1' : ''}</strong></div>`
            : ''}
        </div>
        ${rareSummaryParts.length > 0 ? `
          <div style="display:flex;gap:6px;flex-wrap:wrap;font-size:12px;">
            <span class="pt-pill pt-pill--elixir">高阶收获：${rareSummaryParts.join(' · ')}</span>
          </div>
        ` : ''}
        ${(report.trophiesFound || []).length > 0 ? `
          <div style="display:flex;gap:6px;flex-wrap:wrap;font-size:12px;">
            ${report.trophiesFound.slice(0, 8).map((tf) => `
              <span class="pt-pill">${tf.tier === 'legendary_trophy' ? '🌟传奇巨物·' : '👑巨物·'}${esc(tf.fishName)} (${fmtWeight(tf.weightGrams)})${tf.count > 1 ? ` ×${tf.count}` : ''}</span>
            `).join('')}
          </div>
        ` : ''}
        ${(report.variantFishFound || []).length > 0 ? `
          <div style="display:flex;gap:8px;flex-wrap:wrap;">
            ${report.variantFishFound.map((vf) => `
              <span class="pt-pill pt-pill--elixir">${vf.trophyTier === 'legendary_trophy' ? '🌟传奇巨物·' : vf.trophyTier === 'trophy' ? '👑巨物·' : '✨ '}[${esc(vf.variantName)}] ${esc(vf.name)} (${fmtWeight(vf.weightGrams)})</span>
            `).join('')}
          </div>
        ` : ''}
        <div style="display:flex;gap:6px;flex-wrap:wrap;font-size:12px;">
          ${(report.fishCaught || []).slice(0, 14).map((fc) => `
            <span class="pt-pill">${esc(fc.name)} ×${fc.quantity}${fc.isNewDiscovery ? ' <b>[新图鉴]</b>' : ''}${fc.isMasteryNeed ? ' <b style="color:#059669;">[专精急需]</b>' : ''}</span>
          `).join('')}
        </div>
      </div>
    ` : '';

    const slotsHtml = [1, 2, 3].map((slotIdx) => {
      const unlocked = slotIdx <= d.unlockedSlots;
      const act = activeBySlot.get(slotIdx);
      if (!unlocked) {
        const req = slotIdx === 2 ? 15 : 60;
        return `
          <div class="pt-slot-card is-locked">
            <strong>队列 ${slotIdx} · 未解锁</strong>
            <div class="pt-spirit-desc">在「异色博物志」累计点亮 <b>${req}</b> 条异色鱼获即可永久解锁此派遣队列（当前 ${ov.variant.discoveredCombos}/${req}）。</div>
          </div>
        `;
      }
      if (!act) {
        return `
          <div class="pt-slot-card">
            <strong>队列 ${slotIdx} · 待命空闲</strong>
            <div class="pt-spirit-desc">可在下方选择一只空闲海灵和任意已解锁海域，开启 4 / 8 / 12 小时副图巡游。</div>
          </div>
        `;
      }
      return `
        <div class="pt-slot-card ${act.ready ? 'is-ready' : ''}">
          <div style="display:flex;align-items:center;gap:10px;">
            <div class="pt-spirit-art ${act.spiritIsShiny ? 'is-shiny' : ''}" style="width:46px;height:46px;">
              <img src="${esc(act.spiritImagePath)}" alt="${esc(act.spiritName)}" />
            </div>
            <div style="min-width:0;flex:1;">
              <strong>队列 ${slotIdx} · ${esc(act.spiritName)}</strong>
              <div class="pt-spirit-desc">目标水域：<b>${esc(act.biomeName)}</b>（${act.durationHours}h）</div>
            </div>
          </div>
          <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;">
            <span class="pt-pill ${act.ready ? 'pt-pill--ready' : ''}" data-pt-countdown="${esc(act.endsAt)}">${esc(fmtCountdown(act.endsAt))}</span>
            <button type="button" class="pt-btn pt-btn--primary pt-btn--sm" data-pt-claim-dispatch="${esc(act.id)}" ${!act.ready || state.busy ? 'disabled' : ''}>
              ${act.ready ? '领取巡游战报' : '巡游中…'}
            </button>
          </div>
        </div>
      `;
    }).join('');

    const durCfg = d.durations?.find(x => x.hours === Number(state.dispatchDurationHours)) || d.durations?.[0];
    const hasFreeSlot = (d.active || []).length < d.unlockedSlots;
    const selInst = selectedSpiritEntry?.instance || null;
    const selPreferred = Boolean(selInst && preferredSet.has(state.dispatchBiomeId));
    const estInterval = selInst
      ? Math.max(12, Number((18 - Math.min(4.5, Math.max(0, (selInst.level || 1) - 1) * 0.05 + (selInst.stars || 0) * 0.35) - (selPreferred ? 1.5 : 0)).toFixed(2)))
      : 18;
    const estHours = durCfg ? durCfg.hours : 4;
    const estCasts = Math.floor((estHours * 3600) / estInterval);
    const estLuckRatio = selInst
      ? Math.min(0.65, 0.20 + Math.min(0.18, Math.max(0, (selInst.level || 1) - 1) / 59 * 0.18) + Math.min(0.12, (selInst.stars || 0) * 0.024) + (selPreferred ? 0.10 : 0) + (selInst.isShiny ? 0.05 : 0))
      : 0.20;
    const estLuck = Math.floor(Number(d.playerTotalLuck || 0) * estLuckRatio);

    return `
      <div class="pt-stat-strip">
        <div class="pt-stat-box"><span>已解锁巡游队列</span><strong>${d.unlockedSlots} / ${d.maxSlots}</strong><small>异色图鉴 15 / 60 条解锁第 2 / 3 队</small></div>
        <div class="pt-stat-box"><span>今日已结算次数</span><strong>${d.dailyClaimsUsed} / ${d.dailyClaimsLimit}</strong><small>每日 00:00 重置，次数独立计算</small></div>
        <div class="pt-stat-box"><span>拟真垂钓效率</span><strong>每杆 1 条 · 继承部分运气</strong><small>攒专精、生态羁绊一/二阶与异色图鉴</small></div>
      </div>
      ${reportHtml}
      <div class="pt-dispatch-slots">${slotsHtml}</div>

      <div class="pt-section-card">
        <div class="pt-section-head">
          <h3>发起新的副图巡游</h3>
          <small style="color:var(--muted);">按时间拟真垂钓（不吃力量每杆 1 条，继承人物 20%~65% 运气，无主号保底/经验/直接金币，巨物静默入个人最佳助推羁绊二阶、不占世界榜）。</small>
        </div>
        ${idleSpirits.length === 0
          ? `<div class="pt-spirit-desc">当前没有空闲海灵可供派遣（已出战随行的海灵需先卸下，或孵化更多海灵）。</div>`
          : `
            <div class="pt-form-grid">
              <div class="pt-field">
                <label>选择空闲海灵</label>
                <select data-pt-dispatch-spirit="1">
                  ${idleSpirits.map((c) => `
                    <option value="${esc(c.instance.id)}" ${c.instance.id === state.dispatchSpiritId ? 'selected' : ''}>
                      ${esc(c.species.name)} (Lv.${c.instance.level} ${c.instance.stars}★ · ${esc(c.species.affinityVariantName)}系${c.instance.isShiny ? ' ✦闪光' : ''})
                    </option>
                  `).join('')}
                </select>
              </div>
              <div class="pt-field">
                <label>选择目标海域（自动标注专精缺口）</label>
                <select data-pt-dispatch-biome="1">
                  ${(d.unlockedBiomes || []).map((b) => `
                    <option value="${esc(b.id)}" ${b.id === state.dispatchBiomeId ? 'selected' : ''}>
                      ${preferredSet.has(b.id) ? '★偏爱 · ' : ''}${esc(b.name)}（缺专精 ${b.incompleteMasteryCount} · 巨物 ${b.trophySpeciesCount || 0} · 异色 ${b.variantDiscoveredCount}）
                    </option>
                  `).join('')}
                </select>
              </div>
              <div class="pt-field">
                <label>巡游时长</label>
                <select data-pt-dispatch-duration="1">
                  ${(d.durations || []).map((opt) => `
                    <option value="${opt.hours}" ${opt.hours === Number(state.dispatchDurationHours) ? 'selected' : ''}>
                      ${esc(opt.label)}（约 ${fmtNum(Math.floor((opt.hours * 3600) / estInterval))} 条 · ${opt.variantRolls} 次异色搜寻）
                    </option>
                  `).join('')}
                </select>
              </div>
              <div class="pt-field">
                <label>口粮补给方式</label>
                <select data-pt-dispatch-pay="1">
                  <option value="fish" ${state.dispatchPaymentMode === 'fish' ? 'selected' : ''}>普通~稀有非锁定鱼口粮（约 ${durCfg ? durCfg.rationPoints : 60} 点）</option>
                  <option value="gold" ${state.dispatchPaymentMode === 'gold' ? 'selected' : ''}>金币补给（约 ${fmtNum((durCfg ? durCfg.rationPoints : 60) * d.rationGoldPerPoint)} 金币）</option>
                </select>
              </div>
            </div>
            <div style="display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap;margin-top:8px;">
              <small style="color:var(--muted);">本次预计：<b>${fmtNum(estCasts)} 杆/条</b>（${estInterval}s/杆） · 继承运气 <b>${fmtNum(estLuck)}</b>（${Math.round(estLuckRatio * 100)}%）${selPreferred ? ' · ★偏好海域加速生效' : ''}</small>
              <button type="button" class="pt-btn pt-btn--primary" data-pt-start-dispatch="1" ${!hasFreeSlot || state.busy ? 'disabled' : ''}>
                ${hasFreeSlot ? '立即派遣出发' : '队列已满'}
              </button>
            </div>
          `}
      </div>
    `;
  }

  // ---- Tab 3: Ecological Variant Fishpedia ----
  function buildVariantsTabHtml(ov) {
    const data = state.variants;
    const summary = data?.summary || {
      discoveredCombos: ov.variant.discoveredCombos,
      totalPossibleCombos: ov.variant.totalPossibleCombos,
      discoveredSpecies: ov.variant.discoveredSpecies,
      totalSpecies: ov.variant.totalSpecies,
      grandSlamCount: ov.variant.grandSlamCount || 0,
      phantomGleam: ov.variant.phantomGleam,
      dryCasts: ov.variant.dryCasts,
      hardPity: ov.variant.hardPity,
      pityReductionPct: ov.variant.pityReductionPct,
      totalExtractableQty: 0,
      totalExtractableGleam: 0,
    };
    const milestones = data?.milestones || ov.variant.milestones || [];
    const grandSlamMilestones = data?.grandSlamMilestones || ov.variant.grandSlamMilestones || [];
    const grandSlamCount = Number(summary.grandSlamCount ?? ov.variant.grandSlamCount ?? 0);
    const vfBonuses = summary.bonuses || ov.variant.bonuses || {
      comboXpBonusPct: 0,
      grandSlamXpBonusPct: 0,
      xpBonusPct: 0,
      goldBonusPct: 0,
      comboCapPct: 60,
      grandSlamCapPct: 40,
      totalCapPct: 100,
    };
    const biomeList = data?.biomeProgress || [];
    const tr = ov.trophyResonance || { trophySpeciesCount: 0, currentTier: 0, currentLabel: '未激活', nextRequiredSpecies: 5, variantRateBonusPct: 0, dispatchVariantBonusPct: 0, trophyRateBonusPct: 0, tiers: [] };
    const f = state.variantFilter;

    const grandSlamCardHtml = `
      <div class="pt-section-card" style="border-color: rgba(168, 85, 247, 0.42);">
        <div class="pt-section-head">
          <div>
            <h3>🌈 四色大满贯 · 幻彩冠冕（已达成 ${fmtNum(grandSlamCount)} / ${fmtNum(summary.totalSpecies)} 种）</h3>
            <div class="pt-spirit-desc">
              同一鱼种集齐全部 4 系异色（星辉 / 琉璃 / 古潮 / 蚀影）自动加冕：全海图常驻 <b>经验 +0.5% / 金币 +0.5%</b>（每种大满贯，上限 +${vfBonuses.grandSlamCapPct}%）；放入鱼缸 <b>生态分 +25% · 直供属性 +15% · 通配全四色羁绊</b>；提炼多余标本 <b>幻潮微光 ×2</b>。
            </div>
          </div>
          <span class="pt-grand-slam-badge">🌈 已大满贯 ${fmtNum(grandSlamCount)} 种</span>
        </div>
        <div class="pt-milestone-strip">
          ${grandSlamMilestones.map((m) => `
            <div class="pt-mile-card ${m.canClaim ? 'is-claimable' : ''} ${m.claimed ? 'is-claimed' : ''}">
              <div>
                <strong>${esc(m.label)}</strong>
                <div style="color:var(--muted);margin-top:3px;">${esc(m.summary)}</div>
              </div>
              ${m.claimed
                ? `<span class="pt-pill">已领取</span>`
                : m.canClaim
                  ? `<button type="button" class="pt-btn pt-btn--primary pt-btn--sm" data-pt-claim-milestone="${esc(m.id)}" ${state.busy ? 'disabled' : ''}>领取奖励</button>`
                  : `<span class="pt-pill">进度 ${Math.min(grandSlamCount, m.requiredGrandSlams)}/${m.requiredGrandSlams}</span>`}
            </div>
          `).join('')}
        </div>
      </div>
    `;

    const trophyResonanceCardHtml = `
      <div class="pt-section-card" style="border-color: rgba(245, 158, 11, 0.45);">
        <div class="pt-section-head">
          <div>
            <h3>巨物联动 · 巨物威压共鸣（已捕获 ${fmtNum(tr.trophySpeciesCount)} 种巨物/传奇巨物）</h3>
            <div class="pt-spirit-desc">
              肥硕异色率 <b>×2</b> · 巨物异色率 <b>×10</b>（+5 保底 / 海灵露 ×2 / 5% 掉灵蛋） · 传奇巨物 <b>100% 必出王冠异色</b>（必掉灵蛋 / 微光 +120 / 海灵露 ×12） · 破全服世界纪录额外赠 <b>微光 ×150 + 海灵露 ×8 + 灵蛋 ×1</b>。
            </div>
          </div>
          <span class="pt-crown-badge pt-crown-badge--trophy">${tr.currentTier > 0 ? `${esc(tr.currentLabel)} · 巨物+${tr.trophyRateBonusPct}% / 异色+${tr.variantRateBonusPct}%` : `距 1 阶还差 ${Math.max(0, 5 - tr.trophySpeciesCount)} 种巨物`}</span>
        </div>
        <div class="pt-trophy-tiers">
          ${(tr.tiers || []).map((t) => `
            <div class="pt-trophy-tier-chip ${t.unlocked ? 'is-unlocked' : ''}">
              <strong>${t.unlocked ? '👑 ' : ''}${esc(t.label)}（${t.requiredTrophySpecies} 种）</strong>
              <span style="color:var(--muted);">主号巨物/异色 +${t.trophyRateBonusPct}% · 派遣异色 +${t.dispatchVariantBonusPct}%</span>
            </div>
          `).join('')}
        </div>
      </div>
    `;

    const milesHtml = `
      <div class="pt-milestone-strip">
        ${milestones.map((m) => `
          <div class="pt-mile-card ${m.canClaim ? 'is-claimable' : ''} ${m.claimed ? 'is-claimed' : ''}">
            <div>
              <strong>${esc(m.label)}</strong>
              <div style="color:var(--muted);margin-top:3px;">${esc(m.summary)}</div>
            </div>
            ${m.claimed
              ? `<span class="pt-pill">已领取</span>`
              : m.canClaim
                ? `<button type="button" class="pt-btn pt-btn--primary pt-btn--sm" data-pt-claim-milestone="${esc(m.id)}" ${state.busy ? 'disabled' : ''}>领取奖励</button>`
                : `<span class="pt-pill">进度 ${Math.min(summary.discoveredCombos, m.requiredCombos)}/${m.requiredCombos}</span>`}
          </div>
        `).join('')}
      </div>
    `;

    const bodyHtml = state.variantsLoading && !data
      ? `<div class="pt-spirit-desc" style="padding:24px;text-align:center;">正在加载全图鉴异色博物志…</div>`
      : `
        <div class="pt-fish-grid">
          ${(data?.items || []).map((item) => `
            <div class="pt-fish-card ${item.isFourHueGrandSlam ? 'is-grand-slam' : ''}">
              <div class="pt-fish-head">
                <div style="display:flex;align-items:center;gap:5px;flex-wrap:wrap;">
                  <strong style="color:${esc(RARITY_COLORS[item.rarity] || 'inherit')}">${esc(item.fishName)}</strong>
                  <small>· ${esc(RARITY_LABELS[item.rarity] || item.rarity)}</small>
                  ${item.isFourHueGrandSlam ? `<span class="pt-grand-slam-badge" title="四色大满贯：鱼缸生态分+25% · 直供属性+15% · 通配全四色羁绊 · 提炼微光×2">🌈大满贯</span>` : ''}
                </div>
                <small>${esc(item.biomeName)} (${item.discoveredCount}/4)</small>
              </div>
              <div class="pt-fish-variants">
                ${item.variants.map((vc) => {
                  const vDef = (ov.variant.types || []).find((x) => x.id === vc.variantType);
                  const canExtract = !vc.isLocked && vc.quantity > 1;
                  const isLegCrown = vc.bestTrophyTier === 'legendary_trophy';
                  const isTrophyCrown = vc.bestTrophyTier === 'trophy';
                  const crownHtml = isLegCrown
                    ? `<span class="pt-crown-badge pt-crown-badge--legendary_trophy" title="传奇巨物王冠标本（提炼微光 ×2.5）">🌟传奇</span>`
                    : isTrophyCrown
                      ? `<span class="pt-crown-badge pt-crown-badge--trophy" title="巨物王冠标本（提炼微光 ×1.5）">👑巨物</span>`
                      : '';
                  return `
                    <div class="pt-vcell ${(isLegCrown || isTrophyCrown) ? 'is-crown' : ''}">
                      <div class="pt-var-art pt-var-art--${esc(vc.variantType)} ${!vc.discovered ? 'is-undiscovered' : ''}">
                        <img src="${esc(item.imagePath)}" alt="${esc(item.fishName)}" loading="lazy" />
                      </div>
                      <strong style="color:${esc(vDef?.accentColor || 'inherit')}">${esc(vDef?.shortName || vc.variantType)}</strong>
                      ${crownHtml}
                      <span>${vc.discovered ? `×${vc.quantity} · ${fmtWeight(vc.bestWeightGrams)}` : '未发现'}</span>
                      ${vc.discovered ? `
                        <div class="pt-vcell-actions">
                          <button type="button" class="pt-icon-btn" data-pt-vlock="${esc(item.fishId)}" data-pt-vtype="${esc(vc.variantType)}" data-pt-vlock-next="${vc.isLocked ? '0' : '1'}" title="${vc.isLocked ? '点击解锁' : '点击锁定保护'}">${vc.isLocked ? '🔒' : '🔓'}</button>
                          <button type="button" class="pt-icon-btn" data-pt-vextract-one="${esc(item.fishId)}" data-pt-vtype="${esc(vc.variantType)}" ${!canExtract || state.busy ? 'disabled' : ''} title="保留1条，每条多余可得 ${vc.gleamEach} 微光${item.isFourHueGrandSlam ? '（含四色大满贯 ×2）' : '（巨物×1.5 / 传奇巨物×2.5）'}">提炼</button>
                        </div>
                      ` : ''}
                    </div>
                  `;
                }).join('')}
              </div>
            </div>
          `).join('')}
        </div>
        ${data && data.items.length === 0 ? `<div class="pt-spirit-desc" style="padding:20px;text-align:center;">没有符合当前筛选条件的鱼种。</div>` : ''}
        ${data && data.pagination.totalPages > 1 ? `
          <div class="pt-pagination">
            <button type="button" class="pt-btn pt-btn--sm" data-pt-page="${data.pagination.page - 1}" ${data.pagination.page <= 1 ? 'disabled' : ''}>上一页</button>
            <span>第 ${data.pagination.page} / ${data.pagination.totalPages} 页（共 ${fmtNum(data.pagination.totalItems)} 种鱼）</span>
            <button type="button" class="pt-btn pt-btn--sm" data-pt-page="${data.pagination.page + 1}" ${data.pagination.page >= data.pagination.totalPages ? 'disabled' : ''}>下一页</button>
          </div>
        ` : ''}
      `;

    return `
      <div class="pt-stat-strip">
        <div class="pt-stat-box"><span>异色图鉴常驻加成（独立乘区）</span><strong>经验 +${vfBonuses.xpBonusPct}% · 金币 +${vfBonuses.goldBonusPct}%</strong><small>条目 +${vfBonuses.comboXpBonusPct}%（每条+0.1%，上限${vfBonuses.comboCapPct}%）· 大满贯 +${vfBonuses.grandSlamXpBonusPct}%（每种+0.5%，上限${vfBonuses.grandSlamCapPct}%）</small></div>
        <div class="pt-stat-box"><span>四色全收集进度</span><strong>${fmtNum(summary.discoveredCombos)} / ${fmtNum(summary.totalPossibleCombos)}</strong><small>已覆盖 ${fmtNum(summary.discoveredSpecies)} / ${fmtNum(summary.totalSpecies)} 种鱼 · 🌈大满贯 ${fmtNum(grandSlamCount)} 种 · 👑王冠巨物异色 ${fmtNum(summary.trophyCrownCombos || 0)} 条</small></div>
        <div class="pt-stat-box"><span>异色保底进度</span><strong>${fmtNum(summary.dryCasts)} / ${fmtNum(summary.hardPity)}</strong><small>共鸣缩减 -${summary.pityReductionPct}% · 巨物额外 +5 格 / 传奇巨物必出</small></div>
        <div class="pt-stat-box"><span>幻潮微光</span><strong>${fmtNum(summary.phantomGleam)}</strong><small>可提炼多余标本：${fmtNum(summary.totalExtractableQty)} 条（+${fmtNum(summary.totalExtractableGleam)}，大满贯×2 / 巨物最高 2.5×）</small></div>
      </div>

      ${grandSlamCardHtml}
      ${trophyResonanceCardHtml}
      ${milesHtml}

      <div class="pt-section-card">
        <div class="pt-filter-bar">
          <select data-pt-filter="biomeId">
            <option value="all">全部水域</option>
            ${biomeList.map((b) => `<option value="${esc(b.biomeId)}" ${f.biomeId === b.biomeId ? 'selected' : ''}>${esc(b.biomeName)} (${b.discoveredCombos}/${b.totalCombos})</option>`).join('')}
          </select>
          <select data-pt-filter="rarity">
            <option value="all">全部稀有度</option>
            ${Object.entries(RARITY_LABELS).map(([k, lbl]) => `<option value="${k}" ${f.rarity === k ? 'selected' : ''}>${esc(lbl)}</option>`).join('')}
          </select>
          <select data-pt-filter="variantType">
            <option value="all">全部四色</option>
            ${(ov.variant.types || []).map((vt) => `<option value="${esc(vt.id)}" ${f.variantType === vt.id ? 'selected' : ''}>${esc(vt.name)}</option>`).join('')}
          </select>
          <input type="search" placeholder="搜索鱼名…" value="${esc(f.search)}" data-pt-filter="search" style="width:140px;" />
          <label style="font-size:12px;display:inline-flex;align-items:center;gap:4px;"><input type="checkbox" data-pt-filter-check="onlyOwned" ${f.onlyOwned ? 'checked' : ''} />仅看已发现</label>
          <label style="font-size:12px;display:inline-flex;align-items:center;gap:4px;"><input type="checkbox" data-pt-filter-check="onlyGrandSlam" ${f.onlyGrandSlam ? 'checked' : ''} />仅看大满贯</label>
          <label style="font-size:12px;display:inline-flex;align-items:center;gap:4px;"><input type="checkbox" data-pt-filter-check="onlyExtractable" ${f.onlyExtractable ? 'checked' : ''} />仅看可提炼</label>
          <button type="button" class="pt-btn pt-btn--accent pt-btn--sm" data-pt-extract-batch="1" ${summary.totalExtractableQty <= 0 || state.busy ? 'disabled' : ''}>
            一键提炼多余（普通~史诗，必留1条）
          </button>
        </div>
        ${bodyHtml}
      </div>
    `;
  }

  // ---- Tab 4: Phantom Workshop ----
  function buildWorkshopTabHtml(ov) {
    const v = ov.variant;
    const s = ov.spirits;
    return `
      <div class="pt-stat-strip">
        <div class="pt-stat-box"><span>幻潮微光</span><strong>${fmtNum(v.phantomGleam)}</strong><small>多余异色标本提炼产出</small></div>
        <div class="pt-stat-box"><span>当前幻潮诱发露</span><strong>${v.elixirCharges > 0 ? `${v.elixirCharges} 层（${v.elixirVariantName}）` : '未激活'}</strong><small>激活期间异色率 ×2.5 且大幅锁定所选色系</small></div>
        <div class="pt-stat-box"><span>海灵印记</span><strong>${fmtNum(s.spiritMarks)}</strong><small>满 5★ 重复海灵自动转化</small></div>
      </div>

      <div class="pt-detail-grid">
        <div class="pt-section-card">
          <h3>合成「幻潮诱发露」（50 层 / 150 微光）</h3>
          <div class="pt-spirit-desc">选择一种生态变异色系，合成后立即生效 50 杆：异色触发概率提升至 <b>2.5 倍</b>，且所选色系权重额外 <b>+150</b>（搭配同系天气与随行海灵可达 ~75% 定向命中）。</div>
          <div class="pt-field">
            <label>定向变异系别</label>
            <select data-pt-elixir-type="1">
              ${(v.types || []).map((vt) => `
                <option value="${esc(vt.id)}" ${state.elixirVariantType === vt.id ? 'selected' : ''}>
                  ${esc(vt.name)}（亲和天气：${esc((vt.affinityWeatherLabels || []).join(' / '))}）
                </option>
              `).join('')}
            </select>
          </div>
          <div>
            <button type="button" class="pt-btn pt-btn--primary" data-pt-craft-elixir="1" ${v.phantomGleam < 150 || state.busy ? 'disabled' : ''}>
              合成 50 层诱发露（消耗 150 微光）
            </button>
          </div>
        </div>

        <div class="pt-section-card">
          <h3>海灵印记保底兑换「星渊圣蛋」</h3>
          <div class="pt-spirit-desc">消耗 <b>${s.rareEggMarksCost}</b> 枚海灵印记即可保底兑换 1 颗「星渊圣蛋」（必出传说海灵，计入 25 颗圣蛋闪光硬保底）。</div>
          <div style="display:flex;align-items:center;gap:12px;">
            <img src="${esc(s.eggAssets.rare.imagePath)}" alt="星渊圣蛋" style="width:52px;height:52px;border-radius:10px;" />
            <div>
              <strong>当前拥有星渊圣蛋：${fmtNum(s.rareEggs)} 颗</strong>
              <div class="pt-spirit-desc">当前印记：${fmtNum(s.spiritMarks)} / ${s.rareEggMarksCost}</div>
            </div>
          </div>
          <div>
            <button type="button" class="pt-btn pt-btn--accent" data-pt-exchange-egg="1" ${s.spiritMarks < s.rareEggMarksCost || state.busy ? 'disabled' : ''}>
              兑换 1 颗星渊圣蛋（消耗 ${s.rareEggMarksCost} 印记）
            </button>
          </div>
        </div>
      </div>

      <div class="pt-section-card">
        <h3>生态变异天气亲和速查表</h3>
        <div class="pt-stat-strip">
          ${(v.types || []).map((vt) => `
            <div class="pt-stat-box" style="border-color:${esc(vt.accentColor)}">
              <strong style="color:${esc(vt.accentColor)}">${esc(vt.name)}</strong>
              <small>亲和天气：${esc((vt.affinityWeatherLabels || []).join('、'))}</small>
              <small style="margin-top:4px;">${esc(vt.description)}</small>
            </div>
          `).join('')}
        </div>
      </div>
    `;
  }

  // ---- Tab 5: Server-wide Variant Feed ----
  function buildFeedTabHtml() {
    if (state.feedLoading && !state.feed) {
      return `<div class="pt-spirit-desc" style="padding:24px;text-align:center;">正在加载全服高阶异色速报…</div>`;
    }
    const items = state.feed?.items || [];
    if (items.length === 0) {
      return `<div class="pt-spirit-desc" style="padding:28px;text-align:center;">全服尚未诞生传说及以上生态异色鱼——会是你率先点亮第一条吗？</div>`;
    }
    return `
      <div class="pt-feed-list">
        ${items.map((it) => `
          <div class="pt-feed-item">
            <div class="pt-var-art pt-var-art--${esc(it.variantType)}">
              <img src="${esc(it.imagePath)}" alt="${esc(it.fishName)}" loading="lazy" />
            </div>
            <div style="flex:1;min-width:0;">
              <div>
                <strong>${esc(it.player.nickname)}</strong>
                ${it.player.reincarnationRound > 0 ? `<span class="pt-pill">${it.player.reincarnationRound}转</span>` : ''}
                <span style="color:var(--muted);">在 ${esc(it.biomeName)} 收获了</span>
                <strong style="color:${esc(it.accentColor)}">【${esc(it.variantName)}】${esc(it.fishName)}</strong>
                ${it.bestTrophyTier === 'legendary_trophy' ? '<span class="pt-crown-badge pt-crown-badge--legendary_trophy">🌟传奇巨物</span>' : it.bestTrophyTier === 'trophy' ? '<span class="pt-crown-badge pt-crown-badge--trophy">👑巨物</span>' : ''}
                <span class="pt-pill" style="color:${esc(RARITY_COLORS[it.rarity] || 'inherit')}">${esc(RARITY_LABELS[it.rarity] || it.rarity)}</span>
              </div>
              <div style="font-size:12px;color:var(--muted);margin-top:2px;">
                标本记录：${fmtWeight(it.bestWeightGrams)} · ${new Date(it.caughtAt).toLocaleString('zh-CN')}
              </div>
            </div>
          </div>
        `).join('')}
      </div>
    `;
  }

  function renderPage() {
    if (!state.pageOpen) return;
    const ov = state.overview;
    let bodyContent = `<div class="pt-spirit-desc" style="padding:28px;text-align:center;">正在加载幻潮 · 海灵殿数据…</div>`;
    if (ov) {
      if (state.activeTab === 'spirits') bodyContent = buildSpiritsTabHtml(ov);
      else if (state.activeTab === 'dispatches') bodyContent = buildDispatchesTabHtml(ov);
      else if (state.activeTab === 'variants') bodyContent = buildVariantsTabHtml(ov);
      else if (state.activeTab === 'workshop') bodyContent = buildWorkshopTabHtml(ov);
      else if (state.activeTab === 'feed') bodyContent = buildFeedTabHtml();
    }

    pages.render(SIDEBAR_ID, {
      subtitle: '<span>孵化海灵、派遣巡游</span> <span>收集异色鱼类</span>',
      active: state.activeTab,
      tabs: [
        ['spirits', '海灵孵化', ov?.spirits?.canClaimStarterEgg ? 1 : 0],
        ['dispatches', '副图巡游', ov?.dispatches?.readyCount],
        ['variants', '异色图鉴', ov?.variant?.claimableMilestones],
        ['workshop', '幻潮工坊'], ['feed', '全服速报'],
      ],
      body: bodyContent, error: state.loadError, retry: () => fetchOverview(true), state,
    });
  }

  // ---- Action Handlers ----
  async function runAction(fn, onSuccessMsg) {
    if (state.busy) return;
    state.busy = true;
    renderPage();
    notifySubscribers();
    try {
      const res = await fn();
      await fetchOverview(true);
      if (state.variants) await fetchVariants();
      if (state.feed) await fetchFeed();
      refreshFishingPanel();
      if (onSuccessMsg) {
        const msg = typeof onSuccessMsg === 'function' ? onSuccessMsg(res) : onSuccessMsg;
        if (msg) setToast('success', msg);
      }
    } catch (err) {
      setToast('error', err.message || '操作失败');
    } finally {
      state.busy = false;
      renderPage();
      renderCard();
      notifySubscribers();
    }
  }

  async function claimAllReadyDispatches() {
    const ov = state.overview;
    const ready = (ov?.dispatches?.active || []).filter((x) => x.ready);
    if (!ready.length) return { count: 0, totalFish: 0, totalVariants: 0, totalDew: 0 };
    let totalFish = 0;
    let totalVariants = 0;
    let totalDew = 0;
    let lastReport = null;
    for (const act of ready) {
      const res = await apiJson('/api/phantom-tide/dispatches/claim', {
        method: 'POST',
        body: JSON.stringify({ dispatchId: act.id }),
      });
      totalFish += Number(res.totalFishCount || 0);
      totalVariants += (res.variantFishFound || []).length;
      totalDew += Number(res.spiritDewGained || 0);
      lastReport = res;
    }
    if (lastReport) state.lastDispatchReport = lastReport;
    return { count: ready.length, totalFish, totalVariants, totalDew };
  }

  // ---- Event Delegation ----
  document.addEventListener('click', (ev) => {
    const target = ev.target instanceof Element ? ev.target : null;
    if (!target) return;

    if (!state.pageOpen && !target.closest('[data-pt-embed]')) return;
    const link = target.closest('[data-pt-open-tab]');
    if (link) {
      const dest = link.dataset.ptOpenTab;
      if (dest === 'workshop') pages.open('arcane-aquarium', 'workshop', { shop: 'phantom' });
      else if (dest === 'variants') pages.go('/fishpedia?view=variants');
      else if (dest === 'feed') pages.open('arcane-aquarium', 'showcase');
      else pages.open('arcane-aquarium', 'spirits');
      return;
    }

    if (target.closest('[data-pt-clear-hatch]')) {
      state.lastHatchResult = null;
      renderPage();
      notifySubscribers();
      return;
    }

    if (target.closest('[data-pt-clear-report]')) {
      state.lastDispatchReport = null;
      renderPage();
      notifySubscribers();
      return;
    }

    if (target.closest('[data-pt-claim-all-dispatches]')) {
      void runAction(
        () => claimAllReadyDispatches(),
        (r) => `已一键收取 ${r.count} 支巡游：鱼获 ${r.totalFish} 条 · 异色 ${r.totalVariants} 条 · 海灵露 +${r.totalDew}！`,
      );
      return;
    }

    if (target.closest('[data-pt-claim-starter]')) {
      void runAction(
        () => apiJson('/api/phantom-tide/spirits/claim-starter', { method: 'POST', body: '{}' }),
        '已免费领取「潮汐灵蛋 ×1」，快去孵化你的第一只海灵吧！',
      );
      return;
    }

    const hatchBtn = target.closest('[data-pt-hatch]');
    if (hatchBtn) {
      const eggType = hatchBtn.getAttribute('data-pt-hatch');
      const count = Number(hatchBtn.getAttribute('data-pt-count') || 1);
      void runAction(async () => {
        const res = await apiJson('/api/phantom-tide/spirits/hatch', {
          method: 'POST',
          body: JSON.stringify({ eggType, count }),
        });
        state.lastHatchResult = res;
        return res;
      }, (res) => `成功孵化 ${res.hatchedCount} 颗灵蛋！`);
      return;
    }

    const selectCard = target.closest('[data-pt-select-spirit]');
    if (selectCard) {
      state.selectedSpiritId = selectCard.getAttribute('data-pt-select-spirit');
      state.lockTraitSlot = null;
      renderPage();
      notifySubscribers();
      const detail = document.querySelector('[data-pt-detail]');
      detail?.focus({ preventScroll: true });
      detail?.scrollIntoView({ block: 'start' });
      return;
    }

    const equipBtn = target.closest('[data-pt-equip]');
    if (equipBtn) {
      const sid = equipBtn.getAttribute('data-pt-equip') || null;
      void runAction(
        () => apiJson('/api/phantom-tide/spirits/equip', { method: 'POST', body: JSON.stringify({ spiritId: sid }) }),
        sid ? '已设为随行海灵，下一杆起生效！' : '已卸下随行海灵。',
      );
      return;
    }

    const feedBtn = target.closest('[data-pt-feed]');
    if (feedBtn) {
      const sid = feedBtn.getAttribute('data-pt-feed');
      const rarities = Object.entries(state.feedRarities).filter(([, checked]) => checked).map(([k]) => k);
      void runAction(
        () => apiJson('/api/phantom-tide/spirits/feed', {
          method: 'POST',
          body: JSON.stringify({ spiritId: sid, rarities, preferBiomeOnly: state.feedPreferBiomeOnly }),
        }),
        (res) => `已安全投喂 ${fmtNum(res.consumedFish)} 条鱼，获得 ${fmtNum(res.gainedXp)} 经验（Lv.${res.level}${res.cappedAtBreakthrough ? '，已达突破档位' : ''}）。`,
      );
      return;
    }

    const btBtn = target.closest('[data-pt-breakthrough]');
    if (btBtn) {
      const sid = btBtn.getAttribute('data-pt-breakthrough');
      void runAction(
        () => apiJson('/api/phantom-tide/spirits/breakthrough', { method: 'POST', body: JSON.stringify({ spiritId: sid }) }),
        (res) => `海灵成功突破至 Lv.${res.newLevel}！`,
      );
      return;
    }

    const lockSlotBtn = target.closest('[data-pt-lock-slot]');
    if (lockSlotBtn) {
      const idx = Number(lockSlotBtn.getAttribute('data-pt-lock-slot'));
      state.lockTraitSlot = state.lockTraitSlot === idx ? null : idx;
      renderPage();
      notifySubscribers();
      return;
    }

    const rerollBtn = target.closest('[data-pt-reroll]');
    if (rerollBtn) {
      const sid = rerollBtn.getAttribute('data-pt-reroll');
      void runAction(
        () => apiJson('/api/phantom-tide/spirits/reroll-traits', {
          method: 'POST',
          body: JSON.stringify({ spiritId: sid, lockSlotIndex: state.lockTraitSlot }),
        }),
        (res) => `词条洗练完成（消耗 ${res.gleamSpent} 幻潮微光）！`,
      );
      return;
    }

    if (target.closest('[data-pt-start-dispatch]')) {
      void runAction(
        () => apiJson('/api/phantom-tide/dispatches/start', {
          method: 'POST',
          body: JSON.stringify({
            spiritId: state.dispatchSpiritId,
            biomeId: state.dispatchBiomeId,
            durationHours: Number(state.dispatchDurationHours),
            paymentMode: state.dispatchPaymentMode,
          }),
        }),
        (res) => `已派遣海灵前往「${res.biomeName}」巡游 ${res.durationHours} 小时！`,
      );
      return;
    }

    const claimDispBtn = target.closest('[data-pt-claim-dispatch]');
    if (claimDispBtn) {
      const dispatchId = claimDispBtn.getAttribute('data-pt-claim-dispatch');
      void runAction(async () => {
        const res = await apiJson('/api/phantom-tide/dispatches/claim', {
          method: 'POST',
          body: JSON.stringify({ dispatchId }),
        });
        state.lastDispatchReport = res;
        return res;
      }, (res) => `巡游结算完成：带回 ${res.totalFishCount} 条鱼、${(res.variantFishFound || []).length} 条异色鱼与 ${res.spiritDewGained} 份海灵露！`);
      return;
    }

    const mileBtn = target.closest('[data-pt-claim-milestone]');
    if (mileBtn) {
      const milestoneId = mileBtn.getAttribute('data-pt-claim-milestone');
      void runAction(
        () => apiJson('/api/phantom-tide/variants/milestones/claim', {
          method: 'POST',
          body: JSON.stringify({ milestoneId }),
        }),
        (res) => `已领取里程碑「${res.label}」：${res.summary}`,
      );
      return;
    }

    const vLockBtn = target.closest('[data-pt-vlock]');
    if (vLockBtn) {
      const fishId = vLockBtn.getAttribute('data-pt-vlock');
      const variantType = vLockBtn.getAttribute('data-pt-vtype');
      const isLocked = vLockBtn.getAttribute('data-pt-vlock-next') === '1';
      void runAction(
        () => apiJson('/api/phantom-tide/variants/lock', {
          method: 'POST',
          body: JSON.stringify({ fishId, variantType, isLocked }),
        }),
        isLocked ? '已锁定该异色标本。' : '已解锁该异色标本。',
      );
      return;
    }

    const vExtOne = target.closest('[data-pt-vextract-one]');
    if (vExtOne) {
      const fishId = vExtOne.getAttribute('data-pt-vextract-one');
      const variantType = vExtOne.getAttribute('data-pt-vtype');
      void runAction(
        () => apiJson('/api/phantom-tide/variants/extract', {
          method: 'POST',
          body: JSON.stringify({ fishId, variantType }),
        }),
        (res) => `提炼 ${res.extractedCount} 条多余标本，获得 ${fmtNum(res.gleamGained)} 幻潮微光（已自动保留 1 条标本）。`,
      );
      return;
    }

    if (target.closest('[data-pt-extract-batch]')) {
      void runAction(
        () => apiJson('/api/phantom-tide/variants/extract', {
          method: 'POST',
          body: JSON.stringify({ maxRarity: 'epic', extractAll: true }),
        }),
        (res) => `批量提炼 ${fmtNum(res.extractedCount)} 条多余标本，获得 ${fmtNum(res.gleamGained)} 幻潮微光（每种均已保留 1 条标本）。`,
      );
      return;
    }

    const pageBtn = target.closest('[data-pt-page]');
    if (pageBtn) {
      const nextPage = Math.max(1, Number(pageBtn.getAttribute('data-pt-page') || 1));
      state.variantFilter.page = nextPage;
      document.querySelector('.pt-filter-bar')?.scrollIntoView({ block: 'start' });
      void fetchVariants();
      return;
    }

    if (target.closest('[data-pt-craft-elixir]')) {
      void runAction(
        () => apiJson('/api/phantom-tide/workshop/craft-elixir', {
          method: 'POST',
          body: JSON.stringify({ variantType: state.elixirVariantType, batches: 1 }),
        }),
        (res) => `已合成 50 层「幻潮诱发露」，当前生效剩余 ${res.elixirCharges} 杆！`,
      );
      return;
    }

    if (target.closest('[data-pt-exchange-egg]')) {
      void runAction(
        () => apiJson('/api/phantom-tide/workshop/exchange-rare-egg', {
          method: 'POST',
          body: JSON.stringify({ quantity: 1 }),
        }),
        '成功兑换「星渊圣蛋 ×1」！',
      );
    }
  });

  let searchTimer;
  document.addEventListener('input', ev => {
    if (!ev.target.matches?.('[data-pt-filter="search"]')) return;
    state.variantFilter.search = ev.target.value;
    state.variantFilter.page = 1;
    clearTimeout(searchTimer);
    searchTimer = setTimeout(fetchVariants, 260);
  });

  document.addEventListener('change', (ev) => {
    const t = ev.target;
    if (!(t instanceof HTMLElement)) return;

    if (t.matches('[data-pt-feed-rarity]')) {
      const r = t.getAttribute('data-pt-feed-rarity');
      if (r) state.feedRarities[r] = Boolean(t.checked);
      return;
    }
    if (t.matches('[data-pt-feed-prefer]')) {
      state.feedPreferBiomeOnly = Boolean(t.checked);
      return;
    }
    if (t.matches('[data-pt-dispatch-spirit]')) {
      state.dispatchSpiritId = t.value;
      renderPage();
      notifySubscribers();
      return;
    }
    if (t.matches('[data-pt-dispatch-biome]')) {
      state.dispatchBiomeId = t.value;
      return;
    }
    if (t.matches('[data-pt-dispatch-duration]')) {
      state.dispatchDurationHours = Number(t.value || 4);
      renderPage();
      notifySubscribers();
      return;
    }
    if (t.matches('[data-pt-dispatch-pay]')) {
      state.dispatchPaymentMode = t.value === 'gold' ? 'gold' : 'fish';
      return;
    }
    if (t.matches('[data-pt-elixir-type]')) {
      state.elixirVariantType = t.value;
      return;
    }
    if (t.matches('select[data-pt-filter]')) {
      const key = t.getAttribute('data-pt-filter');
      if (key) {
        state.variantFilter[key] = t.value;
        state.variantFilter.page = 1;
        void fetchVariants();
      }
      return;
    }
    if (t.matches('[data-pt-filter-check]')) {
      const key = t.getAttribute('data-pt-filter-check');
      if (key) {
        state.variantFilter[key] = Boolean(t.checked);
        state.variantFilter.page = 1;
        void fetchVariants();
      }
    }
  });

  // Live countdown ticker for active dispatches
  window.setInterval(() => {
    const els = document.querySelectorAll('[data-pt-countdown]');
    if (!els.length) return;
    let turnedReady = false;
    els.forEach((el) => {
      const iso = el.getAttribute('data-pt-countdown');
      if (!iso) return;
      const text = fmtCountdown(iso);
      if (el.textContent !== text) el.textContent = text;
      if (text === '已归来' && !el.classList.contains('pt-pill--ready')) {
        turnedReady = true;
      }
    });
    if (turnedReady) void fetchOverview(true);
  }, 1000);

  // ---- Embedded Integration API for Consolidated Sanctuary & Fishpedia ----
  window.__REELAX_PHANTOM__ = {
    subscribe(fn) {
      subscribers.add(fn);
      return () => subscribers.delete(fn);
    },
    getOverview() {
      return state.overview;
    },
    getToast() {
      return state.toast ? { text: state.toast, kind: state.toastKind } : null;
    },
    fetchOverview,
    fetchVariants,
    fetchFeed,
    getPendingSummary() {
      const ov = state.overview;
      if (!ov) {
        return {
          readyDispatches: 0,
          canClaimStarterEgg: false,
          claimableVariantMilestones: 0,
          unhatchedEggs: 0,
          phantomGleam: 0,
          spiritDew: 0,
          spiritMarks: 0,
          activeCompanionName: null,
          trophyResonance: null,
        };
      }
      return {
        readyDispatches: Number(ov.dispatches?.readyCount || 0),
        canClaimStarterEgg: Boolean(ov.spirits?.canClaimStarterEgg),
        claimableVariantMilestones: Number(ov.variant?.claimableMilestones || 0),
        unhatchedEggs: Number(ov.spirits?.normalEggs || 0) + Number(ov.spirits?.rareEggs || 0),
        phantomGleam: Number(ov.variant?.phantomGleam || 0),
        spiritDew: Number(ov.spirits?.spiritDew || 0),
        spiritMarks: Number(ov.spirits?.spiritMarks || 0),
        activeCompanionName: ov.spirits?.activeCompanion?.name || null,
        activeCompanion: ov.spirits?.activeCompanion || null,
        trophyResonance: ov.trophyResonance || null,
      };
    },
    async claimAllReady() {
      await fetchOverview(true);
      const ov = state.overview;
      if (!ov) return { claimed: false, parts: [] };
      const parts = [];
      if (ov.spirits?.canClaimStarterEgg) {
        await apiJson('/api/phantom-tide/spirits/claim-starter', { method: 'POST', body: '{}' });
        parts.push('潮汐灵蛋 ×1');
      }
      const dispRes = await claimAllReadyDispatches();
      if (dispRes.count > 0) {
        parts.push(`巡游 ${dispRes.count} 队（鱼获 ${dispRes.totalFish} · 异色 ${dispRes.totalVariants} · 海灵露 +${dispRes.totalDew}）`);
      }
      const claimableMiles = [
        ...(ov.variant?.milestones || []),
        ...(ov.variant?.grandSlamMilestones || []),
      ].filter((m) => m.canClaim && !m.claimed);
      if (claimableMiles.length > 0) {
        let mileCount = 0;
        for (const m of claimableMiles) {
          try {
            await apiJson('/api/phantom-tide/variants/milestones/claim', {
              method: 'POST',
              body: JSON.stringify({ milestoneId: m.id }),
            });
            mileCount += 1;
          } catch {}
        }
        if (mileCount > 0) parts.push(`异色里程碑 ×${mileCount}`);
      }
      if (parts.length > 0) {
        await fetchOverview(true);
        if (state.variants) await fetchVariants();
        refreshFishingPanel();
      }
      return { claimed: parts.length > 0, parts };
    },
    renderSpiritsAndDispatchesHtml() {
      const ov = state.overview;
      if (!ov) {
        void fetchOverview(false);
        return `<div class="pt-spirit-desc" style="padding:28px;text-align:center;">正在加载海灵与巡游数据…</div>`;
      }
      return `
        <div data-pt-embed="spirits" class="pt-embed-stack">
          ${state.toast ? `<div class="explore-status" role="${state.toastKind === 'error' ? 'alert' : 'status'}">${esc(state.toast)}</div>` : ''}
          ${buildDispatchesTabHtml(ov)}
          ${buildSpiritsTabHtml(ov)}
        </div>
      `;
    },
    renderWorkshopHtml() {
      const ov = state.overview;
      if (!ov) {
        void fetchOverview(false);
        return `<div class="pt-spirit-desc" style="padding:28px;text-align:center;">正在加载幻潮微光工坊…</div>`;
      }
      return `
        <div data-pt-embed="workshop" class="pt-embed-stack">
          ${state.toast ? `<div class="explore-status" role="${state.toastKind === 'error' ? 'alert' : 'status'}">${esc(state.toast)}</div>` : ''}
          ${buildWorkshopTabHtml(ov)}
        </div>
      `;
    },
    renderVariantsHtml() {
      const ov = state.overview;
      if (!ov) {
        void fetchOverview(false);
        return `<div class="pt-spirit-desc" style="padding:28px;text-align:center;">正在加载四色异色图鉴…</div>`;
      }
      if (!state.variants && !state.variantsLoading) {
        void fetchVariants();
      }
      return `
        <div data-pt-embed="variants" class="pt-embed-stack">
          ${state.toast ? `<div class="explore-status" role="${state.toastKind === 'error' ? 'alert' : 'status'}">${esc(state.toast)}</div>` : ''}
          ${state.variantsError ? `<div role="alert" class="explore-error">${esc(state.variantsError)}</div>` : ''}
          ${buildVariantsTabHtml(ov)}
        </div>
      `;
    },
    renderFeedHtml() {
      if (!state.feed && !state.feedLoading) {
        void fetchFeed();
      }
      return `<div data-pt-embed="feed" class="pt-embed-stack">${buildFeedTabHtml()}</div>`;
    },
  };

  // ---- Register Hidden Redirect Route (merged into Ecological Sanctuary & Fishpedia) ----
  function initSidebarEntry() {
    const oldCard = document.getElementById(CARD_ID);
    if (oldCard) oldCard.remove();
    const oldBanner = document.getElementById(FISHPEDIA_BANNER_ID);
    if (oldBanner) oldBanner.remove();

    if (window.__REELAX_SIDEBAR__) {
      window.__REELAX_SIDEBAR__.register({
        id: SIDEBAR_ID,
        group: 'explore',
        order: 15,
        hidden: true,
        label: '幻潮海灵',
        title: '已融合至「生态海馆」与「图鉴」',
        iconSvg: SIDEBAR_ICON_SVG,
        onSidebarReady: () => { if (!state.overview) void fetchOverview(false); },
        onShow: showPage,
        onHide: hidePage,
      });
    }
  }

  if (document.body) {
    initSidebarEntry();
  } else {
    document.addEventListener('DOMContentLoaded', initSidebarEntry);
  }
})();
