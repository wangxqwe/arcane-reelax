(function () {
  if (window.__REELAX_PHANTOM_TIDE_LOADED__) return;
  window.__REELAX_PHANTOM_TIDE_LOADED__ = true;

  const CARD_ID = 'pt-fishing-card';
  const FISHPEDIA_BANNER_ID = 'pt-fishpedia-banner';
  const MODAL_ID = 'pt-modal-backdrop';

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
    modalOpen: false,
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

  function setToast(kind, msg) {
    state.toastKind = kind;
    state.toast = msg;
    renderModal();
    if (msg) {
      window.setTimeout(() => {
        if (state.toast === msg) {
          state.toast = null;
          renderModal();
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
    try {
      const data = await apiJson('/api/phantom-tide/overview', { method: 'GET' });
      state.overview = data;
      state.overviewFetchedAt = Date.now();
      ensureDefaultSelections();
    } catch {
      // unauthenticated or transient
    } finally {
      state.overviewLoading = false;
      renderCard();
      renderFishpediaBanner();
      if (state.modalOpen) renderModal();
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
    if (state.variantsLoading) return;
    state.variantsLoading = true;
    if (state.modalOpen) renderModal();
    try {
      const f = state.variantFilter;
      const qs = new URLSearchParams({
        biomeId: f.biomeId,
        rarity: f.rarity,
        variantType: f.variantType,
        onlyOwned: f.onlyOwned ? '1' : '0',
        onlyExtractable: f.onlyExtractable ? '1' : '0',
        search: f.search || '',
        page: String(f.page || 1),
        pageSize: '24',
      });
      state.variants = await apiJson(`/api/phantom-tide/variants?${qs.toString()}`, { method: 'GET' });
    } catch (err) {
      setToast('error', err.message || '加载异色博物志失败');
    } finally {
      state.variantsLoading = false;
      if (state.modalOpen) renderModal();
    }
  }

  async function fetchFeed() {
    if (state.feedLoading) return;
    state.feedLoading = true;
    if (state.modalOpen) renderModal();
    try {
      state.feed = await apiJson('/api/phantom-tide/feed?limit=35', { method: 'GET' });
    } catch (err) {
      setToast('error', err.message || '加载全服速报失败');
    } finally {
      state.feedLoading = false;
      if (state.modalOpen) renderModal();
    }
  }

  function refreshFishingPanel() {
    try {
      if (typeof window.__REELAX_REFRESH_FISHING_STATE__ === 'function') {
        window.__REELAX_REFRESH_FISHING_STATE__();
      }
    } catch {
      // ignore
    }
  }

  function openModal(tab) {
    state.modalOpen = true;
    if (tab) state.activeTab = tab;
    renderModal();
    void fetchOverview(true);
    if (state.activeTab === 'variants') void fetchVariants();
    if (state.activeTab === 'feed') void fetchFeed();
  }

  function closeModal() {
    state.modalOpen = false;
    const el = document.getElementById(MODAL_ID);
    if (el) el.remove();
  }

  // ---- Card on Fishing Page ----
  function buildCardHtml() {
    const ov = state.overview;
    if (!ov) {
      return `
        <div class="pt-card-row">
          <div class="pt-card-left">
            <div class="pt-card-info">
              <div class="pt-card-head"><span class="pt-badge">幻潮 · 海灵殿</span></div>
              <div class="pt-card-meta"><span>正在加载生态异色与潮汐海灵状态…</span></div>
            </div>
          </div>
        </div>
      `;
    }
    const v = ov.variant;
    const s = ov.spirits;
    const d = ov.dispatches;
    const tr = ov.trophyResonance || { trophySpeciesCount: 0, currentTier: 0, currentLabel: '未激活', variantRateBonusPct: 0, trophyRateBonusPct: 0 };
    const comp = s.activeCompanion;
    const activeCount = (d.active || []).length;
    const readyCount = Number(d.readyCount || 0);
    const nextReturn = (d.active || []).filter((x) => !x.ready).sort((a, b) => Date.parse(a.endsAt) - Date.parse(b.endsAt))[0];

    const avatarHtml = comp
      ? `<div class="pt-spirit-art pt-card-avatar ${comp.isShiny ? 'is-shiny' : ''}"><img src="${esc(comp.imagePath)}" alt="${esc(comp.name)}" /></div>`
      : `<div class="pt-spirit-art pt-card-avatar"><img src="${esc(s.eggAssets.normal.imagePath)}" alt="潮汐灵蛋" /></div>`;

    return `
      <div class="pt-card-row">
        <div class="pt-card-left">
          ${avatarHtml}
          <div class="pt-card-info">
            <div class="pt-card-head">
              <span class="pt-badge">幻潮 · 海灵殿</span>
              ${comp
                ? `<span class="pt-pill" style="border-color:${esc(comp.affinityColor)}">随行：${esc(comp.name)} Lv.${comp.level}${comp.isShiny ? ' ✦闪光' : ''}（${esc(comp.affinityName)} +${comp.variantBonusPct}% · 巨物率 +${comp.trophyRateBonusPct || 0}%）</span>`
                : `<span class="pt-pill">${s.canClaimStarterEgg ? '可免费领引导灵蛋' : s.ownedCount > 0 ? '未设置随行海灵' : '满 100 杆领海灵蛋'}</span>`}
              ${tr.currentTier > 0
                ? `<span class="pt-crown-badge pt-crown-badge--trophy">👑 巨物威压·${esc(tr.currentLabel)}（巨物/异色 +${tr.trophyRateBonusPct}%）</span>`
                : `<span class="pt-pill">👑 巨物威压 ${tr.trophySpeciesCount}/5 种</span>`}
              ${v.elixirCharges > 0 ? `<span class="pt-pill pt-pill--elixir">诱发露·${esc(v.elixirVariantName)} 剩 ${v.elixirCharges} 杆</span>` : ''}
              ${readyCount > 0
                ? `<span class="pt-pill pt-pill--ready">巡游可领取 ×${readyCount}</span>`
                : activeCount > 0 && nextReturn
                  ? `<span class="pt-pill">巡游中 ${activeCount}/${d.unlockedSlots} · ${esc(fmtCountdown(nextReturn.endsAt))}</span>`
                  : `<span class="pt-pill">巡游队列 ${activeCount}/${d.unlockedSlots}</span>`}
            </div>
            <div class="pt-card-meta">
              <span>异色图鉴 <b>${fmtNum(v.discoveredCombos)}</b>/${fmtNum(v.totalPossibleCombos)}</span>
              <span>异色保底 <b>${fmtNum(v.dryCasts)}</b>/${fmtNum(v.hardPity)}</span>
              <span>巨物收集 <b>${fmtNum(tr.trophySpeciesCount)}</b> 种</span>
              <span>海灵 <b>${s.ownedCount}</b>/${s.totalSpeciesCount}</span>
              <span>灵蛋 <b>${s.normalEggs}</b> / 圣蛋 <b>${s.rareEggs}</b></span>
              <span>幻潮微光 <b>${fmtNum(v.phantomGleam)}</b></span>
            </div>
          </div>
        </div>
        <div class="pt-card-actions">
          ${readyCount > 0
            ? `<button type="button" class="pt-btn pt-btn--accent" data-pt-open="dispatches">领取巡游 <span class="pt-dot-count">${readyCount}</span></button>`
            : ''}
          <button type="button" class="pt-btn pt-btn--primary" data-pt-open="spirits">
            海灵与异色${ov.redDotCount > 0 ? ` <span class="pt-dot-count">${ov.redDotCount}</span>` : ''}
          </button>
        </div>
      </div>
    `;
  }

  function renderCard() {
    const el = document.getElementById(CARD_ID);
    if (!el) return;
    el.innerHTML = buildCardHtml();
  }

  function renderFishpediaBanner() {
    const el = document.getElementById(FISHPEDIA_BANNER_ID);
    if (!el) return;
    const ov = state.overview;
    const combos = ov ? fmtNum(ov.variant.discoveredCombos) : '-';
    const total = ov ? fmtNum(ov.variant.totalPossibleCombos) : '4,488';
    const species = ov ? fmtNum(ov.variant.discoveredSpecies) : '-';
    el.innerHTML = `
      <div class="pt-fishpedia-banner-copy">
        <strong>✨ 幻潮异色博物志（全图鉴 4 色生态变异）</strong>
        <small>已点亮 ${combos} / ${total} 条四色变异（覆盖 ${species} 种鱼）· 0 消耗共鸣解锁海灵派遣槽、专属头像光环与动态称号</small>
      </div>
      <button type="button" class="pt-btn pt-btn--primary" data-pt-open="variants">查看异色博物志</button>
    `;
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
            <h3>🎁 初次启程 · 免费领取「潮汐灵蛋」</h3>
            <div class="pt-spirit-desc">累计抛竿满 ${fmtNum(s.starterEggRequiredCasts)} 杆即可免费获得 1 颗潮汐灵蛋（当前累计 ${fmtNum(s.playerTotalCasts)} 杆），立刻孵化你的第一只海灵并开启副图巡游！</div>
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
          <h3>✨ 本次孵化结果（${state.lastHatchResult.hatchedCount} 颗）</h3>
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
            <div class="pt-spirit-card ${isSelected ? 'is-selected' : ''} ${!inst ? 'is-unowned' : ''}" ${inst ? `data-pt-select-spirit="${esc(inst.id)}"` : ''}>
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
            </div>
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
        <div class="pt-section-card">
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
                <h3>🐟 安全喂鱼升级</h3>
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
                <h3>✨ 特性词条（${inst.traits.length}/${inst.maxTraitSlots} 槽）</h3>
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

    const reportHtml = state.lastDispatchReport ? `
      <div class="pt-section-card" style="border-color: rgba(16,185,129,0.55);">
        <div class="pt-section-head">
          <h3>📦 巡游归来战报 · ${esc(state.lastDispatchReport.spiritName)}（${esc(state.lastDispatchReport.biomeName)}）</h3>
          <button type="button" class="pt-btn pt-btn--sm pt-btn--ghost" data-pt-clear-report="1">收起</button>
        </div>
        <div class="pt-stat-strip">
          <div class="pt-stat-box"><span>带回补课鱼获</span><strong>${fmtNum(state.lastDispatchReport.totalFishCount)} 条</strong><small>已存入背包并点亮图鉴</small></div>
          <div class="pt-stat-box"><span>发现异色鱼</span><strong>${(state.lastDispatchReport.variantFishFound || []).length} 条</strong><small>已存入独立异色标本仓</small></div>
          <div class="pt-stat-box"><span>海灵露 & 成长</span><strong>+${state.lastDispatchReport.spiritDewGained} 露</strong><small>海灵经验 +${fmtNum(state.lastDispatchReport.spiritExpGained)} (Lv.${state.lastDispatchReport.spiritLevelAfter})</small></div>
          ${state.lastDispatchReport.furnaceCarbonGained > 0 || state.lastDispatchReport.bonusNormalEgg > 0
            ? `<div class="pt-stat-box"><span>额外惊喜</span><strong>${state.lastDispatchReport.furnaceCarbonGained > 0 ? `炉岩碳 ×${state.lastDispatchReport.furnaceCarbonGained}` : ''} ${state.lastDispatchReport.bonusNormalEgg > 0 ? '潮汐灵蛋 ×1' : ''}</strong></div>`
            : ''}
        </div>
        ${(state.lastDispatchReport.variantFishFound || []).length > 0 ? `
          <div style="display:flex;gap:8px;flex-wrap:wrap;">
            ${state.lastDispatchReport.variantFishFound.map((vf) => `
              <span class="pt-pill pt-pill--elixir">${vf.trophyTier === 'legendary_trophy' ? '🌟传奇巨物·' : vf.trophyTier === 'trophy' ? '👑巨物·' : '✨ '}[${esc(vf.variantName)}] ${esc(vf.name)} (${fmtWeight(vf.weightGrams)})</span>
            `).join('')}
          </div>
        ` : ''}
        <div style="display:flex;gap:6px;flex-wrap:wrap;font-size:12px;">
          ${(state.lastDispatchReport.fishCaught || []).slice(0, 12).map((fc) => `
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

    const durCfg = (d.durations || []).find((x) => x.hours === Number(state.dispatchDurationHours)) || d.durations[0];
    const hasFreeSlot = (d.active || []).length < d.unlockedSlots;

    return `
      <div class="pt-stat-strip">
        <div class="pt-stat-box"><span>已解锁巡游队列</span><strong>${d.unlockedSlots} / ${d.maxSlots}</strong><small>异色图鉴 15 / 60 条解锁第 2 / 3 队</small></div>
        <div class="pt-stat-box"><span>今日已结算次数</span><strong>${d.dailyClaimsUsed} / ${d.dailyClaimsLimit}</strong><small>每日 00:00 重置，护肝防通胀</small></div>
        <div class="pt-stat-box"><span>副图补课机制</span><strong>智能偏向专精/图鉴</strong><small>同时独立搜寻老图异色鱼，不占用主号钓鱼</small></div>
      </div>
      ${reportHtml}
      <div class="pt-dispatch-slots">${slotsHtml}</div>

      <div class="pt-section-card">
        <div class="pt-section-head">
          <h3>🧭 发起新的副图巡游</h3>
          <small style="color:var(--muted);">巡游不产直接金币与主号经验，不计入赛事/巨物榜；专攻老图专精鱼、图鉴与异色鱼！</small>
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
                      ${esc(opt.label)}（${opt.variantRolls} 次异色搜寻）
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
            <div style="display:flex;justify-content:flex-end;">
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
      phantomGleam: ov.variant.phantomGleam,
      dryCasts: ov.variant.dryCasts,
      hardPity: ov.variant.hardPity,
      pityReductionPct: ov.variant.pityReductionPct,
      totalExtractableQty: 0,
      totalExtractableGleam: 0,
    };
    const milestones = data?.milestones || ov.variant.milestones || [];
    const biomeList = data?.biomeProgress || [];
    const tr = ov.trophyResonance || { trophySpeciesCount: 0, currentTier: 0, currentLabel: '未激活', nextRequiredSpecies: 5, variantRateBonusPct: 0, dispatchVariantBonusPct: 0, trophyRateBonusPct: 0, tiers: [] };
    const f = state.variantFilter;

    const trophyResonanceCardHtml = `
      <div class="pt-section-card" style="border-color: rgba(245, 158, 11, 0.45);">
        <div class="pt-section-head">
          <div>
            <h3>👑 巨物联动 · 巨物威压共鸣（已捕获 ${fmtNum(tr.trophySpeciesCount)} 种巨物/传奇巨物）</h3>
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
            <div class="pt-fish-card">
              <div class="pt-fish-head">
                <div>
                  <strong style="color:${esc(RARITY_COLORS[item.rarity] || 'inherit')}">${esc(item.fishName)}</strong>
                  <small> · ${esc(RARITY_LABELS[item.rarity] || item.rarity)}</small>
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
                          <button type="button" class="pt-icon-btn" data-pt-vextract-one="${esc(item.fishId)}" data-pt-vtype="${esc(vc.variantType)}" ${!canExtract || state.busy ? 'disabled' : ''} title="保留1条，每条多余可得 ${vc.gleamEach} 微光（巨物×1.5 / 传奇巨物×2.5）">提炼</button>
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
        <div class="pt-stat-box"><span>四色全收集进度</span><strong>${fmtNum(summary.discoveredCombos)} / ${fmtNum(summary.totalPossibleCombos)}</strong><small>已覆盖 ${fmtNum(summary.discoveredSpecies)} / ${fmtNum(summary.totalSpecies)} 种鱼 · 👑王冠巨物异色 ${fmtNum(summary.trophyCrownCombos || 0)} 条</small></div>
        <div class="pt-stat-box"><span>异色保底进度</span><strong>${fmtNum(summary.dryCasts)} / ${fmtNum(summary.hardPity)}</strong><small>共鸣缩减 -${summary.pityReductionPct}% · 巨物额外 +5 格 / 传奇巨物必出</small></div>
        <div class="pt-stat-box"><span>幻潮微光</span><strong>${fmtNum(summary.phantomGleam)}</strong><small>可提炼多余标本：${fmtNum(summary.totalExtractableQty)} 条（+${fmtNum(summary.totalExtractableGleam)}，巨物提炼最高 2.5×）</small></div>
      </div>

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
          <h3>🧪 合成「幻潮诱发露」（50 层 / 150 微光）</h3>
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
          <h3>🌌 海灵印记保底兑换「星渊圣蛋」</h3>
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
        <h3>✨ 生态变异天气亲和速查表</h3>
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

  function renderModal() {
    if (!state.modalOpen) return;
    let backdrop = document.getElementById(MODAL_ID);
    if (!backdrop) {
      backdrop = document.createElement('div');
      backdrop.id = MODAL_ID;
      backdrop.className = 'pt-modal-backdrop';
      document.body.appendChild(backdrop);
    }

    const ov = state.overview;
    const tabs = [
      { id: 'spirits', label: '🐾 海灵与孵化', dot: (ov?.spirits?.canClaimStarterEgg ? 1 : 0) },
      { id: 'dispatches', label: '🧭 副图巡游', dot: Number(ov?.dispatches?.readyCount || 0) },
      { id: 'variants', label: '✨ 异色博物志', dot: Number(ov?.variant?.claimableMilestones || 0) },
      { id: 'workshop', label: '🧪 幻潮工坊', dot: 0 },
      { id: 'feed', label: '📣 全服速报', dot: 0 },
    ];

    let bodyContent = `<div class="pt-spirit-desc" style="padding:28px;text-align:center;">正在加载幻潮 · 海灵殿数据…</div>`;
    if (ov) {
      if (state.activeTab === 'spirits') bodyContent = buildSpiritsTabHtml(ov);
      else if (state.activeTab === 'dispatches') bodyContent = buildDispatchesTabHtml(ov);
      else if (state.activeTab === 'variants') bodyContent = buildVariantsTabHtml(ov);
      else if (state.activeTab === 'workshop') bodyContent = buildWorkshopTabHtml(ov);
      else if (state.activeTab === 'feed') bodyContent = buildFeedTabHtml();
    }

    backdrop.innerHTML = `
      <div class="pt-modal" role="dialog" aria-modal="true" aria-label="幻潮 · 海灵殿">
        <div class="pt-modal-header">
          <div class="pt-modal-title">
            <h2>🌊 幻潮 · 海灵殿</h2>
            <p>全图鉴 4 色生态变异 × 潮汐海灵随行养成与副图巡游补课</p>
          </div>
          <button type="button" class="pt-btn pt-btn--ghost" data-pt-close="1">关闭</button>
        </div>
        <div class="pt-modal-tabs">
          ${tabs.map((t) => `
            <button type="button" class="pt-tab ${state.activeTab === t.id ? 'is-active' : ''}" data-pt-tab="${t.id}">
              ${esc(t.label)}${t.dot > 0 ? ` <span class="pt-dot-count">${t.dot}</span>` : ''}
            </button>
          `).join('')}
        </div>
        <div class="pt-modal-body">
          ${state.toast ? `<div class="pt-toast pt-toast--${esc(state.toastKind)}">${esc(state.toast)}</div>` : ''}
          ${bodyContent}
        </div>
      </div>
    `;
  }

  // ---- Action Handlers ----
  async function runAction(fn, onSuccessMsg) {
    if (state.busy) return;
    state.busy = true;
    renderModal();
    try {
      const res = await fn();
      await fetchOverview(true);
      if (state.activeTab === 'variants') await fetchVariants();
      if (state.activeTab === 'feed') await fetchFeed();
      refreshFishingPanel();
      if (onSuccessMsg) {
        const msg = typeof onSuccessMsg === 'function' ? onSuccessMsg(res) : onSuccessMsg;
        if (msg) setToast('success', msg);
      }
    } catch (err) {
      setToast('error', err.message || '操作失败');
    } finally {
      state.busy = false;
      renderModal();
      renderCard();
    }
  }

  // ---- Event Delegation ----
  document.addEventListener('click', (ev) => {
    const target = ev.target instanceof Element ? ev.target : null;
    if (!target) return;

    if (target.id === MODAL_ID) {
      closeModal();
      return;
    }

    const openBtn = target.closest('[data-pt-open]');
    if (openBtn) {
      openModal(openBtn.getAttribute('data-pt-open') || 'spirits');
      return;
    }

    if (target.closest('[data-pt-close]')) {
      closeModal();
      return;
    }

    const tabBtn = target.closest('[data-pt-tab], [data-pt-open-tab]');
    if (tabBtn) {
      const tab = tabBtn.getAttribute('data-pt-tab') || tabBtn.getAttribute('data-pt-open-tab');
      if (tab) {
        state.activeTab = tab;
        if (tab === 'variants') void fetchVariants();
        if (tab === 'feed') void fetchFeed();
        renderModal();
      }
      return;
    }

    if (target.closest('[data-pt-clear-hatch]')) {
      state.lastHatchResult = null;
      renderModal();
      return;
    }

    if (target.closest('[data-pt-clear-report]')) {
      state.lastDispatchReport = null;
      renderModal();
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
      renderModal();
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
      renderModal();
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
      renderModal();
      return;
    }
    if (t.matches('[data-pt-dispatch-biome]')) {
      state.dispatchBiomeId = t.value;
      return;
    }
    if (t.matches('[data-pt-dispatch-duration]')) {
      state.dispatchDurationHours = Number(t.value || 4);
      renderModal();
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
    if (t.matches('[data-pt-filter]')) {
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

  document.addEventListener('keydown', (ev) => {
    if (ev.key === 'Escape' && state.modalOpen) closeModal();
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

  // ---- Mount Observer (Fishing page card & Fishpedia page banner) ----
  let mountScheduled = false;

  function ensureMounted() {
    mountScheduled = false;

    const configBody = document.querySelector('.fishing-page .config-body, .config-body');
    if (configBody && !document.getElementById(CARD_ID)) {
      const card = document.createElement('div');
      card.id = CARD_ID;
      card.className = 'pt-fishing-card';
      const vrCard = document.getElementById('vr-fishing-card');
      const tePanel = document.getElementById('te-fishing-panel');
      if (vrCard && vrCard.parentNode === configBody) {
        vrCard.insertAdjacentElement('afterend', card);
      } else if (tePanel && tePanel.parentNode === configBody) {
        tePanel.insertAdjacentElement('afterend', card);
      } else {
        configBody.appendChild(card);
      }
      renderCard();
      void fetchOverview(false);
    }

    const fishpediaPage = document.querySelector('.fishpedia-page, .encyclopedia-page');
    if (fishpediaPage && !document.getElementById(FISHPEDIA_BANNER_ID)) {
      const banner = document.createElement('div');
      banner.id = FISHPEDIA_BANNER_ID;
      banner.className = 'pt-fishpedia-banner';
      const teBanner = document.getElementById('te-fishpedia-banner');
      if (teBanner && teBanner.parentNode) {
        teBanner.insertAdjacentElement('afterend', banner);
      } else {
        const heading = fishpediaPage.querySelector('.page-heading');
        if (heading && heading.parentNode) heading.insertAdjacentElement('afterend', banner);
        else fishpediaPage.prepend(banner);
      }
      renderFishpediaBanner();
      void fetchOverview(false);
    }
  }

  function scheduleMount() {
    if (mountScheduled) return;
    mountScheduled = true;
    window.requestAnimationFrame(ensureMounted);
  }

  const observer = new MutationObserver((mutations) => {
    for (const m of mutations) {
      if (m.target instanceof Element && (m.target.closest(`#${CARD_ID}`) || m.target.closest(`#${MODAL_ID}`) || m.target.closest(`#${FISHPEDIA_BANNER_ID}`))) {
        continue;
      }
      if ((!document.getElementById(CARD_ID) && document.querySelector('.config-body')) ||
          (!document.getElementById(FISHPEDIA_BANNER_ID) && document.querySelector('.fishpedia-page, .encyclopedia-page'))) {
        scheduleMount();
        return;
      }
    }
  });

  if (document.body) {
    observer.observe(document.body, { childList: true, subtree: true });
    scheduleMount();
  } else {
    document.addEventListener('DOMContentLoaded', () => {
      observer.observe(document.body, { childList: true, subtree: true });
      scheduleMount();
    });
  }
})();
