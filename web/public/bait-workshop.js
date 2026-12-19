(() => {
  const SHOP_TAB_ATTR = 'data-bait-workshop-tab';
  const SHOP_ROOT_ID = 'bw-workshop-root';
  const LOADOUT_TAB_ATTR = 'data-bw-loadout-tab';
  const LOADOUT_ROOT_ID = 'bw-loadout-root';
  const FISHING_WIDGET_ID = 'bw-fishing-widget';
  const DIALOG_ID = 'bw-confirm-dialog';

  const FLASK_SVG = `<svg xmlns="http://www.w3.org/2000/svg" width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M10 2v7.527a2 2 0 0 1-.211.896L4.72 20.55a1 1 0 0 0 .9 1.45h12.76a1 1 0 0 0 .9-1.45l-5.069-10.127A2 2 0 0 1 14 9.527V2"/><path d="M8.5 2h7"/><path d="M7 16h10"/></svg>`;
  const GEM_SVG = `<svg xmlns="http://www.w3.org/2000/svg" width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 3h12l4 6-10 13L2 9Z"/><path d="M11 3 8 9l4 13 4-13-3-6"/><path d="M2 9h20"/></svg>`;
  const SPARK_SVG = `<svg xmlns="http://www.w3.org/2000/svg" width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m12 3-1.912 5.813a2 2 0 0 1-1.275 1.275L3 12l5.813 1.912a2 2 0 0 1 1.275 1.275L12 21l1.912-5.813a2 2 0 0 1 1.275-1.275L21 12l-5.813-1.912a2 2 0 0 1-1.275-1.275L12 3Z"/></svg>`;
  const CLOSE_SVG = `<svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M18 6 6 18"/><path d="m6 6 12 12"/></svg>`;

  const state = {
    data: null,
    loading: false,
    busy: false,
    isShopTabActive: false,
    isLoadoutTabActive: false,
    selectedRarities: new Set(['common', 'uncommon', 'fine', 'rare']),
    craftInputs: {
      giant_bait: '1',
      fortune_bait: '1',
      insight_bait: '1',
      arcane_bait: '1',
    },
    notice: null, // { type: 'success' | 'error', text: string }
    confirm: null, // { kind: 'breakdown', rarities, summaryRows } | { kind: 'craft', bait, batches }
    confirmError: null,
  };

  const fmt = (n) => Number(n || 0).toLocaleString('zh-CN');

  function escapeHtml(str) {
    return String(str ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  async function fetchOverview() {
    if (state.loading) return null;
    state.loading = true;
    try {
      const res = await fetch('/api/shop/bait-workshop', {
        credentials: 'same-origin',
        cache: 'no-store',
        headers: { Accept: 'application/json' },
      });
      if (!res.ok) return null;
      const json = await res.json();
      state.data = json;
      if (state.isShopTabActive) renderShopPanel();
      if (state.isLoadoutTabActive) renderLoadoutPanel();
      renderFishingWidget();
      return json;
    } catch {
      return null;
    } finally {
      state.loading = false;
    }
  }

  // ============ 原生 shop-confirm-dialog 确认弹窗 ============
  function ensureConfirmDialog() {
    let dialog = document.getElementById(DIALOG_ID);
    if (!dialog) {
      dialog = document.createElement('dialog');
      dialog.id = DIALOG_ID;
      dialog.className = 'shop-confirm-dialog';
      dialog.addEventListener('cancel', (e) => {
        if (state.busy) {
          e.preventDefault();
          return;
        }
        state.confirm = null;
        state.confirmError = null;
      });
      dialog.addEventListener('click', (e) => {
        if (e.target === dialog && !state.busy) closeConfirmDialog();
      });
      document.body.appendChild(dialog);
    }
    return dialog;
  }

  function closeConfirmDialog() {
    const dialog = document.getElementById(DIALOG_ID);
    state.confirm = null;
    state.confirmError = null;
    if (dialog && dialog.open) dialog.close();
  }

  function renderConfirmDialogContent(dialog) {
    if (!state.confirm) return;
    let title = '';
    let subtitle = '';
    let confirmLabel = '确认';
    let pendingLabel = '正在处理…';
    let rowsHtml = '';

    if (state.confirm.kind === 'breakdown') {
      const { totalFish, totalEssence, lockedSkipped, labelText } = state.confirm;
      title = '确认分解鱼获提炼精粹';
      subtitle = '自动跳过手动锁定、图鉴保护鱼及神话/奇异/奥秘鱼';
      confirmLabel = '确认分解';
      pendingLabel = '正在分解…';
      rowsHtml = `
        <div><dt>分解范围</dt><dd>${escapeHtml(labelText)}</dd></div>
        <div><dt>分解数量</dt><dd>${fmt(totalFish)} 条</dd></div>
        <div><dt>获得精粹</dt><dd>${fmt(totalEssence)} 鱼肉精粹</dd></div>
        ${lockedSkipped > 0 ? `<div><dt>已自动保护</dt><dd>${fmt(lockedSkipped)} 条</dd></div>` : ''}
      `;
    } else if (state.confirm.kind === 'craft') {
      const { bait, batches } = state.confirm;
      const totalQty = bait.batchQuantity * batches;
      const totalEss = bait.essenceCost * batches;
      const totalGold = bait.goldCost * batches;
      const totalCrys = bait.legendaryCrystalCost * batches;
      title = `确认合成${bait.name}`;
      subtitle = bait.effectText;
      confirmLabel = '确认合成';
      pendingLabel = '正在合成…';
      rowsHtml = `
        <div><dt>获得</dt><dd>${fmt(totalQty)} 份 ${escapeHtml(bait.name)}（${fmt(batches)} 组）</dd></div>
        <div><dt>消耗精粹</dt><dd>${fmt(totalEss)} 鱼肉精粹</dd></div>
        <div><dt>消耗金币</dt><dd>${fmt(totalGold)} 金币</dd></div>
        ${totalCrys > 0 ? `<div><dt>消耗结晶</dt><dd>${fmt(totalCrys)} 传说结晶</dd></div>` : ''}
      `;
    }

    dialog.innerHTML = `
      <header>
        <div>
          ${FLASK_SVG}
          <div>
            <h2>${escapeHtml(title)}</h2>
            <p>${escapeHtml(subtitle)}</p>
          </div>
        </div>
        <button class="icon-button" type="button" aria-label="关闭弹窗" data-bw-dlg-close ${state.busy ? 'disabled' : ''}>
          ${CLOSE_SVG}
        </button>
      </header>
      <div class="shop-confirm-body">
        ${state.confirmError ? `<div class="operation-error" role="alert">${escapeHtml(state.confirmError)}</div>` : ''}
        <dl class="shop-confirm-summary">${rowsHtml}</dl>
      </div>
      <footer>
        <button class="secondary-button" type="button" data-bw-dlg-close ${state.busy ? 'disabled' : ''}>取消</button>
        <button class="primary-button" type="button" data-bw-dlg-confirm ${state.busy ? 'disabled' : ''}>${state.busy ? pendingLabel : confirmLabel}</button>
      </footer>
    `;

    dialog.querySelectorAll('[data-bw-dlg-close]').forEach((btn) => {
      btn.addEventListener('click', () => {
        if (!state.busy) closeConfirmDialog();
      });
    });
    dialog.querySelector('[data-bw-dlg-confirm]')?.addEventListener('click', () => {
      if (state.confirm?.kind === 'breakdown') executeBreakdown();
      else if (state.confirm?.kind === 'craft') executeCraft();
    });
  }

  function openConfirmDialog(payload) {
    state.confirm = payload;
    state.confirmError = null;
    const dialog = ensureConfirmDialog();
    renderConfirmDialogContent(dialog);
    if (!dialog.open) dialog.showModal();
  }

  function promptBreakdown() {
    if (state.busy) return;
    const rarities = [...state.selectedRarities];
    if (!rarities.length) {
      state.notice = { type: 'error', text: '请先勾选至少一个要分解的鱼类稀有度。' };
      renderShopPanel();
      return;
    }
    const buckets = (state.data?.breakdownByRarity || []).filter((b) => state.selectedRarities.has(b.rarity));
    const totalFish = buckets.reduce((s, b) => s + Number(b.eligibleQuantity || 0), 0);
    const totalEssence = buckets.reduce((s, b) => s + Number(b.totalEssence || 0), 0);
    const lockedSkipped = buckets.reduce((s, b) => s + Number(b.lockedSkipped || 0), 0);
    if (totalFish <= 0) {
      state.notice = { type: 'error', text: '所选稀有度暂无可分解的未锁定鱼获。' };
      renderShopPanel();
      return;
    }
    const labelText = buckets.filter((b) => b.eligibleQuantity > 0).map((b) => `${b.label}×${fmt(b.eligibleQuantity)}`).join('、');
    openConfirmDialog({ kind: 'breakdown', rarities, totalFish, totalEssence, lockedSkipped, labelText });
  }

  async function executeBreakdown() {
    if (state.busy || state.confirm?.kind !== 'breakdown') return;
    const { rarities } = state.confirm;
    state.busy = true;
    state.confirmError = null;
    const dialog = ensureConfirmDialog();
    renderConfirmDialogContent(dialog);
    try {
      const res = await fetch('/api/shop/bait-workshop/breakdown', {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({ rarities }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        state.confirmError = json?.message || json?.error || '分解失败，请稍后重试。';
        state.busy = false;
        renderConfirmDialogContent(dialog);
        return;
      }
      if (json.overview) state.data = json.overview;
      state.busy = false;
      state.notice = {
        type: 'success',
        text: `已分解 ${fmt(json.totalFishBroken)} 条鱼获，获得 ${fmt(json.essenceGained)} 鱼肉精粹。`,
      };
      closeConfirmDialog();
      renderShopPanel();
      renderFishingWidget();
    } catch {
      state.confirmError = '网络异常，请稍后重试。';
      state.busy = false;
      renderConfirmDialogContent(dialog);
    }
  }

  function promptCraft(baitId) {
    if (state.busy) return;
    const bait = (state.data?.baits || []).find((b) => b.id === baitId);
    if (!bait) return;
    const raw = String(state.craftInputs[baitId] ?? '').trim();
    const batches = Number(raw);
    if (!Number.isSafeInteger(batches) || batches < 1 || batches > 10_000) {
      state.notice = { type: 'error', text: '请输入 1 至 10,000 之间的整数合成组数。' };
      renderShopPanel();
      return;
    }
    openConfirmDialog({ kind: 'craft', bait, batches });
  }

  async function executeCraft() {
    if (state.busy || state.confirm?.kind !== 'craft') return;
    const { bait, batches } = state.confirm;
    state.busy = true;
    state.confirmError = null;
    const dialog = ensureConfirmDialog();
    renderConfirmDialogContent(dialog);
    try {
      const res = await fetch('/api/shop/bait-workshop/craft', {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({ baitId: bait.id, batches }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        state.confirmError = json?.message || json?.error || '合成失败，请稍后重试。';
        state.busy = false;
        renderConfirmDialogContent(dialog);
        return;
      }
      if (json.overview) state.data = json.overview;
      state.busy = false;
      state.notice = {
        type: 'success',
        text: `已合成 ${fmt(json.craftedQuantity)} 份「${json.baitName}」。`,
      };
      closeConfirmDialog();
      renderShopPanel();
      renderFishingWidget();
    } catch {
      state.confirmError = '网络异常，请稍后重试。';
      state.busy = false;
      renderConfirmDialogContent(dialog);
    }
  }

  async function doEquip(baitId) {
    if (state.busy) return;
    state.busy = true;
    state.notice = null;
    if (state.isShopTabActive) renderShopPanel();
    try {
      const res = await fetch('/api/shop/bait-workshop/equip', {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({ baitId }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        state.notice = { type: 'error', text: json?.message || json?.error || '切换失败，请稍后重试。' };
      } else {
        state.data = json;
        if (typeof window.__REELAX_REFRESH_FISHING_STATE__ === 'function') {
          try { window.__REELAX_REFRESH_FISHING_STATE__(); } catch {}
        }
        state.notice = {
          type: 'success',
          text: baitId ? `已启用「${json.equippedBait?.name || '特制鱼饵'}」，每次抛竿自动消耗 1 份。` : '已停用特制鱼饵。',
        };
      }
    } catch {
      state.notice = { type: 'error', text: '网络异常，请稍后重试。' };
    } finally {
      state.busy = false;
      if (state.isShopTabActive) renderShopPanel();
      if (state.isLoadoutTabActive) renderLoadoutPanel();
      renderFishingWidget();
    }
  }

  function formatBaitCost(b, batches = 1) {
    const parts = [`${fmt(b.essenceCost * batches)} 精粹`, `${fmt(b.goldCost * batches)} 金币`];
    if (b.legendaryCrystalCost > 0) parts.push(`${fmt(b.legendaryCrystalCost * batches)} 传说结晶`);
    return parts.join(' + ');
  }

  function renderShopPanel() {
    const root = document.getElementById(SHOP_ROOT_ID);
    if (!root) return;
    const d = state.data;
    if (!d) {
      root.innerHTML = `<section class="shop-section"><div class="tf-empty">正在读取鱼饵工坊…</div></section>`;
      return;
    }

    const eq = d.equippedBait;
    const buckets = d.breakdownByRarity || [];
    const selFish = buckets.filter((b) => state.selectedRarities.has(b.rarity)).reduce((s, b) => s + Number(b.eligibleQuantity || 0), 0);
    const selEssence = buckets.filter((b) => state.selectedRarities.has(b.rarity)).reduce((s, b) => s + Number(b.totalEssence || 0), 0);

    const noticeHtml = state.notice
      ? `<div class="${state.notice.type === 'success' ? 'operation-success' : 'operation-error'} bw-notice" role="${state.notice.type === 'success' ? 'status' : 'alert'}"><span>${escapeHtml(state.notice.text)}</span><button type="button" id="bw-notice-close">关闭</button></div>`
      : '';

    const breakdownHtml = buckets.map((b) => {
      const checked = state.selectedRarities.has(b.rarity);
      return `
        <label class="bw-rarity-card ${checked ? 'is-checked' : ''}">
          <div class="bw-rarity-head">
            <input type="checkbox" data-bw-rarity="${escapeHtml(b.rarity)}" ${checked ? 'checked' : ''} ${state.busy ? 'disabled' : ''} />
            <span class="rarity-label" data-rarity="${escapeHtml(b.rarity)}">${escapeHtml(b.label)}</span>
            <span class="tf-muted">${fmt(b.essencePerFish)} 精粹/条</span>
          </div>
          <div class="bw-rarity-stats">
            <span>可分解 <strong>${fmt(b.eligibleQuantity)}</strong> 条</span>
            <span>得 <strong>${fmt(b.totalEssence)}</strong> 精粹</span>
          </div>
          ${b.lockedSkipped > 0 ? `<div class="bw-rarity-locked">已保护 ${fmt(b.lockedSkipped)} 条锁定/图鉴鱼</div>` : ''}
        </label>
      `;
    }).join('');

    const baitCardsHtml = (d.baits || []).map((b) => {
      const rawVal = String(state.craftInputs[b.id] ?? '1').trim();
      const batches = Number(rawVal);
      const validBatches = rawVal !== '' && Number.isSafeInteger(batches) && batches >= 1 && batches <= 10_000;
      const effBatches = validBatches ? batches : 1;
      const canAfford = validBatches
        && d.essence >= b.essenceCost * batches
        && d.balances.gold >= b.goldCost * batches
        && d.balances.legendaryCrystal >= b.legendaryCrystalCost * batches;

      let craftBtnText = '查看合成详情';
      if (validBatches && !canAfford) {
        if (d.essence < b.essenceCost * batches) craftBtnText = '鱼肉精粹不足';
        else if (d.balances.gold < b.goldCost * batches) craftBtnText = '金币不足';
        else craftBtnText = '传说结晶不足';
      }

      return `
        <article class="${b.isEquipped ? 'bw-card-equipped' : ''}">
          <header>
            <span>${FLASK_SVG}</span>
            <div>
              <h3>${escapeHtml(b.name)} ${b.isEquipped ? '<em class="bw-equipped-tag">生效中</em>' : ''}</h3>
              <p>${escapeHtml(b.tagline)}</p>
            </div>
          </header>
          <dl>
            <div>
              <dt>单杆效果</dt>
              <dd>${escapeHtml(b.effectText)}</dd>
            </div>
            <div>
              <dt>当前库存</dt>
              <dd><strong>${fmt(b.quantity)} 份</strong></dd>
            </div>
            <div>
              <dt>单组（${fmt(b.batchQuantity)} 份）</dt>
              <dd>${escapeHtml(formatBaitCost(b, 1))}</dd>
            </div>
            <div>
              <dt>本次消耗</dt>
              <dd data-bw-cost="${escapeHtml(b.id)}">${validBatches ? escapeHtml(formatBaitCost(b, effBatches)) : '—'}</dd>
            </div>
          </dl>
          <label>
            <span>合成组数</span>
            <input type="number" min="1" max="10000" step="1" value="${escapeHtml(rawVal)}" data-bw-input="${escapeHtml(b.id)}" ${state.busy ? 'disabled' : ''} />
          </label>
          <div class="bw-card-actions">
            ${b.isEquipped
              ? `<button type="button" class="secondary-button" data-bw-equip="" ${state.busy ? 'disabled' : ''}>停用</button>`
              : `<button type="button" class="secondary-button" data-bw-equip="${escapeHtml(b.id)}" ${state.busy || b.quantity <= 0 ? 'disabled' : ''}>装备使用</button>`}
            <button type="button" class="primary-button" data-bw-craft="${escapeHtml(b.id)}" ${state.busy || !canAfford ? 'disabled' : ''}>${escapeHtml(craftBtnText)}</button>
          </div>
        </article>
      `;
    }).join('');

    root.innerHTML = `
      <div class="bw-shell">
        ${noticeHtml}
        <section class="shop-balance-strip" aria-label="工坊资产">
          <div>
            ${SPARK_SVG}
            <span>鱼肉精粹</span>
            <strong>${fmt(d.essence)}</strong>
          </div>
          <div>
            ${GEM_SVG}
            <span>传说结晶</span>
            <strong>${fmt(d.balances.legendaryCrystal)}</strong>
          </div>
          <div>
            ${FLASK_SVG}
            <span>当前特制饵</span>
            <strong>${eq ? `${escapeHtml(eq.name)} ×${fmt(eq.remaining)}` : '未启用'}</strong>
          </div>
        </section>

        <section class="shop-section">
          <div class="shop-section-heading">
            <div>
              ${FLASK_SVG}
              <span>
                <h2>鱼获加工 · 提炼鱼肉精粹</h2>
                <p>将背包多余鱼获分解为鱼肉精粹；自动跳过手动锁定、图鉴保护鱼及神话/奇异/奥秘鱼。</p>
              </span>
            </div>
          </div>
          <div class="bw-breakdown-body">
            <div class="bw-rarity-grid">${breakdownHtml}</div>
            <div class="bw-breakdown-footer">
              <div class="bw-breakdown-quick">
                <button type="button" class="secondary-button" id="bw-sel-low" ${state.busy ? 'disabled' : ''}>勾选普通~史诗</button>
                <button type="button" class="secondary-button" id="bw-sel-clear" ${state.busy ? 'disabled' : ''}>清空勾选</button>
                <span class="tf-muted">已选 <strong>${fmt(selFish)}</strong> 条，预计提炼 <strong>${fmt(selEssence)}</strong> 鱼肉精粹</span>
              </div>
              <button type="button" class="primary-button" id="bw-do-breakdown" ${state.busy || selFish <= 0 ? 'disabled' : ''}>查看分解详情</button>
            </div>
          </div>
        </section>

        <section class="shop-section">
          <div class="shop-section-heading">
            <div>
              ${FLASK_SVG}
              <span>
                <h2>特制鱼饵合成与装备</h2>
                <p>独立于常规鱼饵叠加生效，每抛 1 杆自动消耗 1 份，耗尽后自动停用且不中断挂机。</p>
              </span>
            </div>
          </div>
          <div class="exchange-grid bw-bait-grid">${baitCardsHtml}</div>
        </section>
      </div>
    `;

    root.querySelector('#bw-notice-close')?.addEventListener('click', () => {
      state.notice = null;
      renderShopPanel();
    });
    root.querySelectorAll('input[data-bw-rarity]').forEach((cb) => {
      cb.addEventListener('change', (e) => {
        const r = e.target.getAttribute('data-bw-rarity');
        if (!r) return;
        if (e.target.checked) state.selectedRarities.add(r);
        else state.selectedRarities.delete(r);
        renderShopPanel();
      });
    });
    root.querySelector('#bw-sel-low')?.addEventListener('click', () => {
      state.selectedRarities = new Set(['common', 'uncommon', 'fine', 'rare', 'epic']);
      renderShopPanel();
    });
    root.querySelector('#bw-sel-clear')?.addEventListener('click', () => {
      state.selectedRarities = new Set();
      renderShopPanel();
    });
    root.querySelector('#bw-do-breakdown')?.addEventListener('click', () => promptBreakdown());

    root.querySelectorAll('input[data-bw-input]').forEach((inp) => {
      inp.addEventListener('input', (e) => {
        const id = e.target.getAttribute('data-bw-input');
        if (!id) return;
        state.craftInputs[id] = e.target.value;
        const b = (state.data?.baits || []).find((item) => item.id === id);
        if (!b) return;
        const raw = String(e.target.value || '').trim();
        const batches = Number(raw);
        const valid = raw !== '' && Number.isSafeInteger(batches) && batches >= 1 && batches <= 10_000;
        const costEl = root.querySelector(`[data-bw-cost="${id}"]`);
        const btnEl = root.querySelector(`button[data-bw-craft="${id}"]`);
        if (costEl) costEl.textContent = valid ? formatBaitCost(b, batches) : '—';
        if (btnEl) {
          const canAfford = valid
            && state.data.essence >= b.essenceCost * batches
            && state.data.balances.gold >= b.goldCost * batches
            && state.data.balances.legendaryCrystal >= b.legendaryCrystalCost * batches;
          let label = '查看合成详情';
          if (valid && !canAfford) {
            if (state.data.essence < b.essenceCost * batches) label = '鱼肉精粹不足';
            else if (state.data.balances.gold < b.goldCost * batches) label = '金币不足';
            else label = '传说结晶不足';
          }
          btnEl.textContent = label;
          btnEl.disabled = state.busy || !canAfford;
        }
      });
    });

    root.querySelectorAll('button[data-bw-craft]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const id = btn.getAttribute('data-bw-craft');
        if (id) promptCraft(id);
      });
    });
    root.querySelectorAll('button[data-bw-equip]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const id = btn.getAttribute('data-bw-equip');
        doEquip(id || null);
      });
    });
  }

  // ============ 商店分页挂载 ============
  function setOtherShopChildrenHidden(shopPage, hidden) {
    Array.from(shopPage.children).forEach((child) => {
      if (
        child.classList?.contains('shop-page-heading') ||
        child.classList?.contains('shop-tabs') ||
        child.id === SHOP_ROOT_ID
      ) return;
      child.style.display = hidden ? 'none' : '';
    });
  }

  function openShopTab() {
    const shopPage = document.querySelector('.shop-page');
    const tabBar = shopPage?.querySelector('.shop-tabs');
    if (!shopPage || !tabBar) return;
    state.isShopTabActive = true;
    tabBar.querySelectorAll('button[role="tab"]').forEach((btn) => {
      btn.setAttribute('aria-selected', btn.hasAttribute(SHOP_TAB_ATTR) ? 'true' : 'false');
    });
    setOtherShopChildrenHidden(shopPage, true);
    let root = document.getElementById(SHOP_ROOT_ID);
    if (!root) {
      root = document.createElement('div');
      root.id = SHOP_ROOT_ID;
      tabBar.insertAdjacentElement('afterend', root);
    }
    root.style.display = '';
    const url = new URL(window.location.href);
    url.searchParams.set('tab', 'bait-workshop');
    window.history.replaceState({}, '', url.toString());
    renderShopPanel();
    fetchOverview();
  }

  function closeShopTab() {
    state.isShopTabActive = false;
    const root = document.getElementById(SHOP_ROOT_ID);
    if (root) root.style.display = 'none';
    const shopPage = document.querySelector('.shop-page');
    if (shopPage) setOtherShopChildrenHidden(shopPage, false);
  }

  function ensureShopTab() {
    const shopPage = document.querySelector('.shop-page');
    const tabBar = shopPage?.querySelector('.shop-tabs');
    if (!shopPage || !tabBar) {
      state.isShopTabActive = false;
      return;
    }

    let tabBtn = tabBar.querySelector(`button[${SHOP_TAB_ATTR}]`);
    if (!tabBtn) {
      tabBtn = document.createElement('button');
      tabBtn.type = 'button';
      tabBtn.setAttribute('role', 'tab');
      tabBtn.setAttribute('aria-selected', state.isShopTabActive ? 'true' : 'false');
      tabBtn.setAttribute(SHOP_TAB_ATTR, '1');
      tabBtn.textContent = '鱼饵工坊';
      tabBtn.addEventListener('click', (e) => {
        e.preventDefault();
        e.stopPropagation();
        openShopTab();
      });
      tabBar.appendChild(tabBtn);
    }

    tabBar.querySelectorAll(`button[role="tab"]:not([${SHOP_TAB_ATTR}])`).forEach((btn) => {
      if (btn.dataset.bwBound) return;
      btn.dataset.bwBound = '1';
      btn.addEventListener('click', () => {
        tabBtn.setAttribute('aria-selected', 'false');
        closeShopTab();
      });
    });

    const urlTab = new URLSearchParams(window.location.search).get('tab');
    if (urlTab === 'bait-workshop' && !state.isShopTabActive) {
      openShopTab();
    }
  }

  // ============ 鱼竿与鱼饵页 (/loadout) → 特制鱼饵选择分页 ============
  function renderLoadoutPanel() {
    const root = document.getElementById(LOADOUT_ROOT_ID);
    if (!root) return;
    const d = state.data;
    if (!d) {
      root.innerHTML = `<section class="shop-section"><div class="tf-empty">正在读取特制鱼饵…</div></section>`;
      return;
    }

    const eq = d.equippedBait;
    const noticeHtml = state.notice
      ? `<div class="${state.notice.type === 'success' ? 'operation-success' : 'operation-error'} bw-notice" role="${state.notice.type === 'success' ? 'status' : 'alert'}"><span>${escapeHtml(state.notice.text)}</span><button type="button" id="bw-loadout-notice-close">关闭</button></div>`
      : '';

    const cardsHtml = (d.baits || []).map((b) => `
      <article class="${b.isEquipped ? 'bw-card-equipped' : ''}">
        <header>
          <span>${FLASK_SVG}</span>
          <div>
            <h3>${escapeHtml(b.name)} ${b.isEquipped ? '<em class="bw-equipped-tag">生效中</em>' : ''}</h3>
            <p>${escapeHtml(b.tagline)}</p>
          </div>
        </header>
        <dl>
          <div>
            <dt>单杆效果</dt>
            <dd>${escapeHtml(b.effectText)}</dd>
          </div>
          <div>
            <dt>当前库存</dt>
            <dd><strong>${fmt(b.quantity)} 份</strong></dd>
          </div>
          <div>
            <dt>生效方式</dt>
            <dd>与常规鱼饵叠加，每杆自动消耗 1 份</dd>
          </div>
        </dl>
        <div class="bw-card-actions">
          ${b.isEquipped
            ? `<button type="button" class="secondary-button" data-bw-loadout-equip="" ${state.busy ? 'disabled' : ''}>停用特制鱼饵</button>`
            : `<button type="button" class="primary-button" data-bw-loadout-equip="${escapeHtml(b.id)}" ${state.busy || b.quantity <= 0 ? 'disabled' : ''}>${b.quantity > 0 ? '选择使用' : '库存不足'}</button>`}
        </div>
      </article>
    `).join('');

    root.innerHTML = `
      <div class="bw-shell">
        ${noticeHtml}
        <section class="shop-balance-strip" aria-label="特制鱼饵状态">
          <div>
            ${FLASK_SVG}
            <span>当前特制饵</span>
            <strong>${eq ? `${escapeHtml(eq.name)} ×${fmt(eq.remaining)}` : '未启用'}</strong>
          </div>
          <div>
            ${SPARK_SVG}
            <span>鱼肉精粹</span>
            <strong>${fmt(d.essence)}</strong>
          </div>
          <div>
            ${GEM_SVG}
            <span>获取方式</span>
            <strong><a href="/shop?tab=bait-workshop" class="bw-link-inline">前往商店 · 鱼饵工坊合成</a></strong>
          </div>
        </section>

        <section class="shop-section">
          <div class="shop-section-heading">
            <div>
              ${FLASK_SVG}
              <span>
                <h2>选择特制鱼饵</h2>
                <p>特制鱼饵与常规鱼饵同时生效；更换后从下一杆开始生效，耗尽后自动停用不中断挂机。</p>
              </span>
            </div>
          </div>
          <div class="exchange-grid bw-bait-grid">${cardsHtml}</div>
        </section>
      </div>
    `;

    root.querySelector('#bw-loadout-notice-close')?.addEventListener('click', () => {
      state.notice = null;
      renderLoadoutPanel();
    });
    root.querySelectorAll('button[data-bw-loadout-equip]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const id = btn.getAttribute('data-bw-loadout-equip');
        doEquip(id || null);
      });
    });
  }

  function findLoadoutPage() {
    if (!window.location.pathname.startsWith('/loadout')) return null;
    const page = document.querySelector('.standard-page');
    const toolbar = page?.querySelector('.page-toolbar');
    const seg = toolbar?.querySelector('.segmented-control');
    if (!page || !toolbar || !seg) return null;
    return { page, toolbar, seg };
  }

  function setOtherLoadoutChildrenHidden(page, hidden) {
    Array.from(page.children).forEach((child) => {
      if (
        child.classList?.contains('page-heading') ||
        child.classList?.contains('page-toolbar') ||
        child.id === LOADOUT_ROOT_ID
      ) return;
      child.style.display = hidden ? 'none' : '';
    });
  }

  function openLoadoutTab() {
    const found = findLoadoutPage();
    if (!found) return;
    const { page, toolbar, seg } = found;
    state.isLoadoutTabActive = true;
    seg.querySelectorAll('button').forEach((btn) => {
      btn.setAttribute('aria-pressed', btn.hasAttribute(LOADOUT_TAB_ATTR) ? 'true' : 'false');
    });
    setOtherLoadoutChildrenHidden(page, true);
    let root = document.getElementById(LOADOUT_ROOT_ID);
    if (!root) {
      root = document.createElement('div');
      root.id = LOADOUT_ROOT_ID;
      toolbar.insertAdjacentElement('afterend', root);
    }
    root.style.display = '';
    const url = new URL(window.location.href);
    url.searchParams.set('tab', 'special-baits');
    window.history.replaceState({}, '', url.toString());
    renderLoadoutPanel();
    fetchOverview();
  }

  function closeLoadoutTab() {
    state.isLoadoutTabActive = false;
    const root = document.getElementById(LOADOUT_ROOT_ID);
    if (root) root.style.display = 'none';
    const found = findLoadoutPage();
    if (found) setOtherLoadoutChildrenHidden(found.page, false);
  }

  function ensureLoadoutTab() {
    const found = findLoadoutPage();
    if (!found) {
      state.isLoadoutTabActive = false;
      return;
    }
    const { seg } = found;
    let tabBtn = seg.querySelector(`button[${LOADOUT_TAB_ATTR}]`);
    if (!tabBtn) {
      tabBtn = document.createElement('button');
      tabBtn.type = 'button';
      tabBtn.setAttribute('aria-pressed', state.isLoadoutTabActive ? 'true' : 'false');
      tabBtn.setAttribute(LOADOUT_TAB_ATTR, '1');
      tabBtn.innerHTML = `${FLASK_SVG}<span>特制鱼饵</span>`;
      tabBtn.addEventListener('click', (e) => {
        e.preventDefault();
        e.stopPropagation();
        openLoadoutTab();
      });
      seg.appendChild(tabBtn);
    }

    seg.querySelectorAll(`button:not([${LOADOUT_TAB_ATTR}])`).forEach((btn) => {
      if (btn.dataset.bwLoadoutBound) return;
      btn.dataset.bwLoadoutBound = '1';
      btn.addEventListener('click', () => {
        tabBtn.setAttribute('aria-pressed', 'false');
        closeLoadoutTab();
      });
    });

    const urlTab = new URLSearchParams(window.location.search).get('tab');
    if (urlTab === 'special-baits' && !state.isLoadoutTabActive) {
      openLoadoutTab();
    }
  }

  const SHORT_EFFECTS = {
    giant_bait: '体重 +12% · 巨物概率 ×2',
    fortune_bait: '金币 +20% · 宝箱/遗物 +25%',
    insight_bait: '钓鱼经验 +20%',
    arcane_bait: '传说~奥秘权重 +20%',
  };

  // ============ 钓鱼页特制饵槽位（纯跳转链接，与鱼竿/原有鱼饵一致） ============
  function renderFishingWidget() {
    const loadoutRow = document.querySelector('.config-panel .loadout-row');
    const existing = document.getElementById(FISHING_WIDGET_ID);
    if (!loadoutRow) {
      if (existing) existing.remove();
      return;
    }
    loadoutRow.classList.add('bw-has-special');
    let widget = existing;
    if (!widget || widget.tagName !== 'A') {
      if (existing) existing.remove();
      widget = document.createElement('a');
      widget.id = FISHING_WIDGET_ID;
      widget.className = 'loadout-slot bw-loadout-slot';
      widget.href = '/loadout?tab=special-baits';
      widget.setAttribute('aria-label', '选择特制鱼饵');
      loadoutRow.appendChild(widget);
    } else if (widget.parentElement !== loadoutRow) {
      loadoutRow.appendChild(widget);
    }

    let nextHtml;
    if (!state.data) {
      nextHtml = `${FLASK_SVG}<span><strong>特制鱼饵</strong><small>载入中…</small></span>`;
    } else {
      const eq = state.data.equippedBait;
      const ownedCount = (state.data.baits || []).filter((b) => b.quantity > 0).length;
      const shortDesc = eq
        ? (SHORT_EFFECTS[eq.id] || eq.effectText || '')
        : (ownedCount > 0 ? `已有 ${ownedCount} 种库存` : '前往选择或合成');
      nextHtml = `${FLASK_SVG}<span><strong>${eq ? `${escapeHtml(eq.name)} ×${fmt(eq.remaining)}` : '特制鱼饵 · 未启用'}</strong><small>${escapeHtml(shortDesc)}</small></span>`;
    }

    // Only touch DOM when content actually changes so MutationObserver never cancels clicks
    if (widget.dataset.bwHtml !== nextHtml) {
      widget.innerHTML = nextHtml;
      widget.dataset.bwHtml = nextHtml;
    }
  }

  let rafScheduled = false;
  function scheduleSync() {
    if (rafScheduled) return;
    rafScheduled = true;
    requestAnimationFrame(() => {
      rafScheduled = false;
      ensureShopTab();
      ensureLoadoutTab();
      if (document.querySelector('.config-panel .loadout-row')) {
        renderFishingWidget();
        if (!state.data && !state.loading) fetchOverview();
      }
    });
  }

  function init() {
    const target = document.getElementById('root') || document.body;
    const observer = new MutationObserver(scheduleSync);
    observer.observe(target, { childList: true, subtree: true });
    window.addEventListener('popstate', scheduleSync);
    scheduleSync();
    window.setInterval(() => {
      if (document.visibilityState !== 'visible') return;
      if (state.isShopTabActive || state.isLoadoutTabActive || document.querySelector('.config-panel .loadout-row')) {
        fetchOverview();
      }
    }, 20_000);
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
