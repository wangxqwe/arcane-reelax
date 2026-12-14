(() => {
  const SECTION_ID = 'ce-crystal-exchange-section';
  const DIALOG_ID = 'ce-crystal-confirm-dialog';

  const RECIPES = [
    {
      id: 'legendary_to_mythic',
      title: '7 传说结晶 → 1 神话结晶',
      sourceKey: 'legendary',
      sourceName: '传说结晶',
      sourceCostPerBatch: 7,
      targetKey: 'mythic',
      targetName: '神话结晶',
      targetGainPerBatch: 1,
    },
    {
      id: 'mythic_to_exotic',
      title: '5 神话结晶 → 1 奇异结晶',
      sourceKey: 'mythic',
      sourceName: '神话结晶',
      sourceCostPerBatch: 5,
      targetKey: 'exotic',
      targetName: '奇异结晶',
      targetGainPerBatch: 1,
    },
    {
      id: 'exotic_to_mythic',
      title: '1 奇异结晶 → 4 神话结晶',
      sourceKey: 'exotic',
      sourceName: '奇异结晶',
      sourceCostPerBatch: 1,
      targetKey: 'mythic',
      targetName: '神话结晶',
      targetGainPerBatch: 4,
    },
  ];

  const GEM_SVG = `<svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 3h12l4 6-10 13L2 9Z"/><path d="M11 3 8 9l4 13 4-13-3-6"/><path d="M2 9h20"/></svg>`;
  const CLOSE_SVG = `<svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M18 6 6 18"/><path d="m6 6 12 12"/></svg>`;

  const state = {
    loaded: false,
    loading: false,
    crystals: { legendary: 0, mythic: 0, exotic: 0 },
    inputs: {
      legendary_to_mythic: '1',
      mythic_to_exotic: '1',
      exotic_to_mythic: '1',
    },
    notice: null, // { type: 'success' | 'error', text: string }
    pending: false,
    confirm: null, // { recipe, batches }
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

  function isExchangeTabActive() {
    const shopPage = document.querySelector('.shop-page');
    if (!shopPage) return false;
    if (shopPage.querySelector('.page-loading')) return false;
    const activeTab = shopPage.querySelector('.shop-tabs button[aria-selected="true"]');
    if (!activeTab) return false;
    return (activeTab.textContent || '').trim() === '兑换';
  }

  async function fetchBalances() {
    if (state.loading) return;
    state.loading = true;
    try {
      const res = await fetch('/api/shop/crystal-exchanges', {
        credentials: 'same-origin',
        cache: 'no-store',
        headers: { Accept: 'application/json' },
      });
      if (!res.ok) return;
      const data = await res.json();
      if (data && data.crystals) {
        state.crystals = {
          legendary: Math.max(0, Math.floor(Number(data.crystals.legendary ?? 0))),
          mythic: Math.max(0, Math.floor(Number(data.crystals.mythic ?? 0))),
          exotic: Math.max(0, Math.floor(Number(data.crystals.exotic ?? 0))),
        };
        state.loaded = true;
        updateSectionDom();
      }
    } catch {
      // ignore transient errors
    } finally {
      state.loading = false;
    }
  }

  function evalRecipe(recipe) {
    const available = Math.max(0, Math.floor(Number(state.crystals[recipe.sourceKey] ?? 0)));
    const maxBatches = Math.floor(available / recipe.sourceCostPerBatch);
    const raw = String(state.inputs[recipe.id] ?? '').trim();
    const parsed = Number(raw);
    const isInt = raw !== '' && Number.isSafeInteger(parsed) && parsed >= 1 && parsed <= 100_000;
    const canAffordOne = maxBatches >= 1;
    const canAffordInput = isInt && parsed <= maxBatches;
    const totalCost = canAffordInput ? parsed * recipe.sourceCostPerBatch : 0;
    const totalGain = canAffordInput ? parsed * recipe.targetGainPerBatch : 0;
    let btnLabel = '查看兑换详情';
    if (!canAffordOne || (isInt && parsed > maxBatches)) {
      btnLabel = `${recipe.sourceName}不足`;
    }
    return {
      available,
      maxBatches,
      raw,
      batches: parsed,
      isInt,
      canAffordOne,
      canAffordInput,
      totalCost,
      totalGain,
      btnLabel,
      disabled: state.pending || !canAffordInput,
    };
  }

  function buildSectionElement() {
    const section = document.createElement('section');
    section.id = SECTION_ID;
    section.className = 'shop-section ce-section';
    section.setAttribute('aria-label', '结晶兑换');
    section.innerHTML = `
      <div class="shop-section-heading">
        <div>
          ${GEM_SVG}
          <span>
            <h2>结晶兑换</h2>
            <p>传说、神话、奇异结晶固定比例互换，无每周额度限制。</p>
          </span>
        </div>
      </div>
      <div class="ce-notice-slot"></div>
      <div class="ce-balance-strip" aria-label="结晶余额">
        <div>
          <span class="ce-balance-label">传说<br/>结晶</span>
          <strong data-ce-bal="legendary">0</strong>
        </div>
        <div>
          <span class="ce-balance-label">神话<br/>结晶</span>
          <strong data-ce-bal="mythic">0</strong>
        </div>
        <div>
          <span class="ce-balance-label">奇异<br/>结晶</span>
          <strong data-ce-bal="exotic">0</strong>
        </div>
      </div>
      <div class="exchange-grid ce-grid">
        ${RECIPES.map((r) => `
          <article data-ce-card="${r.id}">
            <header>
              <span>${GEM_SVG}</span>
              <div>
                <h3>${escapeHtml(r.title)}</h3>
              </div>
            </header>
            <dl>
              <div>
                <dt>可用${escapeHtml(r.sourceName)}</dt>
                <dd data-ce-avail="${r.id}">0</dd>
              </div>
              <div>
                <dt>本次消耗</dt>
                <dd data-ce-cost="${r.id}">—</dd>
              </div>
              <div>
                <dt>本次获得</dt>
                <dd data-ce-gain="${r.id}">—</dd>
              </div>
            </dl>
            <label>
              <span>兑换组数</span>
              <input
                type="number"
                min="1"
                step="1"
                value="${escapeHtml(state.inputs[r.id])}"
                data-ce-input="${r.id}"
              />
            </label>
            <button
              class="primary-button"
              type="button"
              data-ce-btn="${r.id}"
            >查看兑换详情</button>
          </article>
        `).join('')}
      </div>
    `;

    // Bind input & button events once
    section.querySelectorAll('input[data-ce-input]').forEach((input) => {
      input.addEventListener('input', (e) => {
        const id = e.target.getAttribute('data-ce-input');
        state.inputs[id] = e.target.value;
        updateCardDom(section, id);
      });
    });

    section.querySelectorAll('button[data-ce-btn]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const id = btn.getAttribute('data-ce-btn');
        const recipe = RECIPES.find((r) => r.id === id);
        if (!recipe) return;
        const info = evalRecipe(recipe);
        if (info.disabled) return;
        state.notice = null;
        state.confirmError = null;
        state.confirm = { recipe, batches: info.batches };
        renderNotice(section);
        openConfirmDialog();
      });
    });

    return section;
  }

  function renderNotice(section) {
    const slot = section.querySelector('.ce-notice-slot');
    if (!slot) return;
    if (!state.notice) {
      slot.innerHTML = '';
      return;
    }
    const cls = state.notice.type === 'success' ? 'operation-success' : 'operation-error';
    const role = state.notice.type === 'success' ? 'status' : 'alert';
    slot.innerHTML = `<div class="${cls} ce-notice" role="${role}"><span>${escapeHtml(state.notice.text)}</span><button type="button" class="ce-notice-close">关闭</button></div>`;
    const closeBtn = slot.querySelector('.ce-notice-close');
    if (closeBtn) {
      closeBtn.addEventListener('click', () => {
        state.notice = null;
        renderNotice(section);
      });
    }
  }

  function updateCardDom(section, recipeId) {
    const recipe = RECIPES.find((r) => r.id === recipeId);
    if (!recipe) return;
    const info = evalRecipe(recipe);

    const availEl = section.querySelector(`[data-ce-avail="${recipe.id}"]`);
    const costEl = section.querySelector(`[data-ce-cost="${recipe.id}"]`);
    const gainEl = section.querySelector(`[data-ce-gain="${recipe.id}"]`);
    const inputEl = section.querySelector(`input[data-ce-input="${recipe.id}"]`);
    const btnEl = section.querySelector(`button[data-ce-btn="${recipe.id}"]`);

    if (availEl) availEl.textContent = fmt(info.available);
    if (costEl) costEl.textContent = info.canAffordInput ? `${fmt(info.totalCost)} ${recipe.sourceName}` : '—';
    if (gainEl) gainEl.textContent = info.canAffordInput ? `${fmt(info.totalGain)} ${recipe.targetName}` : '—';
    if (inputEl) {
      inputEl.disabled = state.pending;
      if (info.maxBatches > 0) {
        inputEl.max = String(info.maxBatches);
      } else {
        inputEl.removeAttribute('max');
      }
    }
    if (btnEl) {
      btnEl.textContent = info.btnLabel;
      btnEl.disabled = info.disabled;
    }
  }

  function updateSectionDom() {
    const section = document.getElementById(SECTION_ID);
    if (!section) return;
    const legEl = section.querySelector('[data-ce-bal="legendary"]');
    const mytEl = section.querySelector('[data-ce-bal="mythic"]');
    const exoEl = section.querySelector('[data-ce-bal="exotic"]');
    if (legEl) legEl.textContent = fmt(state.crystals.legendary);
    if (mytEl) mytEl.textContent = fmt(state.crystals.mythic);
    if (exoEl) exoEl.textContent = fmt(state.crystals.exotic);
    renderNotice(section);
    RECIPES.forEach((r) => updateCardDom(section, r.id));
  }

  function ensureConfirmDialog() {
    let dialog = document.getElementById(DIALOG_ID);
    if (!dialog) {
      dialog = document.createElement('dialog');
      dialog.id = DIALOG_ID;
      dialog.className = 'shop-confirm-dialog ce-confirm-dialog';
      dialog.addEventListener('cancel', (e) => {
        if (state.pending) {
          e.preventDefault();
          return;
        }
        state.confirm = null;
        state.confirmError = null;
      });
      dialog.addEventListener('click', (e) => {
        if (e.target === dialog && !state.pending) {
          closeConfirmDialog();
        }
      });
      document.body.appendChild(dialog);
    }
    return dialog;
  }

  function closeConfirmDialog() {
    const dialog = document.getElementById(DIALOG_ID);
    state.confirm = null;
    state.confirmError = null;
    if (dialog && dialog.open) {
      dialog.close();
    }
  }

  function renderConfirmDialogContent(dialog) {
    if (!state.confirm) return;
    const { recipe, batches } = state.confirm;
    const totalCost = batches * recipe.sourceCostPerBatch;
    const totalGain = batches * recipe.targetGainPerBatch;
    const curSource = Math.max(0, Math.floor(Number(state.crystals[recipe.sourceKey] ?? 0)));
    const curTarget = Math.max(0, Math.floor(Number(state.crystals[recipe.targetKey] ?? 0)));
    const afterSource = Math.max(0, curSource - totalCost);
    const afterTarget = curTarget + totalGain;

    dialog.innerHTML = `
      <header>
        <div>
          ${GEM_SVG}
          <div>
            <h2>确认结晶兑换</h2>
            <p>${escapeHtml(recipe.title)}</p>
          </div>
        </div>
        <button class="icon-button" type="button" aria-label="关闭弹窗" data-ce-dlg-close ${state.pending ? 'disabled' : ''}>
          ${CLOSE_SVG}
        </button>
      </header>
      <div class="shop-confirm-body">
        ${state.confirmError ? `<div class="operation-error" role="alert">${escapeHtml(state.confirmError)}</div>` : ''}
        <dl class="shop-confirm-summary">
          <div>
            <dt>兑换组数</dt>
            <dd>${fmt(batches)} 组</dd>
          </div>
          <div>
            <dt>本次消耗</dt>
            <dd>${fmt(totalCost)} ${escapeHtml(recipe.sourceName)}</dd>
          </div>
          <div>
            <dt>本次获得</dt>
            <dd>${fmt(totalGain)} ${escapeHtml(recipe.targetName)}</dd>
          </div>
          <div>
            <dt>兑换后剩余</dt>
            <dd>${fmt(afterSource)} ${escapeHtml(recipe.sourceName)} / ${fmt(afterTarget)} ${escapeHtml(recipe.targetName)}</dd>
          </div>
        </dl>
      </div>
      <footer>
        <button class="secondary-button" type="button" data-ce-dlg-close ${state.pending ? 'disabled' : ''}>取消</button>
        <button class="primary-button" type="button" data-ce-dlg-confirm ${state.pending ? 'disabled' : ''}>${state.pending ? '正在兑换…' : '确认兑换'}</button>
      </footer>
    `;

    dialog.querySelectorAll('[data-ce-dlg-close]').forEach((btn) => {
      btn.addEventListener('click', () => {
        if (!state.pending) closeConfirmDialog();
      });
    });

    const confirmBtn = dialog.querySelector('[data-ce-dlg-confirm]');
    if (confirmBtn) {
      confirmBtn.addEventListener('click', () => executeExchange());
    }
  }

  function openConfirmDialog() {
    const dialog = ensureConfirmDialog();
    renderConfirmDialogContent(dialog);
    if (!dialog.open) {
      dialog.showModal();
    }
  }

  async function executeExchange() {
    if (!state.confirm || state.pending) return;
    const { recipe, batches } = state.confirm;
    state.pending = true;
    state.confirmError = null;
    const dialog = ensureConfirmDialog();
    renderConfirmDialogContent(dialog);
    updateSectionDom();

    try {
      const res = await fetch('/api/shop/crystal-exchanges', {
        method: 'POST',
        credentials: 'same-origin',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/json',
        },
        body: JSON.stringify({
          recipeId: recipe.id,
          batches,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        state.confirmError = data?.message || data?.error || '兑换失败，请稍后重试。';
        state.pending = false;
        renderConfirmDialogContent(dialog);
        updateSectionDom();
        return;
      }
      if (data && data.crystals) {
        state.crystals = {
          legendary: Math.max(0, Math.floor(Number(data.crystals.legendary ?? 0))),
          mythic: Math.max(0, Math.floor(Number(data.crystals.mythic ?? 0))),
          exotic: Math.max(0, Math.floor(Number(data.crystals.exotic ?? 0))),
        };
      }
      state.pending = false;
      state.notice = {
        type: 'success',
        text: `已用 ${fmt(data.spent)} ${recipe.sourceName}兑换 ${fmt(data.received)} ${recipe.targetName}。`,
      };
      closeConfirmDialog();
      updateSectionDom();
    } catch {
      state.confirmError = '网络异常，请稍后重试。';
      state.pending = false;
      renderConfirmDialogContent(dialog);
      updateSectionDom();
    }
  }

  function syncMount() {
    const active = isExchangeTabActive();
    const existing = document.getElementById(SECTION_ID);

    if (!active) {
      if (existing) existing.remove();
      return;
    }

    const shopPage = document.querySelector('.shop-page');
    if (!shopPage) return;

    if (!existing) {
      const section = buildSectionElement();
      shopPage.appendChild(section);
      updateSectionDom();
      fetchBalances();
    } else if (existing.parentElement !== shopPage) {
      shopPage.appendChild(existing);
    }
  }

  let rafScheduled = false;
  function scheduleSync() {
    if (rafScheduled) return;
    rafScheduled = true;
    requestAnimationFrame(() => {
      rafScheduled = false;
      syncMount();
    });
  }

  function init() {
    const observer = new MutationObserver(() => {
      scheduleSync();
    });
    observer.observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['aria-selected'] });
    window.addEventListener('popstate', scheduleSync);
    scheduleSync();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
