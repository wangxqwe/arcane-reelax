(function () {
  if (window.__REELAX_ARCANE_AQUARIUM_LOADED__) return;
  window.__REELAX_ARCANE_AQUARIUM_LOADED__ = true;

  const CARD_ID = 'aq-fishing-card';
  const FISHPEDIA_BANNER_ID = 'aq-fishpedia-banner';
  const MODAL_ID = 'aq-modal-backdrop';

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
    modalOpen: false,
    activeTab: 'hall', // 'hall' | 'picker' | 'workshop' | 'showcase' | 'visit'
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
      xpBonusPct: 35,
      goldBonusPct: 35,
      treasureBonusPct: 25,
      highRarityBonusPct: 15,
      weightBonusPct: 20,
      trophyRateBonusPct: 35,
      variantRateBonusPct: 35,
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
          <span>📈 缸内鱼群实时加成（品质 × 重量直接决定）</span>
          <span class="aq-section-sub">${esc(subtitle || `已入馆 ${ab.displayedFishCount || 0} 尾 · 总重 ${fmtWeight(ab.totalWeightGrams)} · 钓获更重鱼王自动实时提升`)}</span>
        </div>
        <div class="aq-bonuses-grid">
          ${cells.map((c) => `
            <div class="aq-bonus-cell ${c.hot ? 'is-hot' : ''}" title="全馆上限 +${c.cap}%">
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
    renderModal();
    if (msg) {
      window.setTimeout(() => {
        if (state.toast === msg) {
          state.toast = null;
          renderModal();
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
    if (typeof window.__REELAX_REFRESH_FISHING_STATE__ === 'function') {
      try { window.__REELAX_REFRESH_FISHING_STATE__(); } catch {}
    }
  }

  async function fetchOverview(force) {
    if (state.overviewLoading) return;
    if (!force && state.overview && Date.now() - state.overviewFetchedAt < 30_000) return;
    state.overviewLoading = true;
    try {
      const data = await apiJson('/api/aquarium/overview', { method: 'GET' });
      state.overview = data;
      state.overviewFetchedAt = Date.now();
      if (state.selectedTankIndex > (data.hall?.unlockedTanks || 1)) {
        state.selectedTankIndex = 1;
      }
    } catch {
      // unauthenticated or transient
    } finally {
      state.overviewLoading = false;
      renderCard();
      renderFishpediaBanner();
      if (state.modalOpen) renderModal();
    }
  }

  async function fetchPool() {
    if (state.poolLoading) return;
    state.poolLoading = true;
    if (state.modalOpen) renderModal();
    try {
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
      state.pool = await apiJson(`/api/aquarium/pool?${qs.toString()}`, { method: 'GET' });
    } catch (err) {
      setToast('error', err.message || '加载收藏图库失败');
    } finally {
      state.poolLoading = false;
      if (state.modalOpen) renderModal();
    }
  }

  async function fetchShowcase() {
    if (state.showcaseLoading) return;
    state.showcaseLoading = true;
    if (state.modalOpen) renderModal();
    try {
      state.showcase = await apiJson(`/api/aquarium/showcase?sortBy=${encodeURIComponent(state.showcaseSort)}&limit=30`, { method: 'GET' });
    } catch (err) {
      setToast('error', err.message || '加载全服名馆榜失败');
    } finally {
      state.showcaseLoading = false;
      if (state.modalOpen) renderModal();
    }
  }

  async function openVisitHall(hostPlayerId) {
    state.visitLoading = true;
    state.activeTab = 'visit';
    state.visitTankIndex = 1;
    state.selectedFishKey = null;
    renderModal();
    try {
      state.visitData = await apiJson(`/api/aquarium/visit/${encodeURIComponent(hostPlayerId)}`, { method: 'GET' });
    } catch (err) {
      setToast('error', err.message || '无法进入该海馆参观');
      state.activeTab = 'showcase';
    } finally {
      state.visitLoading = false;
      renderModal();
    }
  }

  async function runAction(fn, successMsg, afterFn) {
    if (state.busy) return;
    state.busy = true;
    renderModal();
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
      renderModal();
    }
  }

  function openModal(opts) {
    state.modalOpen = true;
    if (opts?.tab) state.activeTab = opts.tab;
    state.selectedFishKey = null;
    renderModal();
    void fetchOverview(true);
    if (state.activeTab === 'picker') void fetchPool();
    if (state.activeTab === 'showcase') void fetchShowcase();
  }

  function closeModal() {
    state.modalOpen = false;
    stopLiveAnimation();
    const el = document.getElementById(MODAL_ID);
    if (el) el.remove();
  }

  window.__REELAX_OPEN_AQUARIUM__ = openModal;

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
        if (!state.modalOpen || !anim.stageEl || !document.body.contains(anim.stageEl)) {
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
      ctx.save();
      for (let i = 0; i < 4; i += 1) {
        const beamX = w * (0.14 + i * 0.25) + Math.sin(tSec * 0.45 + i * 1.4) * 26;
        const topW = 36 + (i % 2) * 20;
        const botW = topW * 2.6;
        const grad = ctx.createLinearGradient(beamX, 0, beamX + 40, h * 0.88);
        grad.addColorStop(0, pCfg.rayColor);
        grad.addColorStop(1, 'rgba(255,255,255,0)');
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.moveTo(beamX - topW * 0.5, 0);
        ctx.lineTo(beamX + topW * 0.5, 0);
        ctx.lineTo(beamX + botW * 0.5 + 36, h * 0.92);
        ctx.lineTo(beamX - botW * 0.5 + 36, h * 0.92);
        ctx.closePath();
        ctx.fill();
      }
      ctx.restore();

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
    const card = document.getElementById(CARD_ID);
    if (!card) return;
    const ov = state.overview;
    if (!ov) {
      card.innerHTML = `
        <div class="aq-card-head">
          <div class="aq-card-title">🏛️ 奥术水族馆</div>
          <span class="aq-card-tier">生态展馆</span>
        </div>
        <div class="aq-mini-tank" data-aq-open="hall">
          <div class="aq-mini-empty">点击进入你的动态奥术水族馆 · 放鱼展示、赢取常驻加成</div>
        </div>
        <div class="aq-card-actions">
          <button type="button" class="aq-btn aq-btn--primary" data-aq-open="hall" style="flex:1">进入奥术水族馆</button>
        </div>
      `;
      return;
    }

    const hall = ov.hall;
    const tier = ov.hallTier;
    const ab = ov.activeBonuses || {};
    const harvest = ov.harvest;
    const previewFish = [];
    for (const tk of ov.tanks || []) {
      for (const e of tk.entries || []) {
        if (previewFish.length < 5) previewFish.push(e);
      }
    }

    const miniSwimmersHtml = previewFish.length > 0
      ? previewFish.map((f, i) => {
          const ltr = i % 2 === 0;
          const dur = 11 + i * 3.2;
          const delay = -(i * 2.3);
          const top = 6 + (i % 3) * 11;
          return `<div class="aq-mini-swimmer ${ltr ? 'aq-mini-swimmer--ltr' : 'aq-mini-swimmer--rtl'}" style="top:${top}px;animation-duration:${dur}s;animation-delay:${delay}s;">
            <img src="${esc(f.imagePath)}" alt="${esc(f.fishName)}" class="${fishImgClass(f)}" />
          </div>`;
        }).join('')
      : `<div class="aq-mini-empty">缸内空荡荡 · 点击「进入水族馆」放鱼拿经验/金币加成！</div>`;

    const claimableMilestones = (ov.milestones || []).filter((m) => m.claimable).length;
    card.innerHTML = `
      <div class="aq-card-head">
        <div class="aq-card-title">🏛️ ${esc(hall.hallName)}</div>
        <span class="aq-card-tier">Lv.${tier.level} ${esc(tier.name)}</span>
      </div>
      <div class="aq-mini-tank" data-aq-open="hall" title="点击打开奥术水族馆">
        ${miniSwimmersHtml}
      </div>
      <div class="aq-card-stats">
        ${ab.xpBonusPct > 0 ? `<span class="aq-stat-pill aq-stat-pill--glow">⚡经验 ${fmtPct(ab.xpBonusPct, 1)}</span>` : ''}
        ${ab.goldBonusPct > 0 ? `<span class="aq-stat-pill aq-stat-pill--glow">🪙金币 ${fmtPct(ab.goldBonusPct, 1)}</span>` : ''}
        ${ab.treasureBonusPct > 0 ? `<span class="aq-stat-pill">🎁寻宝 ${fmtPct(ab.treasureBonusPct, 1)}</span>` : ''}
        ${ab.highRarityBonusPct > 0 ? `<span class="aq-stat-pill">✨高阶 ${fmtPct(ab.highRarityBonusPct, 1)}</span>` : ''}
        ${ab.trophyRateBonusPct > 0 ? `<span class="aq-stat-pill">👑巨物 ${fmtPct(ab.trophyRateBonusPct, 1)}</span>` : ''}
        <span class="aq-stat-pill">生态分 ${fmtNum(hall.totalEcologyScore)}</span>
        <span class="aq-stat-pill">珠华 ${fmtNum(hall.pearlEssence)}</span>
        ${claimableMilestones > 0 ? `<span class="aq-stat-pill aq-stat-pill--glow">🎁 ${claimableMilestones} 里程碑可领</span>` : ''}
      </div>
      <div class="aq-card-actions">
        <button type="button" class="aq-btn aq-btn--primary" data-aq-open="hall" style="flex:1">进入水族馆</button>
        <button type="button" class="aq-btn ${harvest.canHarvest ? 'aq-btn--gold' : ''}" data-aq-quick-harvest="1" ${harvest.canHarvest && !state.busy ? '' : 'disabled'}>
          ${harvest.canHarvest ? `💧 收灵气 (+${fmtNum(harvest.pendingPearl)})` : '灵气凝聚中'}
        </button>
      </div>
    `;
  }

  function renderFishpediaBanner() {
    const banner = document.getElementById(FISHPEDIA_BANNER_ID);
    if (!banner) return;
    const ov = state.overview;
    const score = ov?.hall?.totalEcologyScore ?? 0;
    const tierName = ov?.hallTier?.name ?? '初建海馆';
    banner.innerHTML = `
      <div>
        <div style="font-weight:800;font-size:14px;">🏛️ 奥术水族馆 · 让图鉴珍鱼、异色标本与巨物在你的海馆中畅游</div>
        <div style="font-size:12px;opacity:0.84;margin-top:2px;">零消耗展示 · 当前「${esc(tierName)}」生态灵韵 <b>${fmtNum(score)}</b> 分 · 全服串门参观每日赞赏赢海韵珠华与幻潮微光</div>
      </div>
      <button type="button" class="aq-btn aq-btn--primary" data-aq-open="hall">打开奥术水族馆</button>
    `;
  }

  // ==========================================================================
  // RENDERING: MODAL TABS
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
              ${selected.bestTrophyTier !== 'normal' ? `<span class="aq-tag aq-tag--crown">${esc(selected.trophyTierLabel)}</span>` : ''}
            </div>
            <div class="aq-inspector-meta">
              ${esc(selected.biomeName)} · ${RARITY_LABELS[selected.rarity] || selected.rarity} · 最佳 <b>${fmtWeight(selected.bestWeightGrams)}</b>${selected.weightMultiplier ? ` (重倍 ×${selected.weightMultiplier})` : ''}${selected.themeMatch ? ' · 景契+10%' : ''}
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
          <div class="aq-stage-floor">
            <svg viewBox="0 0 1200 80" preserveAspectRatio="none" aria-hidden="true">
              <path d="M0,80 L0,44 Q90,20 180,48 T360,42 T560,52 T760,34 T980,48 T1200,38 L1200,80 Z" fill="#020617"></path>
              <path d="M110,80 Q125,35 140,80 M132,80 Q152,24 166,80 M890,80 Q912,26 926,80 M920,80 Q940,36 955,80" fill="none" stroke="#0f172a" stroke-width="10" stroke-linecap="round"></path>
            </svg>
          </div>
          <div class="aq-stage-hud-top">
            <div class="aq-hud-group">
              <span class="aq-hud-chip">🌊 ${esc(tank.name)} · ${esc(tank.themeName)}</span>
              <span class="aq-hud-chip aq-hud-chip--score">✦ ${fmtNum(tank.finalScore)} 分${tank.totalSynergyBonusPct > 0 ? ` (+${tank.totalSynergyBonusPct}% 共鸣)` : ''}</span>
              <span class="aq-hud-chip">🐟 ${entries.length}/${tank.capacity}</span>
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
              <div style="font-size:28px;">🐠</div>
              <p>${isReadOnly ? '馆主尚未在这座展缸放入观赏鱼。' : '这座展缸正等待第一批珍稀海洋生灵入驻！放入异色标本、巨物与虚空异兽可大幅提升生态灵韵分。'}</p>
              ${!isReadOnly ? `<div style="display:flex;gap:8px;flex-wrap:wrap;justify-content:center;">
                <button type="button" class="aq-btn aq-btn--primary" data-aq-auto-arrange="1" ${state.busy ? 'disabled' : ''}>✨ 智能一键布缸</button>
                <button type="button" class="aq-btn" data-aq-open-picker="1">🐟 手动挑选入缸</button>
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
    const hall = ov.hall;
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
          <div class="aq-slot-card aq-slot-card--empty" data-aq-pick-slot="${slotIdx}">
            <div style="font-size:20px;margin-bottom:4px;">＋</div>
            <div>空展位 #${slotIdx + 1}</div>
            <div style="font-size:11px;opacity:0.75;">点击选鱼入驻</div>
          </div>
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
          <button type="button" class="aq-btn aq-btn--primary" data-aq-auto-arrange="1" ${state.busy ? 'disabled' : ''}>✨ 智能一键布缸</button>
          <button type="button" class="aq-btn" data-aq-open-picker="1">🐟 选鱼入缸</button>
          <button type="button" class="aq-btn" data-aq-tab="workshop">🎨 水景与海韵商店</button>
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
        <span>✨ 本缸生态景致共鸣（已激活 ${activeSynergiesCount}/7 · 总加成 +${activeTank.totalSynergyBonusPct}%）</span>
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
        <span>🐟 当前展缸席位（${activeTank.entries.length}/${activeTank.capacity}）</span>
        <span class="aq-section-sub">零消耗展示 · 自动继承该鱼历史最佳巨物体型</span>
      </div>
      <div class="aq-slots-grid">
        ${slotsHtml}
      </div>

      <div class="aq-section-title">
        <span>⚙️ 海馆铭牌与公开设置</span>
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
    const slotNote = state.targetSlot !== null ? `替换 #${state.targetSlot + 1} 号展位` : '放入首个空展位';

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
          <option value="variant" ${f.source === 'variant' ? 'selected' : ''}>✨ 生态异色标本 (1.8×)</option>
          <option value="rift" ${f.source === 'rift' ? 'selected' : ''}>🌀 虚空裂隙异兽 (2.1×)</option>
          <option value="normal" ${f.source === 'normal' ? 'selected' : ''}>🐟 常规图鉴鱼 (1.0×)</option>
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
    `;
  }

  function renderWorkshopTab(ov) {
    const hall = ov.hall;
    const tier = ov.hallTier;
    const activeTank = (ov.tanks || []).find((t) => t.tankIndex === state.selectedTankIndex) || (ov.tanks || [])[0];

    return `
      ${renderActiveBonusesBarHtml(ov.activeBonuses, '每条鱼的品质 × 重量（kg）× 巨物/异色形态 × 本缸共鸣与海灵增幅 = 实时生效加成')}

      <div class="aq-section-title" style="margin-top:0;">
        <span>🏛️ 海馆荣誉阶位（生态分决定离线海灵露产出与扩缸资格 · 当前 Lv.${tier.level} ${esc(tier.name)}）</span>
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
        <span>🎁 馆藏生态里程碑（0 消耗领取专属称号与琉璃海镜头像框）</span>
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
        <span>🎨 6 套沉浸式生态水景主题（永久解锁，可应用于任意展缸）</span>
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
        <span>🛍️ 海韵珠华补给商店（每周一北京时间 00:00 刷新限购）</span>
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
        <span>✨ 展缸已激活共鸣（+${activeTank?.totalSynergyBonusPct || 0}%）</span>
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

  function renderModal() {
    if (!state.modalOpen) return;
    let backdrop = document.getElementById(MODAL_ID);
    if (!backdrop) {
      backdrop = document.createElement('div');
      backdrop.id = MODAL_ID;
      backdrop.className = 'aq-modal-backdrop';
      document.body.appendChild(backdrop);
    }

    const ov = state.overview;
    const hall = ov?.hall;
    const tier = ov?.hallTier;
    const claimableMilestones = (ov?.milestones || []).filter((m) => m.claimable).length;

    let bodyHtml = '';
    if (!ov) {
      bodyHtml = `<div style="padding:48px;text-align:center;opacity:0.75;">正在开启奥术水族馆…</div>`;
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

    backdrop.innerHTML = `
      <div class="aq-modal" role="dialog" aria-modal="true" aria-label="奥术水族馆">
        <div class="aq-modal-header">
          <div class="aq-header-left">
            <div class="aq-header-title">
              <span>🏛️ 奥术水族馆</span>
              ${tier ? `<span class="aq-card-tier">Lv.${tier.level} ${esc(tier.name)}</span>` : ''}
            </div>
            <div class="aq-header-sub">
              ${hall ? `${esc(hall.hallName)} · 总生态分 ${fmtNum(hall.totalEcologyScore)} · 获赞 💖 ${fmtNum(hall.totalLikes)}` : '零消耗动态水景展馆 · 巨物 / 异色 / 海灵全生态联动'}
            </div>
          </div>
          <div class="aq-header-right">
            ${hall ? `<span class="aq-currency-pill">🫧 海韵珠华 ${fmtNum(hall.pearlEssence)}</span>` : ''}
            <button type="button" class="aq-close-btn" data-aq-close="1" aria-label="关闭">×</button>
          </div>
        </div>
        <div class="aq-tabs">
          <button type="button" class="aq-tab ${state.activeTab === 'hall' ? 'is-active' : ''}" data-aq-tab="hall">🐠 我的海馆</button>
          <button type="button" class="aq-tab ${state.activeTab === 'picker' ? 'is-active' : ''}" data-aq-tab="picker">🐟 选鱼图库</button>
          <button type="button" class="aq-tab ${state.activeTab === 'workshop' ? 'is-active' : ''}" data-aq-tab="workshop">✨ 水景与海韵商店${claimableMilestones > 0 ? '<span class="aq-tab-dot"></span>' : ''}</button>
          <button type="button" class="aq-tab ${state.activeTab === 'showcase' || state.activeTab === 'visit' ? 'is-active' : ''}" data-aq-tab="showcase">🌐 名馆巡礼 · 串门</button>
        </div>
        <div class="aq-modal-body">
          ${state.toast ? `<div class="aq-toast aq-toast--${esc(state.toastKind)}">${esc(state.toast)}</div>` : ''}
          ${bodyHtml}
        </div>
      </div>
    `;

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

    if (t.id === MODAL_ID) {
      closeModal();
      return;
    }

    const openBtn = t.closest('[data-aq-open]');
    if (openBtn) {
      openModal({ tab: openBtn.getAttribute('data-aq-open') || 'hall' });
      return;
    }

    if (t.closest('[data-aq-quick-harvest]')) {
      ev.stopPropagation();
      void runAction(
        () => apiJson('/api/aquarium/harvest', { method: 'POST', body: '{}' }),
        (res) => `收取成功！珠华 +${fmtNum(res.harvested.pearlEssence)} · 微光 +${fmtNum(res.harvested.phantomGleam)}${res.harvested.spiritDew ? ` · 海灵露 +${res.harvested.spiritDew}` : ''}`,
      );
      return;
    }

    if (!state.modalOpen) return;

    if (t.closest('[data-aq-close]')) {
      closeModal();
      return;
    }

    const tabBtn = t.closest('[data-aq-tab]');
    if (tabBtn) {
      const next = tabBtn.getAttribute('data-aq-tab');
      if (next) {
        state.activeTab = next;
        state.selectedFishKey = null;
        if (next === 'picker') {
          state.targetSlot = null;
          void fetchPool();
        } else if (next === 'showcase') {
          void fetchShowcase();
        }
        renderModal();
      }
      return;
    }

    const selectTankBtn = t.closest('[data-aq-select-tank]');
    if (selectTankBtn) {
      state.selectedTankIndex = Number(selectTankBtn.getAttribute('data-aq-select-tank') || 1);
      state.selectedFishKey = null;
      renderModal();
      return;
    }

    const visitTankBtn = t.closest('[data-aq-visit-tank]');
    if (visitTankBtn) {
      state.visitTankIndex = Number(visitTankBtn.getAttribute('data-aq-visit-tank') || 1);
      state.selectedFishKey = null;
      renderModal();
      return;
    }

    if (t.closest('[data-aq-toggle-zen]')) {
      state.zenMode = !state.zenMode;
      renderModal();
      return;
    }

    if (t.closest('[data-aq-clear-inspect]')) {
      state.selectedFishKey = null;
      renderModal();
      return;
    }

    const swimmerEl = t.closest('[data-aq-swim-key]');
    if (swimmerEl) {
      ev.stopPropagation();
      const key = swimmerEl.getAttribute('data-aq-swim-key');
      state.selectedFishKey = state.selectedFishKey === key ? null : key;
      renderModal();
      return;
    }

    // Click inside open water of live tank -> drop arcane fish food!
    const stageEl = t.closest('#aq-live-stage');
    if (stageEl && !t.closest('.aq-hud-btn') && !t.closest('.aq-inspector') && !t.closest('.aq-stage-empty') && !t.closest('.aq-guardian-orb')) {
      dropFoodAtStage(ev);
      return;
    }

    if (t.closest('[data-aq-auto-arrange]')) {
      void runAction(
        () => apiJson('/api/aquarium/tank/auto-arrange', {
          method: 'POST',
          body: JSON.stringify({ tankIndex: state.selectedTankIndex }),
        }),
        '✨ 已为你智能挑选最高生态灵韵与共鸣组合入缸！',
      );
      return;
    }

    if (t.closest('[data-aq-open-picker]')) {
      state.targetSlot = null;
      state.activeTab = 'picker';
      renderModal();
      void fetchPool();
      return;
    }

    const pickSlotBtn = t.closest('[data-aq-pick-slot]');
    if (pickSlotBtn) {
      state.targetSlot = Number(pickSlotBtn.getAttribute('data-aq-pick-slot'));
      state.activeTab = 'picker';
      renderModal();
      void fetchPool();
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
          state.activeTab = 'hall';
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
        () => { state.activeTab = 'hall'; },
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
      if (hostId) void openVisitHall(hostId);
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
    if (!t || !state.modalOpen) return;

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
    if (!t || !state.modalOpen) return;
    if (t.matches('[data-aq-pool-search]')) {
      state.poolFilter.search = t.value || '';
      state.poolFilter.page = 1;
      window.clearTimeout(searchTimer);
      searchTimer = window.setTimeout(() => { void fetchPool(); }, 260);
    }
  });

  document.addEventListener('keydown', (ev) => {
    if (ev.key === 'Escape' && state.modalOpen) closeModal();
  });

  // ---- Mount Observer (Fishing page card & Fishpedia page banner) ----
  let mountScheduled = false;

  function ensureMounted() {
    mountScheduled = false;

    const configBody = document.querySelector('.fishing-page .config-body, .config-body');
    if (configBody && !document.getElementById(CARD_ID)) {
      const card = document.createElement('div');
      card.id = CARD_ID;
      card.className = 'aq-fishing-card';
      const ptCard = document.getElementById('pt-fishing-card');
      const vrCard = document.getElementById('vr-fishing-card');
      const tePanel = document.getElementById('te-fishing-panel');
      if (ptCard && ptCard.parentNode === configBody) {
        ptCard.insertAdjacentElement('afterend', card);
      } else if (vrCard && vrCard.parentNode === configBody) {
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
      banner.className = 'aq-fishpedia-banner';
      const ptBanner = document.getElementById('pt-fishpedia-banner');
      if (ptBanner && ptBanner.parentNode) {
        ptBanner.insertAdjacentElement('afterend', banner);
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
