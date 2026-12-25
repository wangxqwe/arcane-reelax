(function () {
  if (window.__REELAX_ARCANE_AQUARIUM_LOADED__) return;
  window.__REELAX_ARCANE_AQUARIUM_LOADED__ = true;

  const CARD_ID = 'aq-fishing-card';
  const FISHPEDIA_BANNER_ID = 'aq-fishpedia-banner';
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
    pageOpen: false,
    activeTab: 'hall', // 'hall' | 'picker' | 'spirits' | 'workshop' | 'showcase' | 'visit'
    showcaseFeedOpen: false,
    selectedTankIndex: 1,
    targetSlot: null, // null = first empty slot, or number = replace that slot
    zenMode: false,
    selectedFishKey: null,
    pool: null,
    poolLoading: false,
    poolFilter: {
      source: 'all',
      rarity: 'all',
      onlyTrophy: false,
      onlyUnplaced: true,
      search: '',
      page: 1,
    },
    showcase: null,
    showcaseLoading: false,
    showcaseSort: 'score', // 'score' | 'likes'
    visitData: null,
    visitLoading: false,
    visitTankIndex: 1,
    busy: false,
    toast: null,
    toastKind: 'info',
  };

  // ---- Live Animation Engine State ----
  const anim = {
    rafId: 0,
    stageEl: null,
    canvasEl: null,
    ctx: null,
    tankSignature: '',
    swimmers: [],
    guardian: null,
    particles: [],
    ripples: [],
    foodPellets: [],
    lastFrameMs: 0,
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
    if (g <= 0) return '—';
    return `${(g / 1000).toFixed(2)}kg`;
  }

  function fmtPct(v, decimals) {
    const num = Number(v || 0);
    const d = decimals === 2 ? 2 : 1;
    return `+${num.toFixed(d).replace(/\.00$/, '').replace(/\.0$/, '')}%`;
  }

  function renderFishBonusInline(b) {
    if (!b) return '';
    const parts = [];
    if (b.xpPct > 0) parts.push(`经验${fmtPct(b.xpPct, 2)}`);
    if (b.goldPct > 0) parts.push(`金币${fmtPct(b.goldPct, 2)}`);
    if (b.treasurePct > 0) parts.push(`寻宝${fmtPct(b.treasurePct, 2)}`);
    if (b.highRarityPct > 0) parts.push(`高阶${fmtPct(b.highRarityPct, 2)}`);
    return parts.slice(0, 3).join(' · ');
  }

  function renderActiveBonusesBarHtml(ab, subtitle) {
    if (!ab) return '';
    const caps = ab.caps || {
      xpBonusPct: 100,
      goldBonusPct: 100,
      treasureBonusPct: 60,
      highRarityBonusPct: 35,
      weightBonusPct: 50,
      trophyRateBonusPct: 80,
      variantRateBonusPct: 80,
    };
    const cells = [
      { label: '⚡ 钓鱼经验', val: ab.xpBonusPct, cap: caps.xpBonusPct, hot: true },
      { label: '🪙 直接金币', val: ab.goldBonusPct, cap: caps.goldBonusPct, hot: true },
      { label: '🎁 寻宝权重', val: ab.treasureBonusPct, cap: caps.treasureBonusPct, hot: false },
      { label: '✨ 高阶鱼权重', val: ab.highRarityBonusPct, cap: caps.highRarityBonusPct, hot: false },
      { label: '⚖️ 鱼体重', val: ab.weightBonusPct, cap: caps.weightBonusPct, hot: false },
      { label: '👑 巨物率', val: ab.trophyRateBonusPct, cap: caps.trophyRateBonusPct, hot: false },
      { label: '🌈 异色变异率', val: ab.variantRateBonusPct, cap: caps.variantRateBonusPct, hot: false },
    ];
    return `
      <div class="aq-bonuses-panel">
        <div class="aq-bonuses-head">
          <span>缸内鱼群实时加成（独立乘区 · 品质 × 重量直接决定）</span>
          <span class="aq-section-sub">${esc(subtitle || `已入馆 ${ab.displayedFishCount || 0} 尾 · 总重 ${fmtWeight(ab.totalWeightGrams)} · 全属性独立乘区生效，钓获更重鱼王自动实时提升`)}</span>
        </div>
        <div class="aq-bonuses-grid">
          ${cells.map((c) => `
            <div class="aq-bonus-cell ${c.hot ? 'is-hot' : ''}" title="独立乘区加成 · 全馆上限 +${c.cap}%">
              <span class="aq-bonus-label">${c.label}</span>
              <span class="aq-bonus-val">${fmtPct(c.val, 1)}</span>
            </div>
          `).join('')}
        </div>
      </div>
    `;
  }

  function fishImgClass(entry) {
    if (entry.source === 'rift') return 'aq-fish-img--rift';
    if (entry.source === 'variant' && entry.variantType) return `aq-fish-img--${entry.variantType}`;
    return 'aq-fish-img--normal';
  }

  function setToast(kind, msg) {
    state.toastKind = kind;
    state.toast = msg;
    renderPage();
    if (msg) {
      window.setTimeout(() => {
        if (state.toast === msg) {
          state.toast = null;
          renderPage();
        }
      }, 4800);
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
      const msg = data?.error?.message || data?.message || `请求失败 (${res.status})`;
      throw new Error(msg);
    }
    return data;
  }

  function refreshFishingState() {
    pages.refreshPlayer();
  }

  async function fetchOverview(force) {
    if (state.overviewLoading) return;
    if (!force && state.overview && Date.now() - state.overviewFetchedAt < 30_000) return;
    state.overviewLoading = true;
    state.loadError = null;
    try {
      const data = await apiJson('/api/aquarium/overview', { method: 'GET' });
      state.overview = data;
      state.overviewFetchedAt = Date.now();
      if (state.selectedTankIndex > (data.hall?.unlockedTanks || 1)) {
        state.selectedTankIndex = 1;
      }
    } catch (err) {
      state.loadError = err.message || '加载失败，请稍后重试';
    } finally {
      state.overviewLoading = false;
      renderCard();
      renderFishpediaBanner();
      if (state.pageOpen) renderPage();
    }
  }

  function fetchPool() {
    return pages.loadSection(state, 'picker', 'pool', () => {
      const f = state.poolFilter;
      const qs = new URLSearchParams({
        tankIndex: String(state.selectedTankIndex),
        page: String(f.page),
        pageSize: '24',
      });
      if (f.source !== 'all') qs.set('source', f.source);
      if (f.rarity !== 'all') qs.set('rarity', f.rarity);
      if (f.onlyTrophy) qs.set('onlyTrophy', '1');
      if (f.onlyUnplaced) qs.set('onlyUnplaced', '1');
      if (f.search.trim()) qs.set('search', f.search.trim());
      return apiJson(`/api/aquarium/pool?${qs.toString()}`, { method: 'GET' });
    }, renderPage);
  }

  function fetchShowcase() {
    return pages.loadSection(state, 'showcase', 'showcase', () => {
      return apiJson(`/api/aquarium/showcase?sortBy=${encodeURIComponent(state.showcaseSort)}&limit=30`, { method: 'GET' });
    }, renderPage);
  }

  let visitRequest = 0;
  async function openVisitHall(hostPlayerId) {
    const request = ++visitRequest;
    state.visitLoading = true;
    state.activeTab = 'visit';
    state.visitTankIndex = 1;
    state.selectedFishKey = null;
    renderPage();
    try {
      const data = await apiJson(`/api/aquarium/visit/${encodeURIComponent(hostPlayerId)}`, { method: 'GET' });
      if (request === visitRequest) state.visitData = data;
    } catch (err) {
      if (request !== visitRequest || !state.pageOpen) return;
      setToast('error', err.message || '无法进入该海馆参观');
      pages.open(SIDEBAR_ID, 'showcase', {}, true);
    } finally {
      if (request === visitRequest) state.visitLoading = false;
      renderPage();
    }
  }

  async function runAction(fn, successMsg, afterFn) {
    if (state.busy) return;
    state.busy = true;
    renderPage();
    try {
      const res = await fn();
      if (res && res.overview) {
        state.overview = res.overview;
        state.overviewFetchedAt = Date.now();
      } else if (res && res.hall && res.tanks) {
        state.overview = res;
        state.overviewFetchedAt = Date.now();
      }
      refreshFishingState();
      if (typeof afterFn === 'function') afterFn(res);
      renderCard();
      renderFishpediaBanner();
      setToast('success', typeof successMsg === 'function' ? successMsg(res) : successMsg);
    } catch (err) {
      setToast('error', err.message || '操作失败');
    } finally {
      state.busy = false;
      renderPage();
    }
  }

  const SIDEBAR_ID = 'arcane-aquarium';
  const SIDEBAR_ICON_SVG = '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="5" width="18" height="14" rx="2"/><path d="M3 10c2.5-1.2 4.5 1.2 7 0s4.5-1.2 7 0 2.5 1.2 4 0"/><circle cx="9.5" cy="14.5" r="1.3"/><path d="M14 14.5c1.2-.8 2.4-.8 3.5 0"/></svg>';

  function syncSidebarItem() {
    if (!window.__REELAX_SIDEBAR__) return;
    const ov = state.overview;
    const pt = window.__REELAX_PHANTOM__?.getPendingSummary?.();
    let badge = '';
    let dot = false;
    let dotLabel = '';

    const readyDispatches = Number(pt?.readyDispatches || 0);
    const aqMilestones = (ov?.milestones || []).filter((m) => m.claimable).length;
    const varMilestones = Number(pt?.claimableVariantMilestones || 0);
    const starterEgg = pt?.canClaimStarterEgg ? 1 : 0;
    const totalClaimable = aqMilestones + varMilestones + starterEgg;
    const pendingPearl = Number(ov?.harvest?.pendingPearl || 0);
    const elapsedMin = Number(ov?.harvest?.elapsedMinutes || 0);
    const harvestMature = Boolean(ov?.harvest?.canHarvest && pendingPearl > 0 && elapsedMin >= 360);

    if (readyDispatches > 0) {
      badge = `巡游 ${readyDispatches}`;
      dot = true;
      dotLabel = `有 ${readyDispatches} 支海灵巡游已完成待领取`;
    } else if (totalClaimable > 0) {
      badge = `可领 ${totalClaimable}`;
      dot = true;
      dotLabel = `有 ${totalClaimable} 项生态奖励或里程碑可领取`;
    } else if (harvestMature) {
      badge = `+${fmtNum(pendingPearl)}`;
      dot = true;
      dotLabel = `展缸灵气已蓄积 ≥6 小时，可收获 ${fmtNum(pendingPearl)} 海韵珠华`;
    } else if (ov?.hall?.totalEcologyScore > 0) {
      badge = `Lv.${ov.hallTier?.level ?? 1}`;
    }
    window.__REELAX_SIDEBAR__.update(SIDEBAR_ID, {
      badge,
      dot,
      dotLabel,
    });
  }

  function showPage(params) {
    const tab = params.get('tab');
    const entering = !state.pageOpen;
    state.pageOpen = true;
    state.activeTab = ['hall', 'picker', 'spirits', 'workshop', 'showcase'].includes(tab) ? tab : 'hall';
    const tank = Number(params.get('tank'));
    if (Number.isInteger(tank) && tank >= 1 && tank <= 3) state.selectedTankIndex = tank;
    if (entering) {
      void fetchOverview(true);
      void window.__REELAX_PHANTOM__?.fetchOverview?.(false);
    }
    window.clearTimeout(searchTimer);
    visitRequest++;
    state.selectedFishKey = null;
    if (state.activeTab === 'picker') {
      state.poolFilter.page = 1;
      const slot = Number(params.get('slot'));
      state.targetSlot = params.has('slot') && Number.isInteger(slot) && slot >= 0 && slot < 12 ? slot : null;
      void fetchPool();
    }
    if (state.activeTab === 'spirits' || state.activeTab === 'workshop') {
      void window.__REELAX_PHANTOM__?.fetchOverview?.(false);
    }
    if (state.activeTab === 'showcase') {
      const host = params.get('host');
      if (host) void openVisitHall(host);
      else void fetchShowcase();
    }
    renderPage();
  }

  function hidePage() {
    state.pageOpen = false;
    state.toast = null;
    stopLiveAnimation();
    state.draft = null;
    window.clearTimeout(searchTimer);
  }

  window.__REELAX_OPEN_AQUARIUM__ = opts => pages.open(SIDEBAR_ID, opts?.tab || 'hall');

  // ==========================================================================
  // LIVE 60FPS UNDERWATER ANIMATION ENGINE
  // ==========================================================================
  function stopLiveAnimation() {
    if (anim.rafId) {
      window.cancelAnimationFrame(anim.rafId);
      anim.rafId = 0;
    }
    anim.stageEl = null;
    anim.canvasEl = null;
    anim.ctx = null;
    anim.tankSignature = '';
  }

  function particleConfigForTheme(themeId) {
    switch (themeId) {
      case 'starlight_sanctuary':
        return { count: 34, color: 'rgba(186,230,253,0.75)', dir: -0.35, rayColor: 'rgba(129,140,248,0.12)', twinkle: true };
      case 'glaze_rainforest':
        return { count: 30, color: 'rgba(240,171,252,0.68)', dir: -0.5, rayColor: 'rgba(232,121,249,0.11)', twinkle: true };
      case 'gilded_palace':
        return { count: 30, color: 'rgba(253,230,138,0.7)', dir: -0.3, rayColor: 'rgba(251,191,36,0.14)', twinkle: true };
      case 'ember_abyss':
        return { count: 34, color: 'rgba(251,146,60,0.8)', dir: -0.85, rayColor: 'rgba(244,63,94,0.12)', twinkle: true };
      case 'void_starfield':
        return { count: 38, color: 'rgba(216,180,254,0.8)', dir: -0.25, rayColor: 'rgba(168,85,247,0.13)', twinkle: true };
      default:
        return { count: 28, color: 'rgba(224,242,254,0.58)', dir: -0.75, rayColor: 'rgba(186,230,253,0.14)', twinkle: false };
    }
  }

  function mountLiveStage(tank) {
    const stageEl = document.querySelector('#aq-live-stage');
    const canvasEl = document.querySelector('#aq-live-canvas');
    if (!stageEl || !canvasEl || !tank) {
      stopLiveAnimation();
      return;
    }

    const sig = `${state.activeTab}:${tank.tankIndex}:${tank.themeId}:${tank.guardianSpirit?.id || ''}:${(tank.entries || []).map((e) => e.key).join('|')}`;
    const width = stageEl.clientWidth || 840;
    const height = stageEl.clientHeight || 315;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    canvasEl.width = Math.round(width * dpr);
    canvasEl.height = Math.round(height * dpr);
    const ctx = canvasEl.getContext('2d');
    if (ctx) ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    anim.stageEl = stageEl;
    anim.canvasEl = canvasEl;
    anim.ctx = ctx;

    if (anim.tankSignature !== sig) {
      anim.tankSignature = sig;
      const pCfg = particleConfigForTheme(tank.themeId);
      anim.particles = Array.from({ length: pCfg.count }, () => ({
        x: Math.random() * width,
        y: Math.random() * height,
        r: 1.2 + Math.random() * 2.8,
        vy: pCfg.dir * (10 + Math.random() * 22),
        vx: (Math.random() - 0.5) * 8,
        phase: Math.random() * Math.PI * 2,
      }));
      anim.ripples = [];
      anim.foodPellets = [];

      const entries = tank.entries || [];
      anim.swimmers = entries.map((entry, idx) => {
        const depthLayer = idx % 3; // 0 = back, 1 = mid, 2 = front
        const depthScale = depthLayer === 0 ? 0.84 : depthLayer === 1 ? 0.96 : 1.08;
        const baseW = 74 * (entry.visualScale || 1) * depthScale;
        const dir = idx % 2 === 0 ? 1 : -1;
        return {
          key: entry.key,
          entry,
          x: 70 + ((idx * 137 + 60) % Math.max(120, width - 140)),
          y: 94 + ((idx * 67 + 22) % Math.max(70, height - 145)),
          vx: dir * (22 + (idx % 4) * 9),
          vy: (Math.random() - 0.5) * 10,
          baseSpeed: 24 + (idx % 5) * 7,
          bobPhase: Math.random() * Math.PI * 2,
          bobAmp: 4 + (idx % 3) * 2.5,
          facingRight: dir > 0,
          sizeW: baseW,
          zIndex: depthLayer + 1,
          wanderTimer: 1.5 + Math.random() * 3.5,
        };
      });

      if (tank.guardianSpirit) {
        anim.guardian = {
          x: width * 0.5,
          y: 54,
          phase: 0,
          baseX: width * 0.5,
        };
      } else {
        anim.guardian = null;
      }
    }

    if (!anim.rafId) {
      anim.lastFrameMs = performance.now();
      const tick = (now) => {
        if (!state.pageOpen || !anim.stageEl || !document.body.contains(anim.stageEl)) {
          stopLiveAnimation();
          return;
        }
        const dt = Math.min(0.05, Math.max(0.004, (now - anim.lastFrameMs) / 1000));
        anim.lastFrameMs = now;
        stepLiveStage(dt, now / 1000, tank.themeId);
        anim.rafId = window.requestAnimationFrame(tick);
      };
      anim.rafId = window.requestAnimationFrame(tick);
    }
  }

  function stepLiveStage(dt, tSec, themeId) {
    const stageEl = anim.stageEl;
    const ctx = anim.ctx;
    if (!stageEl) return;
    const w = stageEl.clientWidth || 840;
    const h = stageEl.clientHeight || 315;
    const pCfg = particleConfigForTheme(themeId);

    // 1. Canvas background effects: gentle god-rays, bubbles/motes, food pellets, click ripples
    if (ctx) {
      ctx.clearRect(0, 0, w, h);

      // Animated soft underwater caustic sunbeams
      for (let i = 0; i < 4; i += 1) {
        const beamX = w * (0.14 + i * 0.25) + Math.sin(tSec * 0.45 + i * 1.4) * 26;
        ctx.save();
        ctx.transform(48 + (i % 2) * 22, 0, 40, h * 0.92, beamX, 0);
        const grad = ctx.createRadialGradient(0, 0, 0, 0, 0, 1);
        grad.addColorStop(0, pCfg.rayColor);
        grad.addColorStop(1, 'rgba(255,255,255,0)');
        ctx.fillStyle = grad;
        ctx.fillRect(-1, 0, 2, 1);
        ctx.restore();
      }

      // Ambient particles
      for (const p of anim.particles) {
        p.x += (p.vx + Math.sin(tSec + p.phase) * 4) * dt;
        p.y += p.vy * dt;
        if (p.y < -8) { p.y = h + 6; p.x = Math.random() * w; }
        if (p.y > h + 8) { p.y = -6; p.x = Math.random() * w; }
        if (p.x < -8) p.x = w + 6;
        if (p.x > w + 8) p.x = -6;

        const alpha = pCfg.twinkle ? (0.45 + 0.5 * Math.sin(tSec * 2.2 + p.phase)) : 0.72;
        ctx.save();
        ctx.globalAlpha = Math.max(0.15, alpha);
        if (!pCfg.twinkle) {
          ctx.strokeStyle = pCfg.color;
          ctx.lineWidth = 1.1;
          ctx.beginPath();
          ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
          ctx.stroke();
        } else {
          ctx.fillStyle = pCfg.color;
          ctx.beginPath();
          ctx.arc(p.x, p.y, p.r * 0.85, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.restore();
      }

      // Click water ripples
      for (let i = anim.ripples.length - 1; i >= 0; i -= 1) {
        const rp = anim.ripples[i];
        rp.r += 72 * dt;
        rp.alpha -= 1.15 * dt;
        if (rp.alpha <= 0) {
          anim.ripples.splice(i, 1);
          continue;
        }
        ctx.save();
        ctx.strokeStyle = `rgba(186, 230, 253, ${rp.alpha.toFixed(2)})`;
        ctx.lineWidth = 1.8;
        ctx.beginPath();
        ctx.ellipse(rp.x, rp.y, rp.r, rp.r * 0.48, 0, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }

      // Arcane fish food pellets
      for (let i = anim.foodPellets.length - 1; i >= 0; i -= 1) {
        const fd = anim.foodPellets[i];
        fd.y += fd.vy * dt;
        fd.x += Math.sin(tSec * 3 + fd.phase) * 7 * dt;
        fd.life -= dt;
        if (fd.life <= 0 || fd.y > h - 14) {
          anim.foodPellets.splice(i, 1);
          continue;
        }
        ctx.save();
        ctx.fillStyle = '#fde047';
        ctx.shadowColor = 'rgba(250, 204, 21, 0.9)';
        ctx.shadowBlur = 8;
        ctx.beginPath();
        ctx.arc(fd.x, fd.y, 3.2, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }
    }

    // 2. Swim fish DOM nodes
    const padX = 52;
    const padTop = 92;
    const padBot = 48;
    const nodes = stageEl.querySelectorAll('.aq-swimmer');
    const nodeByKey = new Map();
    nodes.forEach((el) => nodeByKey.set(el.getAttribute('data-aq-swim-key'), el));

    for (const s of anim.swimmers) {
      // Check nearest food pellet
      let targetFood = null;
      let nearestDist = 260;
      for (let i = 0; i < anim.foodPellets.length; i += 1) {
        const fd = anim.foodPellets[i];
        const d = Math.hypot(fd.x - s.x, fd.y - s.y);
        if (d < nearestDist) {
          nearestDist = d;
          targetFood = { fd, index: i };
        }
      }

      if (targetFood) {
        const dx = targetFood.fd.x - s.x;
        const dy = targetFood.fd.y - s.y;
        const dist = Math.max(1, Math.hypot(dx, dy));
        const chaseSpeed = s.baseSpeed * 2.25;
        s.vx += ((dx / dist) * chaseSpeed - s.vx) * Math.min(1, dt * 3.5);
        s.vy += ((dy / dist) * chaseSpeed - s.vy) * Math.min(1, dt * 3.5);
        if (dist < 22) {
          anim.foodPellets.splice(targetFood.index, 1);
          anim.ripples.push({ x: s.x, y: s.y, r: 5, alpha: 0.7 });
        }
      } else {
        s.wanderTimer -= dt;
        if (s.wanderTimer <= 0) {
          s.wanderTimer = 2.2 + Math.random() * 4.2;
          const keepDir = Math.random() < 0.78 ? (s.vx >= 0 ? 1 : -1) : (s.vx >= 0 ? -1 : 1);
          s.vx = keepDir * (s.baseSpeed * (0.75 + Math.random() * 0.55));
          s.vy = (Math.random() - 0.5) * 18;
        }
      }

      s.x += s.vx * dt;
      s.y += s.vy * dt;

      if (s.x < padX) { s.x = padX; s.vx = Math.abs(s.vx) || s.baseSpeed; }
      if (s.x > w - padX) { s.x = w - padX; s.vx = -Math.abs(s.vx) || -s.baseSpeed; }
      if (s.y < padTop) { s.y = padTop; s.vy = Math.abs(s.vy) * 0.6; }
      if (s.y > h - padBot) { s.y = h - padBot; s.vy = -Math.abs(s.vy) * 0.6; }

      if (Math.abs(s.vx) > 2) s.facingRight = s.vx > 0;
      const bobY = Math.sin(tSec * 2.1 + s.bobPhase) * s.bobAmp;
      const tiltDeg = Math.max(-12, Math.min(12, s.vy * 0.32));

      const el = nodeByKey.get(s.key);
      if (el) {
        const flipX = s.facingRight ? -1 : 1; // source fish art faces left
        el.style.zIndex = String(s.zIndex);
        el.style.transform = `translate3d(${(s.x - s.sizeW / 2).toFixed(1)}px, ${(s.y + bobY - s.sizeW * 0.34).toFixed(1)}px, 0)`;
        const imgEl = el.querySelector('img');
        if (imgEl) {
          imgEl.style.transform = `scaleX(${flipX}) rotate(${(tiltDeg * flipX).toFixed(1)}deg)`;
        }
      }
    }

    // 3. Guardian Sea Spirit gentle figure-eight glide
    if (anim.guardian) {
      const gEl = stageEl.querySelector('.aq-guardian-orb');
      if (gEl) {
        const gx = w * 0.5 + Math.sin(tSec * 0.42) * Math.min(180, w * 0.24);
        const gy = 74 + Math.sin(tSec * 0.84) * 9;
        gEl.style.transform = `translate3d(${(gx - 32).toFixed(1)}px, ${(gy - 32).toFixed(1)}px, 0)`;
      }
    }
  }

  function dropFoodAtStage(ev) {
    const stageEl = anim.stageEl;
    if (!stageEl) return;
    const rect = stageEl.getBoundingClientRect();
    const x = ev.clientX - rect.left;
    const y = ev.clientY - rect.top;
    anim.ripples.push({ x, y, r: 6, alpha: 0.92 });
    for (let i = 0; i < 4; i += 1) {
      if (anim.foodPellets.length >= 16) anim.foodPellets.shift();
      anim.foodPellets.push({
        x: x + (Math.random() - 0.5) * 26,
        y: y + (Math.random() - 0.5) * 10,
        vy: 12 + Math.random() * 10,
        phase: Math.random() * Math.PI * 2,
        life: 9 + Math.random() * 4,
      });
    }
  }

  // ==========================================================================
  // RENDERING: FISHING PAGE CARD & FISHPEDIA BANNER
  // ==========================================================================
  function renderCard() {
    const oldCard = document.getElementById(CARD_ID);
    if (oldCard) oldCard.remove();
    syncSidebarItem();
  }

  function renderFishpediaBanner() {
    const oldBanner = document.getElementById(FISHPEDIA_BANNER_ID);
    if (oldBanner) oldBanner.remove();
  }

  // ==========================================================================
  // Aquarium page sections
  // ==========================================================================
  function renderLiveStageHtml(tank, isReadOnly) {
    if (!tank) return '';
    const entries = tank.entries || [];
    const selected = entries.find((e) => e.key === state.selectedFishKey) || null;
    const g = tank.guardianSpirit;

    const swimmersHtml = entries.map((e, idx) => {
      const depthLayer = idx % 3;
      const depthScale = depthLayer === 0 ? 0.84 : depthLayer === 1 ? 0.96 : 1.08;
      const wPx = Math.round(74 * (e.visualScale || 1) * depthScale);
      const isCrown = e.bestTrophyTier === 'trophy' || e.bestTrophyTier === 'legendary_trophy';
      const crownHtml = e.bestTrophyTier === 'legendary_trophy'
        ? `<span class="aq-swimmer-crown aq-swimmer-crown--legendary">🌟传奇</span>`
        : e.bestTrophyTier === 'trophy'
          ? `<span class="aq-swimmer-crown aq-swimmer-crown--trophy">👑巨物</span>`
          : '';
      const haloHtml = e.bestTrophyTier === 'legendary_trophy'
        ? `<span class="aq-swimmer-halo aq-swimmer-halo--legendary"></span>`
        : e.bestTrophyTier === 'trophy'
          ? `<span class="aq-swimmer-halo aq-swimmer-halo--trophy"></span>`
          : '';
      return `
        <div class="aq-swimmer ${state.selectedFishKey === e.key ? 'is-selected' : ''}" data-aq-swim-key="${esc(e.key)}" title="${esc(e.fishName)}">
          <div class="aq-swimmer-inner" style="width:${wPx}px;">
            ${haloHtml}
            ${crownHtml}
            <img src="${esc(e.imagePath)}" alt="${esc(e.fishName)}" class="${fishImgClass(e)}" style="width:${wPx}px;height:auto;" />
          </div>
        </div>
      `;
    }).join('');

    const guardianHtml = g
      ? `<div class="aq-guardian-orb ${g.isShiny ? 'is-shiny' : ''}" title="镇馆海灵 · ${esc(g.name)} Lv.${g.level} (${g.stars}★)">
          <img src="${esc(g.imagePath)}" alt="${esc(g.name)}" />
          <span class="aq-guardian-tag">${g.isShiny ? '✨' : ''}${esc(g.name)} +${fmtNum(g.guardianScore)}</span>
        </div>`
      : '';

    const inspectorHtml = selected
      ? `<div class="aq-inspector">
          <img src="${esc(selected.imagePath)}" alt="${esc(selected.fishName)}" class="${fishImgClass(selected)}" />
          <div class="aq-inspector-info">
            <div class="aq-inspector-name">
              <span style="color:${RARITY_COLORS[selected.rarity] || '#fff'}">${esc(selected.fishName)}</span>
              ${selected.variantName ? `<span class="aq-tag" style="background:rgba(56,189,248,0.28);color:#e0f2fe">${esc(selected.variantName)}</span>` : ''}
              ${selected.isFourHueGrandSlam ? `<span class="aq-tag aq-tag--crown" title="四色大满贯：生态分+25% · 直供属性+15% · 通配全四色羁绊与主题">🌈四色冠</span>` : ''}
              ${selected.bestTrophyTier !== 'normal' ? `<span class="aq-tag aq-tag--crown">${esc(selected.trophyTierLabel)}</span>` : ''}
            </div>
            <div class="aq-inspector-meta">
              ${esc(selected.biomeName)} · ${RARITY_LABELS[selected.rarity] || selected.rarity} · 最佳 <b>${fmtWeight(selected.bestWeightGrams)}</b>${selected.weightMultiplier ? ` (重倍 ×${selected.weightMultiplier})` : ''}${selected.isFourHueGrandSlam ? ' · 大满贯+25%分/+15%属性/四色通配' : ''}${selected.themeMatch ? ' · 景契+10%' : ''}
            </div>
            ${selected.bonuses ? `<div class="aq-inspector-meta" style="color:#fde68a;font-weight:700;">
              直供：经验 ${fmtPct(selected.bonuses.xpPct, 2)} · 金币 ${fmtPct(selected.bonuses.goldPct, 2)}${selected.bonuses.treasurePct > 0 ? ` · 寻宝 ${fmtPct(selected.bonuses.treasurePct, 2)}` : ''}${selected.bonuses.highRarityPct > 0 ? ` · 高阶 ${fmtPct(selected.bonuses.highRarityPct, 2)}` : ''} · 巨物 ${fmtPct(selected.bonuses.trophyRatePct, 2)}
            </div>` : ''}
          </div>
          ${!isReadOnly ? `<button type="button" class="aq-btn aq-btn--sm aq-btn--danger" data-aq-remove-slot="${selected.slot}">撤下</button>` : ''}
          <button type="button" class="aq-btn aq-btn--sm" data-aq-clear-inspect="1">✕</button>
        </div>`
      : '';

    return `
      <div class="aq-stage-wrap">
        <div id="aq-live-stage" class="aq-stage aq-theme--${esc(tank.themeId)} ${state.zenMode ? 'is-zen' : ''}">
          <div class="aq-stage-surface"></div>
          <canvas id="aq-live-canvas" class="aq-stage-canvas"></canvas>
          <div class="aq-stage-floor"></div>
          <div class="aq-stage-hud-top">
            <div class="aq-hud-group">
              <span class="aq-hud-chip">${esc(tank.name)} · ${esc(tank.themeName)}</span>
              <span class="aq-hud-chip aq-hud-chip--score">✦ ${fmtNum(tank.finalScore)} 分${tank.totalSynergyBonusPct > 0 ? ` (+${tank.totalSynergyBonusPct}% 共鸣)` : ''}</span>
              <span class="aq-hud-chip">${entries.length}/${tank.capacity}</span>
            </div>
            <div class="aq-hud-group">
              <button type="button" class="aq-hud-btn" data-aq-toggle-zen="1">${state.zenMode ? '退出大屏观鱼' : '🔭 大屏观鱼'}</button>
            </div>
          </div>
          <div class="aq-fish-layer">
            ${guardianHtml}
            ${swimmersHtml}
          </div>
          ${entries.length === 0 && !g ? `
            <div class="aq-stage-empty">
              <img width="48" height="48" src="/illustrations/explore/pearl.webp" alt="" />
              <p>${isReadOnly ? '馆主尚未在这座展缸放入观赏鱼。' : '放入异色鱼、巨物或虚空异兽，提升展缸生态分。'}</p>
              ${!isReadOnly ? `<div style="display:flex;gap:8px;flex-wrap:wrap;justify-content:center;">
                <button type="button" class="aq-btn aq-btn--primary" data-aq-auto-arrange="1" title="优先凑齐可激活的生态共鸣羁绊，再最大化生态分与属性加成" ${state.busy ? 'disabled' : ''}>智能一键布缸</button>
                <button type="button" class="aq-btn" data-aq-open-picker="1">手动挑选入缸</button>
              </div>` : ''}
            </div>
          ` : ''}
          ${inspectorHtml}
          <div class="aq-stage-hint">💡 点击水面撒食引鱼 · 点击鱼身查看档案</div>
        </div>
      </div>
    `;
  }

  function renderHallTab(ov) {
    const hall = { ...ov.hall, ...state.draft };
    const harvest = ov.harvest;
    const tanks = ov.tanks || [];
    const activeTank = tanks.find((t) => t.tankIndex === state.selectedTankIndex) || tanks[0];
    if (!activeTank) return '';

    const tankPillsHtml = tanks.map((t) => `
      <button type="button" class="aq-tank-pill ${t.tankIndex === activeTank.tankIndex ? 'is-active' : ''}" data-aq-select-tank="${t.tankIndex}">
        ${t.tankIndex}号 · ${esc(t.name)} (${t.entries.length}/${t.capacity})
      </button>
    `).join('');

    const unlockTankBtn = hall.nextTankUnlock
      ? `<button type="button" class="aq-btn aq-btn--sm ${hall.nextTankUnlock.canUnlock ? 'aq-btn--gold' : ''}" data-aq-unlock-tank="1" ${hall.nextTankUnlock.canUnlock && !state.busy ? '' : 'disabled'} title="需生态分 ${fmtNum(hall.nextTankUnlock.requiredScore)} 且消耗 ${fmtNum(hall.nextTankUnlock.pearlCost)} 海韵珠华">
          ＋ 解锁 ${hall.nextTankUnlock.tankIndex} 号缸 (${fmtNum(hall.nextTankUnlock.pearlCost)} 珠华 / 需 ${fmtNum(hall.nextTankUnlock.requiredScore)} 分)
        </button>`
      : '';

    const activeSynergiesCount = (activeTank.synergies || []).filter((s) => s.active).length;

    const slotsHtml = Array.from({ length: activeTank.capacity }, (_, slotIdx) => {
      const entry = (activeTank.entries || []).find((e) => e.slot === slotIdx);
      if (!entry) {
        return `
          <button type="button" class="aq-slot-card aq-slot-card--empty" data-aq-pick-slot="${slotIdx}">
            <div style="font-size:20px;margin-bottom:4px;">＋</div>
            <div>空展位 #${slotIdx + 1}</div>
            <div style="font-size:11px;opacity:0.75;">点击选鱼入驻</div>
          </button>
        `;
      }
      return `
        <div class="aq-slot-card">
          <div class="aq-slot-thumb">
            <img src="${esc(entry.imagePath)}" alt="${esc(entry.fishName)}" class="${fishImgClass(entry)}" />
          </div>
          <div class="aq-slot-name" style="color:${RARITY_COLORS[entry.rarity] || 'inherit'}" title="${esc(entry.fishName)}">${esc(entry.fishName)}</div>
          <div class="aq-slot-tags">
            <span class="aq-tag">${RARITY_LABELS[entry.rarity] || entry.rarity}</span>
            <span class="aq-tag">${fmtWeight(entry.bestWeightGrams)}</span>
            ${entry.variantName ? `<span class="aq-tag" style="color:${entry.variantAccentColor || '#38bdf8'}">${esc(entry.variantName)}</span>` : ''}
            ${entry.isFourHueGrandSlam ? `<span class="aq-tag aq-tag--crown" title="四色大满贯：生态分+25% · 属性+15% · 通配全四色羁绊">🌈四色冠</span>` : ''}
            ${entry.bestTrophyTier !== 'normal' ? `<span class="aq-tag aq-tag--crown">${entry.bestTrophyTier === 'legendary_trophy' ? '🌟传奇' : entry.bestTrophyTier === 'trophy' ? '👑巨物' : '肥硕'}</span>` : ''}
            ${entry.themeMatch ? `<span class="aq-tag aq-tag--match">景契</span>` : ''}
          </div>
          ${entry.bonuses ? `<div class="aq-slot-bonuses">${renderFishBonusInline(entry.bonuses)}</div>` : ''}
          <div class="aq-slot-foot">
            <span style="font-size:11px;opacity:0.78;">+${fmtNum(entry.itemScore)} 生态分</span>
            <div style="display:flex;gap:4px;">
              <button type="button" class="aq-btn aq-btn--sm" data-aq-pick-slot="${slotIdx}">换</button>
              <button type="button" class="aq-btn aq-btn--sm aq-btn--danger" data-aq-remove-slot="${slotIdx}">撤</button>
            </div>
          </div>
        </div>
      `;
    }).join('');

    const ownedSpirits = ov.ownedSpirits || [];
    const guardianStripHtml = ownedSpirits.length > 0
      ? `
        <div class="aq-guardian-row">
          <button type="button" class="aq-spirit-chip ${!activeTank.guardianSpirit ? 'is-active' : ''}" data-aq-set-guardian="" ${state.busy ? 'disabled' : ''}>
            <span style="font-size:18px;">🚫</span>
            <div>
              <div style="font-weight:700;font-size:12px;">暂不驻守</div>
              <div style="font-size:11px;opacity:0.75;">清空镇馆海灵</div>
            </div>
          </button>
          ${ownedSpirits.map((sp) => {
            const isCur = activeTank.guardianSpirit?.id === sp.id;
            const otherTank = sp.assignedTankIndex && sp.assignedTankIndex !== activeTank.tankIndex;
            return `
              <button type="button" class="aq-spirit-chip ${isCur ? 'is-active' : ''}" data-aq-set-guardian="${esc(sp.id)}" ${state.busy ? 'disabled' : ''}>
                <img src="${esc(sp.imagePath)}" alt="${esc(sp.name)}" />
                <div style="text-align:left;">
                  <div style="font-weight:700;font-size:12px;">${sp.isShiny ? '✨' : ''}${esc(sp.name)} · Lv.${sp.level}</div>
                  <div style="font-size:11px;opacity:0.78;">${esc(sp.affinityLabel)}同源 · +${fmtNum(sp.guardianScore)}分${otherTank ? ` (现驻${sp.assignedTankIndex}号缸)` : ''}</div>
                </div>
              </button>
            `;
          }).join('')}
        </div>
      `
      : `<div style="font-size:12px;opacity:0.78;">尚未拥有海灵。前往「幻潮 · 海灵殿」孵化潮汐灵蛋后即可任命镇馆海灵（不占用随行或巡游状态）。</div>`;

    const unlockedThemes = (ov.themes || []).filter((t) => t.unlocked);

    return `
      <div class="aq-tank-bar">
        <div class="aq-tank-pills">
          ${tankPillsHtml}
          ${unlockTankBtn}
        </div>
        <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap;">
          <select class="aq-input" data-aq-quick-theme="1" title="切换当前展缸水景主题">
            ${unlockedThemes.map((t) => `<option value="${esc(t.id)}" ${t.id === activeTank.themeId ? 'selected' : ''}>水景：${esc(t.name)}</option>`).join('')}
          </select>
          ${activeTank.nextCapacityUpgrade ? `
            <button type="button" class="aq-btn aq-btn--sm" data-aq-expand-tank="1" ${hall.pearlEssence >= activeTank.nextCapacityUpgrade.pearlCost && !state.busy ? '' : 'disabled'}>
              ⬆️ 扩至 ${activeTank.nextCapacityUpgrade.nextCapacity} 席 (${fmtNum(activeTank.nextCapacityUpgrade.pearlCost)} 珠华)
            </button>
          ` : `<span class="aq-stat-pill">满容量 12 席</span>`}
        </div>
      </div>

      ${renderLiveStageHtml(activeTank, false)}

      ${renderActiveBonusesBarHtml(ov.activeBonuses)}

      <div class="aq-action-bar">
        <div class="aq-action-group">
          <button type="button" class="aq-btn aq-btn--primary" data-aq-auto-arrange="1" title="优先凑齐可激活的生态共鸣羁绊，再最大化生态分与属性加成" ${state.busy ? 'disabled' : ''}>智能一键布缸</button>
          <button type="button" class="aq-btn" data-aq-open-picker="1">选鱼入缸</button>
          <button type="button" class="aq-btn" data-aq-tab="workshop">水景与海韵商店</button>
        </div>
        <div class="aq-harvest-box">
          <div class="aq-harvest-meta">
            <div>
              灵气蓄积 <b>${Math.floor(harvest.elapsedMinutes / 60)}h ${harvest.elapsedMinutes % 60}m</b> / ${harvest.maxHours}h
              · 珠华 <b>+${fmtNum(harvest.pendingPearl)}</b> · 微光 <b>+${fmtNum(harvest.pendingGleam)}</b>${harvest.pendingDew > 0 ? ` · 海灵露 <b>+${fmtNum(harvest.pendingDew)}</b>` : ''}
            </div>
            <div class="aq-harvest-bar"><div class="aq-harvest-fill" style="width:${harvest.progressPct}%"></div></div>
          </div>
          <button type="button" class="aq-btn ${harvest.canHarvest ? 'aq-btn--gold' : ''}" data-aq-harvest="1" ${harvest.canHarvest && !state.busy ? '' : 'disabled'}>
            💧 收取灵气
          </button>
        </div>
      </div>

      <div class="aq-section-title">
        <span>本缸生态景致共鸣（已激活 ${activeSynergiesCount}/7 · 总加成 +${activeTank.totalSynergyBonusPct}%）</span>
        <span class="aq-section-sub">基础分 ${fmtNum(activeTank.baseScore)} → 共鸣后 ${fmtNum(activeTank.finalScore)}</span>
      </div>
      <div class="aq-synergy-grid">
        ${(activeTank.synergies || []).map((s) => `
          <div class="aq-synergy-chip ${s.active ? (s.upgraded ? 'is-upgraded' : 'is-active') : ''}">
            <div class="aq-synergy-head">
              <span>${s.active ? (s.upgraded ? '👑 ' : '✦ ') : '○ '}${esc(s.name)}</span>
              <span class="aq-synergy-bonus">+${s.bonusPct}%</span>
            </div>
            <div class="aq-synergy-desc">${esc(s.description)}（${esc(s.progressText)}）</div>
          </div>
        `).join('')}
      </div>

      <div class="aq-section-title">
        <span>🐚 镇馆海灵投影（纯神魂展示，放大本缸鱼群加成 +5%~+15%，不占用随行或巡游）</span>
      </div>
      ${guardianStripHtml}

      <div class="aq-section-title">
        <span>当前展缸席位（${activeTank.entries.length}/${activeTank.capacity}）</span>
        <span class="aq-section-sub">零消耗展示 · 自动继承该鱼历史最佳巨物体型</span>
      </div>
      <div class="aq-slots-grid">
        ${slotsHtml}
      </div>

      <div class="aq-section-title">
        <span>海馆铭牌与公开设置</span>
      </div>
      <div class="aq-settings-row">
        <input id="aq-hall-name-input" class="aq-input" type="text" maxlength="28" value="${esc(hall.hallName)}" placeholder="输入你的海馆名称" style="width:170px" />
        <input id="aq-hall-motto-input" class="aq-input" type="text" maxlength="72" value="${esc(hall.hallMotto)}" placeholder="馆主寄语（展示于全服名馆榜）" style="flex:1;min-width:180px" />
        <label style="display:inline-flex;align-items:center;gap:5px;font-size:12.5px;cursor:pointer;">
          <input id="aq-hall-public-input" type="checkbox" ${hall.isPublic ? 'checked' : ''} /> 允许全服串门参观
        </label>
        <button type="button" class="aq-btn aq-btn--primary" data-aq-save-settings="1" ${state.busy ? 'disabled' : ''}>保存设置</button>
      </div>
    `;
  }

  function renderPickerTab(ov) {
    const tanks = ov.tanks || [];
    const activeTank = tanks.find((t) => t.tankIndex === state.selectedTankIndex) || tanks[0];
    const f = state.poolFilter;
    const pool = state.pool;
    const slotFilled = activeTank?.entries.some(entry => entry.slot === state.targetSlot);
    const slotNote = state.targetSlot !== null ? `${slotFilled ? '替换' : '放入'} #${state.targetSlot + 1} 号展位` : '放入首个空展位';

    return `
      <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap;margin-bottom:10px;">
        <div>
          <span style="font-weight:800;font-size:14px;">为「${esc(activeTank?.name || '展缸')}」选鱼入馆</span>
          <span class="aq-stat-pill aq-stat-pill--glow" style="margin-left:6px;">${slotNote}</span>
        </div>
        <button type="button" class="aq-btn aq-btn--sm" data-aq-tab="hall">← 返回展缸观鱼</button>
      </div>

      <div class="aq-filter-bar">
        <select class="aq-input" data-aq-pool-filter="source">
          <option value="all" ${f.source === 'all' ? 'selected' : ''}>全部来源</option>
          <option value="variant" ${f.source === 'variant' ? 'selected' : ''}>生态异色标本 (1.8×)</option>
          <option value="rift" ${f.source === 'rift' ? 'selected' : ''}>🌀 虚空裂隙异兽 (2.1×)</option>
          <option value="normal" ${f.source === 'normal' ? 'selected' : ''}>常规图鉴鱼 (1.0×)</option>
        </select>
        <select class="aq-input" data-aq-pool-filter="rarity">
          <option value="all" ${f.rarity === 'all' ? 'selected' : ''}>全部稀有度</option>
          ${['arcane', 'exotic', 'mythic', 'legendary', 'epic', 'rare', 'fine', 'uncommon', 'common'].map((r) => `
            <option value="${r}" ${f.rarity === r ? 'selected' : ''}>${RARITY_LABELS[r]}</option>
          `).join('')}
        </select>
        <input class="aq-input" type="search" placeholder="搜索鱼名/海域…" value="${esc(f.search)}" data-aq-pool-search="1" style="width:165px" />
        <label style="display:inline-flex;align-items:center;gap:4px;font-size:12px;cursor:pointer;">
          <input type="checkbox" data-aq-pool-check="onlyTrophy" ${f.onlyTrophy ? 'checked' : ''} /> 只看巨物皇冠
        </label>
        <label style="display:inline-flex;align-items:center;gap:4px;font-size:12px;cursor:pointer;">
          <input type="checkbox" data-aq-pool-check="onlyUnplaced" ${f.onlyUnplaced ? 'checked' : ''} /> 隐藏已入馆
        </label>
      </div>

      ${state.poolLoading ? `<div style="padding:36px;text-align:center;opacity:0.75;">正在检索你的图鉴、异色标本与巨物档案…</div>` : ''}
      ${!state.poolLoading && pool && pool.items.length === 0 ? `<div style="padding:36px;text-align:center;opacity:0.75;">当前筛选条件下暂无可展示鱼类。</div>` : ''}
      ${!state.poolLoading && pool && pool.items.length > 0 ? `
        <div class="aq-picker-grid">
          ${pool.items.map((item) => `
            <div class="aq-slot-card">
              <div class="aq-slot-thumb">
                <img src="${esc(item.imagePath)}" alt="${esc(item.fishName)}" class="${fishImgClass(item)}" />
              </div>
              <div class="aq-slot-name" style="color:${RARITY_COLORS[item.rarity] || 'inherit'}" title="${esc(item.fishName)}">${esc(item.fishName)}</div>
              <div style="font-size:11px;opacity:0.75;">${esc(item.biomeName)} · ${fmtWeight(item.bestWeightGrams)}</div>
              <div class="aq-slot-tags">
                <span class="aq-tag">${RARITY_LABELS[item.rarity] || item.rarity}</span>
                ${item.variantName ? `<span class="aq-tag" style="color:${item.variantAccentColor || '#38bdf8'}">${esc(item.variantName)}</span>` : ''}
                ${item.isFourHueGrandSlam ? `<span class="aq-tag aq-tag--crown" title="四色大满贯：生态分+25% · 属性+15% · 通配全四色羁绊">🌈四色冠</span>` : ''}
                ${item.bestTrophyTier !== 'normal' ? `<span class="aq-tag aq-tag--crown">${esc(item.trophyTierLabel)}</span>` : ''}
                ${item.themeMatch ? `<span class="aq-tag aq-tag--match">景契</span>` : ''}
              </div>
              ${item.estimatedBonuses ? `<div class="aq-slot-bonuses">${renderFishBonusInline(item.estimatedBonuses)}</div>` : ''}
              <div class="aq-slot-foot">
                <span style="font-size:11px;opacity:0.78;">重倍 ×${item.weightMultiplier || 1} · +${fmtNum(item.estimatedScore)}分</span>
                ${item.placedTankIndex
                  ? `<span class="aq-stat-pill">已在${item.placedTankIndex}号缸</span>`
                  : `<button type="button" class="aq-btn aq-btn--sm aq-btn--primary" data-aq-place-fish="${esc(item.source)}|${esc(item.fishId)}|${esc(item.variantType || '')}" ${state.busy ? 'disabled' : ''}>放入</button>`
                }
              </div>
            </div>
          `).join('')}
        </div>
        <div style="display:flex;align-items:center;justify-content:center;gap:10px;margin-top:14px;">
          <button type="button" class="aq-btn aq-btn--sm" data-aq-pool-page="${pool.page - 1}" ${pool.page <= 1 ? 'disabled' : ''}>上一页</button>
          <span style="font-size:12px;">第 ${pool.page} / ${pool.totalPages} 页（共 ${fmtNum(pool.total)} 项）</span>
          <button type="button" class="aq-btn aq-btn--sm" data-aq-pool-page="${pool.page + 1}" ${pool.page >= pool.totalPages ? 'disabled' : ''}>下一页</button>
        </div>
      ` : ''}
      <details class="explore-guide aq-feed-drawer" data-aq-feed-drawer="1" ${state.showcaseFeedOpen ? 'open' : ''}>
        <summary>✨ 全服高阶异色速报（传说及以上）</summary>
        <div style="margin-top:10px;">
          ${state.showcaseFeedOpen ? (window.__REELAX_PHANTOM__?.renderFeedHtml?.() || '加载中…') : ''}
        </div>
      </details>
    `;
  }

  function renderWorkshopTab(ov) {
    const hall = ov.hall;
    const tier = ov.hallTier;
    const activeTank = (ov.tanks || []).find((t) => t.tankIndex === state.selectedTankIndex) || (ov.tanks || [])[0];
    const ptWorkshopHtml = window.__REELAX_PHANTOM__?.renderWorkshopHtml?.() || '';

    return `
      ${renderActiveBonusesBarHtml(ov.activeBonuses, '每条鱼的品质 × 重量（kg）× 巨物/异色形态 × 本缸共鸣与海灵增幅 = 独立乘区实时生效（不与商店等其他加成稀释）')}

      <div class="aq-section-title" style="margin-top:0;">
        <span>海馆荣誉阶位（生态分决定离线海灵露产出与扩缸资格 · 当前 Lv.${tier.level} ${esc(tier.name)}）</span>
        <span class="aq-section-sub">总生态分 ${fmtNum(hall.totalEcologyScore)}${tier.nextLevelRequiredScore ? ` / 下一阶 ${fmtNum(tier.nextLevelRequiredScore)}` : ' (已满阶)'}</span>
      </div>
      <div class="aq-tier-strip">
        ${(tier.tiers || []).map((t) => `
          <div class="aq-tier-card ${t.unlocked ? 'is-unlocked' : ''}">
            <div style="font-weight:800;margin-bottom:3px;">${t.unlocked ? '✦ ' : ''}Lv.${t.level} ${esc(t.name)}</div>
            <div style="opacity:0.75;margin-bottom:4px;">需 ${fmtNum(t.requiredScore)} 生态分</div>
            <div style="opacity:0.9;">${esc(t.offlineNote || '')}</div>
          </div>
        `).join('')}
      </div>

      <div class="aq-section-title">
        <span>馆藏生态里程碑（0 消耗领取专属称号与琉璃海镜头像框）</span>
      </div>
      <div class="aq-grid-3">
        ${(ov.milestones || []).map((m) => `
          <div class="aq-card">
            <div style="font-weight:800;font-size:13px;">${esc(m.label)}</div>
            <div style="font-size:12px;opacity:0.84;">${esc(m.summary)}</div>
            <div style="margin-top:auto;padding-top:6px;">
              ${m.claimed
                ? `<span class="aq-stat-pill">✓ 已领取</span>`
                : `<button type="button" class="aq-btn aq-btn--sm ${m.claimable ? 'aq-btn--gold' : ''}" data-aq-claim-milestone="${esc(m.id)}" ${m.claimable && !state.busy ? '' : 'disabled'}>${m.claimable ? '领取奖励' : `差 ${fmtNum(Math.max(0, m.requiredScore - hall.totalEcologyScore))} 分`}</button>`
              }
            </div>
          </div>
        `).join('')}
      </div>

      <div class="aq-section-title">
        <span>6 套沉浸式生态水景主题（永久解锁，可应用于任意展缸）</span>
      </div>
      <div class="aq-grid-3">
        ${(ov.themes || []).map((th) => {
          const isApplied = activeTank?.themeId === th.id;
          return `
            <div class="aq-card">
              <div class="aq-theme-swatch aq-theme--${esc(th.id)}">${esc(th.name)}</div>
              <div style="font-size:11.5px;opacity:0.84;">${esc(th.tagline)}</div>
              <div style="font-size:11px;color:#0284c7;font-weight:600;">✦ ${esc(th.matchHint)}</div>
              <div style="margin-top:auto;padding-top:6px;display:flex;justify-content:space-between;align-items:center;">
                ${th.unlocked
                  ? (isApplied
                      ? `<span class="aq-stat-pill aq-stat-pill--glow">当前展缸使用中</span>`
                      : `<button type="button" class="aq-btn aq-btn--sm aq-btn--primary" data-aq-apply-theme="${esc(th.id)}" ${state.busy ? 'disabled' : ''}>应用到 ${activeTank?.tankIndex || 1} 号缸</button>`)
                  : `<button type="button" class="aq-btn aq-btn--sm aq-btn--gold" data-aq-unlock-theme="${esc(th.id)}" ${hall.pearlEssence >= th.pearlCost && !state.busy ? '' : 'disabled'}>解锁 (${fmtNum(th.pearlCost)} 珠华)</button>`
                }
              </div>
            </div>
          `;
        }).join('')}
      </div>

      <div class="aq-section-title">
        <span>海韵珠华补给商店（每周一北京时间 00:00 刷新限购）</span>
      </div>
      <div class="aq-grid-3">
        ${(ov.shop || []).map((item) => `
          <div class="aq-card">
            <div style="display:flex;justify-content:space-between;align-items:center;gap:6px;">
              <span style="font-weight:800;font-size:13px;">${esc(item.name)}</span>
              <span class="aq-stat-pill">本周剩 ${item.remainingThisWeek}/${item.weeklyLimit}</span>
            </div>
            <div style="font-size:11.5px;opacity:0.82;">${esc(item.description)}</div>
            <div style="margin-top:auto;padding-top:6px;">
              <button type="button" class="aq-btn aq-btn--sm aq-btn--primary" data-aq-buy-shop="${esc(item.id)}" ${item.remainingThisWeek > 0 && hall.pearlEssence >= item.pearlCost && !state.busy ? '' : 'disabled'}>
                兑换 (${fmtNum(item.pearlCost)} 珠华)
              </button>
            </div>
          </div>
        `).join('')}
      </div>

      ${ptWorkshopHtml ? `
        <div class="aq-section-title">
          <span>幻潮微光工坊（幻潮诱发露 · 星渊圣蛋兑换）</span>
        </div>
        ${ptWorkshopHtml}
      ` : ''}
    `;
  }

  function renderShowcaseTab(ov) {
    const hall = ov.hall;
    const sc = state.showcase;
    const remLikes = Math.max(0, (hall.dailyVisitLikesLimit || 5) - (hall.dailyVisitLikesUsed || 0));

    return `
      <div style="display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap;margin-bottom:12px;">
        <div style="display:flex;gap:6px;">
          <button type="button" class="aq-btn aq-btn--sm ${state.showcaseSort === 'score' ? 'aq-btn--primary' : ''}" data-aq-showcase-sort="score">🏆 生态灵韵榜</button>
          <button type="button" class="aq-btn aq-btn--sm ${state.showcaseSort === 'likes' ? 'aq-btn--primary' : ''}" data-aq-showcase-sort="likes">💖 人气赞赏榜</button>
        </div>
        <div class="aq-stat-pill aq-stat-pill--glow aq-stat-pill--wrap">
          今日串门赞赏剩余 <b>${remLikes}/${hall.dailyVisitLikesLimit || 5}</b> 次（每次双方均得海韵珠华，访客额外获幻潮微光）
        </div>
      </div>

      ${state.showcaseLoading ? `<div style="padding:36px;text-align:center;opacity:0.75;">正在加载全服公开奥术水族馆…</div>` : ''}
      ${!state.showcaseLoading && sc && sc.items.length === 0 ? `<div style="padding:36px;text-align:center;opacity:0.75;">暂时还没有上榜的公开水族馆，快布置你的展缸成为第一位馆主吧！</div>` : ''}
      ${!state.showcaseLoading && sc && sc.items.length > 0 ? `
        <div class="aq-showcase-list">
          ${sc.items.map((item) => `
            <div class="aq-showcase-card">
              <div class="aq-showcase-head">
                <span class="aq-rank-badge ${item.rank <= 3 ? `aq-rank-badge--${item.rank}` : ''}">${item.rank}</span>
                <img class="aq-avatar" src="${esc(item.avatarUrl)}" alt="${esc(item.nickname)}" ${item.avatarFrame ? `data-avatar-frame="${esc(item.avatarFrame)}"` : ''} />
                <div style="min-width:0;flex:1;">
                  <div style="font-weight:800;font-size:13.5px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${esc(item.hallName)}</div>
                  <div style="font-size:11.5px;opacity:0.8;">${esc(item.nickname)} · Lv.${item.level}${item.reincarnationRound > 0 ? ` · ${item.reincarnationRound}转` : ''} · ${esc(item.hallTierName)}</div>
                </div>
              </div>
              ${item.hallMotto ? `<div style="font-size:11.5px;opacity:0.76;font-style:italic;">“${esc(item.hallMotto)}”</div>` : ''}
              <div class="aq-preview-strip">
                ${(item.previews || []).length > 0
                  ? item.previews.map((p) => `<img src="${esc(p.imagePath)}" alt="${esc(p.name)}" class="${fishImgClass(p)}" title="${esc(p.name)}" />`).join('')
                  : `<span style="font-size:11px;color:#bae6fd;opacity:0.75;">展鱼预览加载中</span>`
                }
              </div>
              <div style="display:flex;align-items:center;justify-content:space-between;gap:6px;">
                <div style="font-size:12px;">
                  <b>✦ ${fmtNum(item.totalEcologyScore)}</b> 分 · 💖 ${fmtNum(item.totalLikes)} 赞 · 🐟 ${item.fishCount} 尾
                </div>
                <button type="button" class="aq-btn aq-btn--sm aq-btn--primary" data-aq-visit-host="${esc(item.playerId)}">
                  ${item.isSelf ? '查看我馆' : (item.likedToday ? '进馆参观 (已赞)' : '进馆参观')}
                </button>
              </div>
            </div>
          `).join('')}
        </div>
      ` : ''}
      <details class="explore-guide aq-feed-drawer" data-aq-feed-drawer="1" ${state.showcaseFeedOpen ? 'open' : ''}>
        <summary>✨ 全服高阶异色速报（传说及以上）</summary>
        <div style="margin-top:10px;">
          ${state.showcaseFeedOpen ? (window.__REELAX_PHANTOM__?.renderFeedHtml?.() || '加载中…') : ''}
        </div>
      </details>
    `;
  }

  function renderVisitTab() {
    if (state.visitLoading || !state.visitData) {
      return `<div style="padding:48px;text-align:center;opacity:0.75;">正在推开海底琉璃大门…</div>`;
    }
    const vd = state.visitData;
    const host = vd.host;
    const tanks = vd.tanks || [];
    const activeTank = tanks.find((t) => t.tankIndex === state.visitTankIndex) || tanks[0];

    return `
      <div class="aq-visit-banner">
        <div style="display:flex;align-items:center;gap:10px;">
          <img class="aq-avatar" src="${esc(host.avatarUrl)}" alt="${esc(host.nickname)}" ${host.avatarFrame ? `data-avatar-frame="${esc(host.avatarFrame)}"` : ''} />
          <div>
            <div style="font-weight:800;font-size:15px;">${esc(host.hallName)} <span class="aq-card-tier" style="margin-left:4px;">Lv.${host.hallTier.level} ${esc(host.hallTier.name)}</span></div>
            <div style="font-size:12px;opacity:0.84;">馆主：${esc(host.nickname)} · 生态灵韵 <b>${fmtNum(host.totalEcologyScore)}</b> 分 · 获赞 💖 ${fmtNum(host.totalLikes)}${host.hallMotto ? ` · “${esc(host.hallMotto)}”` : ''}</div>
          </div>
        </div>
        <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">
          ${!vd.isSelf ? `
            <button type="button" class="aq-btn ${!vd.likedToday && vd.visitorLikesRemaining > 0 ? 'aq-btn--gold' : ''}" data-aq-like-host="${esc(host.playerId)}" ${!vd.likedToday && vd.visitorLikesRemaining > 0 && !state.busy ? '' : 'disabled'}>
              ${vd.likedToday ? '✓ 今日已赞赏投喂' : `💖 赞赏投喂 (+25珠华 +15微光 · 剩${vd.visitorLikesRemaining})`}
            </button>
          ` : ''}
          <button type="button" class="aq-btn" data-aq-tab="showcase">← 返回名馆榜</button>
        </div>
      </div>

      <div class="aq-tank-bar">
        <div class="aq-tank-pills">
          ${tanks.map((t) => `
            <button type="button" class="aq-tank-pill ${t.tankIndex === activeTank?.tankIndex ? 'is-active' : ''}" data-aq-visit-tank="${t.tankIndex}">
              ${t.tankIndex}号 · ${esc(t.name)} (${t.entries.length}/${t.capacity})
            </button>
          `).join('')}
        </div>
      </div>

      ${renderLiveStageHtml(activeTank, true)}

      ${host.activeBonuses ? renderActiveBonusesBarHtml(host.activeBonuses, `馆主当前全馆 ${host.activeBonuses.displayedFishCount || 0} 尾鱼 · 总重 ${fmtWeight(host.activeBonuses.totalWeightGrams)} 提供的实时加成`) : ''}

      <div class="aq-section-title">
        <span>展缸已激活共鸣（+${activeTank?.totalSynergyBonusPct || 0}%）</span>
      </div>
      <div class="aq-synergy-grid">
        ${(activeTank?.synergies || []).filter((s) => s.active).map((s) => `
          <div class="aq-synergy-chip ${s.upgraded ? 'is-upgraded' : 'is-active'}">
            <div class="aq-synergy-head">
              <span>${s.upgraded ? '👑 ' : '✦ '}${esc(s.name)}</span>
              <span class="aq-synergy-bonus">+${s.bonusPct}%</span>
            </div>
            <div class="aq-synergy-desc">${esc(s.description)}</div>
          </div>
        `).join('') || `<div style="font-size:12px;opacity:0.75;">该展缸暂未激活生态共鸣。</div>`}
      </div>
    `;
  }

  function renderPage() {
    if (!state.pageOpen) return;
    const ov = state.overview;
    const hall = ov?.hall;
    const tier = ov?.hallTier;
    const pt = window.__REELAX_PHANTOM__?.getPendingSummary?.() || {};
    const claimableMilestones = (ov?.milestones || []).filter((m) => m.claimable).length;
    const spiritsPending = Number(pt.readyDispatches || 0) + (pt.canClaimStarterEgg ? 1 : 0);

    let bodyHtml = '';
    if (state.activeTab === 'spirits') {
      bodyHtml = window.__REELAX_PHANTOM__?.renderSpiritsAndDispatchesHtml?.() || '<div style="padding:48px;text-align:center;opacity:0.75;">正在加载海灵与巡游…</div>';
    } else if (!ov) {
      bodyHtml = `<div style="padding:48px;text-align:center;opacity:0.75;">正在开启生态海馆…</div>`;
    } else if (state.activeTab === 'hall') {
      bodyHtml = renderHallTab(ov);
    } else if (state.activeTab === 'picker') {
      bodyHtml = renderPickerTab(ov);
    } else if (state.activeTab === 'workshop') {
      bodyHtml = renderWorkshopTab(ov);
    } else if (state.activeTab === 'showcase') {
      bodyHtml = renderShowcaseTab(ov);
    } else if (state.activeTab === 'visit') {
      bodyHtml = renderVisitTab();
    }

    pages.render(SIDEBAR_ID, {
      subtitle: hall
        ? `${esc(hall.hallName)} · Lv.${fmtNum(tier?.level || 1)} ${esc(tier?.name)} · 生态分 ${fmtNum(hall.totalEcologyScore)} · 获赞 ${fmtNum(hall.totalLikes)}`
        : '布置展缸、收取珠华、海灵巡游与好友串门',
      meta: hall ? `海韵珠华 ${fmtNum(hall.pearlEssence)}` : '',
      active: state.activeTab === 'visit' ? 'showcase' : state.activeTab,
      tabs: [
        ['hall', '我的海馆'],
        ['spirits', '海灵与巡游', spiritsPending],
        ['picker', '选鱼图库'],
        ['workshop', '水景商店', claimableMilestones],
        ['showcase', '名馆巡礼'],
      ],
      body: bodyHtml, error: state.loadError, retry: () => fetchOverview(true), state,
    });

    // Kick off or sync the live animated aquarium stage if visible
    if (state.activeTab === 'hall' && ov) {
      const tank = (ov.tanks || []).find((t) => t.tankIndex === state.selectedTankIndex) || (ov.tanks || [])[0];
      mountLiveStage(tank);
    } else if (state.activeTab === 'visit' && state.visitData) {
      const tank = (state.visitData.tanks || []).find((t) => t.tankIndex === state.visitTankIndex) || (state.visitData.tanks || [])[0];
      mountLiveStage(tank);
    } else {
      stopLiveAnimation();
    }
  }

  // ==========================================================================
  // GLOBAL EVENT DELEGATION
  // ==========================================================================
  document.addEventListener('click', (ev) => {
    const t = ev.target instanceof Element ? ev.target : null;
    if (!t) return;

    if (t.closest('[data-aq-quick-harvest]')) {
      ev.stopPropagation();
      void runAction(
        () => apiJson('/api/aquarium/harvest', { method: 'POST', body: '{}' }),
        (res) => `收取成功！珠华 +${fmtNum(res.harvested.pearlEssence)} · 微光 +${fmtNum(res.harvested.phantomGleam)}${res.harvested.spiritDew ? ` · 海灵露 +${res.harvested.spiritDew}` : ''}`,
      );
      return;
    }

    if (!state.pageOpen) return;

    const tabBtn = t.closest('[data-aq-tab]');
    if (tabBtn) {
      pages.open(SIDEBAR_ID, tabBtn.dataset.aqTab);
      return;
    }

    const shopSecBtn = t.closest('[data-aq-shop-sec]');
    if (shopSecBtn) {
      const sec = shopSecBtn.getAttribute('data-aq-shop-sec');
      if (sec === 'aquarium' || sec === 'phantom' || sec === 'milestones') {
        state.workshopSection = sec;
        if (sec === 'phantom') void window.__REELAX_PHANTOM__?.fetchOverview?.(false);
        renderPage();
      }
      return;
    }

    const gotoFp = t.closest('[data-aq-goto-fishpedia]');
    if (gotoFp) {
      const view = gotoFp.getAttribute('data-aq-goto-fishpedia') || 'bonds';
      pages.go(`/fishpedia?view=${encodeURIComponent(view)}`);
      return;
    }

    if (t.closest('[data-aq-claim-all-eco]')) {
      void runAction(
        async () => {
          const summaryParts = [];
          const ov = state.overview;
          if (ov?.harvest?.canHarvest && Number(ov.harvest.pendingPearl || 0) > 0) {
            const hRes = await apiJson('/api/aquarium/harvest', { method: 'POST', body: '{}' });
            const h = hRes.harvested || {};
            const hParts = [];
            if (h.pearlEssence) hParts.push(`珠华 +${fmtNum(h.pearlEssence)}`);
            if (h.phantomGleam) hParts.push(`微光 +${fmtNum(h.phantomGleam)}`);
            if (h.spiritDew) hParts.push(`海灵露 +${fmtNum(h.spiritDew)}`);
            if (hParts.length) summaryParts.push(hParts.join(' / '));
          }
          const aqMiles = (ov?.milestones || []).filter((m) => m.claimable && !m.claimed);
          if (aqMiles.length > 0) {
            let claimedCount = 0;
            for (const m of aqMiles) {
              try {
                await apiJson('/api/aquarium/milestones/claim', {
                  method: 'POST',
                  body: JSON.stringify({ milestoneId: m.id }),
                });
                claimedCount += 1;
              } catch {}
            }
            if (claimedCount > 0) summaryParts.push(`馆藏里程碑 ×${claimedCount}`);
          }
          if (window.__REELAX_PHANTOM__?.claimAllReady) {
            const ptRes = await window.__REELAX_PHANTOM__.claimAllReady();
            if (ptRes?.parts?.length) summaryParts.push(...ptRes.parts);
          }
          const latestOv = await apiJson('/api/aquarium/overview', { method: 'GET' });
          return { overview: latestOv, summaryParts };
        },
        (res) => res?.summaryParts?.length
          ? `✨ 一键收取完成：${res.summaryParts.join(' · ')}！`
          : '当前暂无可收取的生态产出。',
      );
      return;
    }

    const feedDrawer = t.closest('[data-aq-feed-drawer] summary');
    if (feedDrawer) {
      ev.preventDefault();
      state.showcaseFeedOpen = !state.showcaseFeedOpen;
      if (state.showcaseFeedOpen) void window.__REELAX_PHANTOM__?.fetchFeed?.();
      renderPage();
      return;
    }

    const selectTankBtn = t.closest('[data-aq-select-tank]');
    if (selectTankBtn) {
      pages.open(SIDEBAR_ID, 'hall', { tank: selectTankBtn.dataset.aqSelectTank }, true);
      return;
    }

    const visitTankBtn = t.closest('[data-aq-visit-tank]');
    if (visitTankBtn) {
      state.visitTankIndex = Number(visitTankBtn.getAttribute('data-aq-visit-tank') || 1);
      state.selectedFishKey = null;
      renderPage();
      return;
    }

    if (t.closest('[data-aq-toggle-zen]')) {
      state.zenMode = !state.zenMode;
      renderPage();
      return;
    }

    if (t.closest('[data-aq-clear-inspect]')) {
      state.selectedFishKey = null;
      renderPage();
      return;
    }

    const swimmerEl = t.closest('[data-aq-swim-key]');
    if (swimmerEl) {
      ev.stopPropagation();
      const key = swimmerEl.getAttribute('data-aq-swim-key');
      state.selectedFishKey = state.selectedFishKey === key ? null : key;
      renderPage();
      return;
    }

    // Click inside open water of live tank -> drop arcane fish food!
    const stageEl = t.closest('#aq-live-stage');
    if (stageEl && !t.closest('.aq-hud-btn') && !t.closest('.aq-inspector') && !t.closest('.aq-stage-empty') && !t.closest('.aq-guardian-orb')) {
      dropFoodAtStage(ev);
      return;
    }

    if (t.closest('[data-aq-auto-arrange]')) {
      const targetTankIdx = state.selectedTankIndex;
      void runAction(
        () => apiJson('/api/aquarium/tank/auto-arrange', {
          method: 'POST',
          body: JSON.stringify({ tankIndex: targetTankIdx }),
        }),
        (res) => {
          const tank = (res?.tanks || []).find((x) => x.tankIndex === targetTankIdx);
          if (!tank) return '✨ 已优先凑齐羁绊共鸣并完成智能布缸！';
          const activeSynergies = (tank.synergies || []).filter((s) => s.active).length;
          const totalSynergies = (tank.synergies || []).length || 7;
          return activeSynergies > 0
            ? `✨ 已优先凑齐 ${activeSynergies}/${totalSynergies} 项羁绊共鸣（+${tank.totalSynergyBonusPct}% · 生态分 ${fmtNum(tank.finalScore)}）！`
            : `✨ 已完成智能布缸（生态分 ${fmtNum(tank.finalScore)}）！`;
        },
      );
      return;
    }

    const pick = t.closest('[data-aq-open-picker], [data-aq-pick-slot]');
    if (pick) {
      const slot = pick.dataset.aqPickSlot;
      pages.open(SIDEBAR_ID, 'picker', slot == null ? {} : { slot });
      return;
    }

    const placeBtn = t.closest('[data-aq-place-fish]');
    if (placeBtn) {
      const [source, fishId, variantType] = (placeBtn.getAttribute('data-aq-place-fish') || '').split('|');
      const payload = {
        tankIndex: state.selectedTankIndex,
        source,
        fishId,
        variantType: variantType || null,
        ...(state.targetSlot !== null ? { slot: state.targetSlot } : {}),
      };
      void runAction(
        () => apiJson('/api/aquarium/tank/place', { method: 'POST', body: JSON.stringify(payload) }),
        '🐟 已放入展缸！',
        () => {
          state.targetSlot = null;
          if (state.pageOpen && state.activeTab === 'picker') pages.open(SIDEBAR_ID, 'hall', {}, true);
        },
      );
      return;
    }

    const removeBtn = t.closest('[data-aq-remove-slot]');
    if (removeBtn) {
      const slot = Number(removeBtn.getAttribute('data-aq-remove-slot'));
      void runAction(
        () => apiJson('/api/aquarium/tank/remove', {
          method: 'POST',
          body: JSON.stringify({ tankIndex: state.selectedTankIndex, slot }),
        }),
        '已从展缸撤下（标本仍完整保留于你的图鉴与标本库）。',
        () => { state.selectedFishKey = null; },
      );
      return;
    }

    const guardianBtn = t.closest('[data-aq-set-guardian]');
    if (guardianBtn) {
      const spId = guardianBtn.getAttribute('data-aq-set-guardian') || '';
      void runAction(
        () => apiJson('/api/aquarium/tank/guardian', {
          method: 'POST',
          body: JSON.stringify({ tankIndex: state.selectedTankIndex, spiritId: spId || null }),
        }),
        spId ? '🐚 已任命镇馆海灵！' : '已取消当前展缸镇馆海灵。',
      );
      return;
    }

    if (t.closest('[data-aq-unlock-tank]')) {
      void runAction(
        () => apiJson('/api/aquarium/tank/unlock', { method: 'POST', body: '{}' }),
        '🎉 成功扩建新展缸！',
        (res) => { if (res?.hall?.unlockedTanks) state.selectedTankIndex = res.hall.unlockedTanks; },
      );
      return;
    }

    if (t.closest('[data-aq-expand-tank]')) {
      void runAction(
        () => apiJson('/api/aquarium/tank/expand', {
          method: 'POST',
          body: JSON.stringify({ tankIndex: state.selectedTankIndex }),
        }),
        '⬆️ 展缸容量扩充成功！',
      );
      return;
    }

    if (t.closest('[data-aq-harvest]')) {
      void runAction(
        () => apiJson('/api/aquarium/harvest', { method: 'POST', body: '{}' }),
        (res) => `💧 灵气收取成功！海韵珠华 +${fmtNum(res.harvested.pearlEssence)} · 幻潮微光 +${fmtNum(res.harvested.phantomGleam)}${res.harvested.spiritDew ? ` · 海灵露 +${res.harvested.spiritDew}` : ''}`,
      );
      return;
    }

    if (t.closest('[data-aq-save-settings]')) {
      const nameInput = document.getElementById('aq-hall-name-input');
      const mottoInput = document.getElementById('aq-hall-motto-input');
      const pubInput = document.getElementById('aq-hall-public-input');
      void runAction(
        () => apiJson('/api/aquarium/settings', {
          method: 'POST',
          body: JSON.stringify({
            hallName: nameInput ? nameInput.value : undefined,
            hallMotto: mottoInput ? mottoInput.value : undefined,
            isPublic: pubInput ? Boolean(pubInput.checked) : undefined,
          }),
        }),
        '海馆铭牌与公开设置已保存。',
        () => { state.draft = null; },
      );
      return;
    }

    const unlockThemeBtn = t.closest('[data-aq-unlock-theme]');
    if (unlockThemeBtn) {
      const themeId = unlockThemeBtn.getAttribute('data-aq-unlock-theme');
      void runAction(
        () => apiJson('/api/aquarium/themes/unlock', { method: 'POST', body: JSON.stringify({ themeId }) }),
        '🎨 水景生态主题解锁成功！',
      );
      return;
    }

    const applyThemeBtn = t.closest('[data-aq-apply-theme]');
    if (applyThemeBtn) {
      const themeId = applyThemeBtn.getAttribute('data-aq-apply-theme');
      void runAction(
        () => apiJson('/api/aquarium/settings', {
          method: 'POST',
          body: JSON.stringify({ tankIndex: state.selectedTankIndex, themeId }),
        }),
        '🌊 已为当前展缸更换生态水景！',
        () => { if (state.pageOpen && state.activeTab === 'workshop') pages.open(SIDEBAR_ID, 'hall', {}, true); },
      );
      return;
    }

    const buyShopBtn = t.closest('[data-aq-buy-shop]');
    if (buyShopBtn) {
      const itemId = buyShopBtn.getAttribute('data-aq-buy-shop');
      void runAction(
        () => apiJson('/api/aquarium/shop/buy', { method: 'POST', body: JSON.stringify({ itemId }) }),
        (res) => `🛍️ 成功兑换「${res.purchased?.name || '补给'}」！`,
      );
      return;
    }

    const claimMsBtn = t.closest('[data-aq-claim-milestone]');
    if (claimMsBtn) {
      const milestoneId = claimMsBtn.getAttribute('data-aq-claim-milestone');
      void runAction(
        () => apiJson('/api/aquarium/milestones/claim', { method: 'POST', body: JSON.stringify({ milestoneId }) }),
        (res) => `🎁 里程碑「${res.claimed?.label || ''}」奖励已发放！`,
      );
      return;
    }

    const pageBtn = t.closest('[data-aq-pool-page]');
    if (pageBtn) {
      const p = Number(pageBtn.getAttribute('data-aq-pool-page') || 1);
      if (p >= 1) {
        state.poolFilter.page = p;
        document.querySelector('.aq-filter-bar')?.scrollIntoView({ block: 'start' });
        void fetchPool();
      }
      return;
    }

    const sortBtn = t.closest('[data-aq-showcase-sort]');
    if (sortBtn) {
      state.showcaseSort = sortBtn.getAttribute('data-aq-showcase-sort') === 'likes' ? 'likes' : 'score';
      void fetchShowcase();
      return;
    }

    const visitHostBtn = t.closest('[data-aq-visit-host]');
    if (visitHostBtn) {
      const hostId = visitHostBtn.getAttribute('data-aq-visit-host');
      if (hostId) pages.open(SIDEBAR_ID, 'showcase', { host: hostId });
      return;
    }

    const likeHostBtn = t.closest('[data-aq-like-host]');
    if (likeHostBtn) {
      const hostId = likeHostBtn.getAttribute('data-aq-like-host');
      if (hostId) {
        void runAction(
          () => apiJson(`/api/aquarium/visit/${encodeURIComponent(hostId)}/like`, { method: 'POST', body: '{}' }),
          (res) => `💖 赞赏投喂成功！你获得海韵珠华 +${res.reward.pearlEssence}、幻潮微光 +${res.reward.phantomGleam}！`,
          (res) => {
            if (res?.visit) state.visitData = res.visit;
            void fetchOverview(true);
          },
        );
      }
      return;
    }
  });

  document.addEventListener('change', (ev) => {
    const t = ev.target instanceof Element ? ev.target : null;
    if (!t || !state.pageOpen) return;

    if (t.matches('[data-aq-quick-theme]')) {
      const themeId = t.value;
      void runAction(
        () => apiJson('/api/aquarium/settings', {
          method: 'POST',
          body: JSON.stringify({ tankIndex: state.selectedTankIndex, themeId }),
        }),
        '🌊 展缸水景主题已切换！',
      );
      return;
    }

    if (t.matches('[data-aq-pool-filter]')) {
      const key = t.getAttribute('data-aq-pool-filter');
      if (key) {
        state.poolFilter[key] = t.value;
        state.poolFilter.page = 1;
        void fetchPool();
      }
      return;
    }

    if (t.matches('[data-aq-pool-check]')) {
      const key = t.getAttribute('data-aq-pool-check');
      if (key) {
        state.poolFilter[key] = Boolean(t.checked);
        state.poolFilter.page = 1;
        void fetchPool();
      }
    }
  });

  let searchTimer = 0;
  document.addEventListener('input', (ev) => {
    const t = ev.target instanceof Element ? ev.target : null;
    if (!t || !state.pageOpen) return;
    if (t.matches('.aq-settings-row input')) {
      state.draft = {
        hallName: document.getElementById('aq-hall-name-input').value,
        hallMotto: document.getElementById('aq-hall-motto-input').value,
        isPublic: document.getElementById('aq-hall-public-input').checked,
      };
    }
    if (t.matches('[data-aq-pool-search]')) {
      state.poolFilter.search = t.value || '';
      state.poolFilter.page = 1;
      window.clearTimeout(searchTimer);
      searchTimer = window.setTimeout(() => { void fetchPool(); }, 260);
    }
  });

  // ---- Register Sidebar Entry (moved from Fishing & Fishpedia pages) ----
  function initSidebarEntry() {
    const oldCard = document.getElementById(CARD_ID);
    if (oldCard) oldCard.remove();
    const oldBanner = document.getElementById(FISHPEDIA_BANNER_ID);
    if (oldBanner) oldBanner.remove();

    if (window.__REELAX_SIDEBAR__) {
      window.__REELAX_SIDEBAR__.register({
        id: SIDEBAR_ID,
        group: 'explore',
        order: 10,
        label: '生态海馆',
        title: '生态海馆（动态展缸、海灵巡游、海馆商店与名馆串门）',
        iconSvg: SIDEBAR_ICON_SVG,
        onSidebarReady: () => {
          if (!state.overview) void fetchOverview(false);
          void window.__REELAX_PHANTOM__?.fetchOverview?.(false);
          void window.__REELAX_ECOLOGY__?.fetchOverview?.(false);
        },
        startSearch: () => {
          const pt = window.__REELAX_PHANTOM__?.getPendingSummary?.();
          return pt?.readyDispatches > 0 ? '?tab=spirits' : '';
        },
        context: () => ({ tank: state.selectedTankIndex }),
        onShow: showPage,
        onHide: hidePage,
      });
      if (window.__REELAX_PHANTOM__?.subscribe) {
        window.__REELAX_PHANTOM__.subscribe(() => {
          syncSidebarItem();
          if (state.pageOpen && ['hall', 'spirits', 'workshop', 'showcase'].includes(state.activeTab)) {
            renderPage();
          }
        });
      }
      if (window.__REELAX_ECOLOGY__?.subscribe) {
        window.__REELAX_ECOLOGY__.subscribe(() => {
          if (state.pageOpen && ['hall', 'spirits', 'workshop'].includes(state.activeTab)) {
            renderPage();
          }
        });
      }
      syncSidebarItem();
    }
  }

  if (document.body) {
    initSidebarEntry();
  } else {
    document.addEventListener('DOMContentLoaded', initSidebarEntry);
  }
})();
