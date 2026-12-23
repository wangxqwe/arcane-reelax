(function () {
  if (window.__REELAX_CUSTOM_AVATAR_LOADED__) return;
  window.__REELAX_CUSTOM_AVATAR_LOADED__ = true;

  const PANEL_ID = 'reelax-custom-avatar-panel';
  const FRAME_PANEL_ID = 'reelax-avatar-frame-panel';
  const STYLE_ID = 'reelax-custom-avatar-styles';

  const DEFAULT_LIMITS = {
    maxBytes: 2 * 1024 * 1024,
    minDimension: 64,
    maxDimension: 2048,
    outputDimension: 256,
    allowedMimeTypes: new Set(['image/jpeg', 'image/jpg', 'image/png', 'image/webp', 'image/gif']),
  };

  function formatBytes(bytes) {
    const n = Number(bytes || 0);
    if (n < 1024) return `${n} B`;
    if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
    return `${(n / (1024 * 1024)).toFixed(2)} MB`;
  }

  function injectStyles() {
    if (document.getElementById(STYLE_ID)) return;
    const style = document.createElement('style');
    style.id = STYLE_ID;
    style.textContent = `
      #${PANEL_ID} {
        margin: 12px 0 14px;
        padding: 14px 16px;
        border-radius: 5px;
        border: 1px solid var(--border);
        border-top: 3px solid var(--tide);
        background: var(--surface-soft);
        color: var(--text);
        display: flex;
        flex-direction: column;
        gap: 10px;
      }
      #${PANEL_ID} .rca-header {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 8px;
        flex-wrap: wrap;
      }
      #${PANEL_ID} .rca-title {
        font-size: 14px;
        font-weight: 700;
        color: var(--text);
        display: inline-flex;
        align-items: center;
        gap: 8px;
        flex-wrap: wrap;
      }
      #${PANEL_ID} .rca-badge {
        font-size: 11px;
        font-weight: 700;
        padding: 2px 7px;
        border-radius: 3px;
        background: var(--tide-surface);
        color: var(--tide-deep);
        border: 1px solid var(--tide-border);
      }
      #${PANEL_ID} .rca-badge--active {
        background: var(--reed-surface);
        color: var(--reed);
        border-color: color-mix(in srgb, var(--reed) 45%, var(--border));
      }
      #${PANEL_ID} .rca-badge--free {
        background: var(--reed-surface);
        color: var(--reed);
        border-color: color-mix(in srgb, var(--reed) 45%, var(--border));
      }
      #${PANEL_ID} .rca-badge--cost {
        background: var(--brass-surface);
        color: var(--gold-text);
        border-color: var(--own-order-border, var(--brass));
      }
      #${PANEL_ID} .rca-body {
        display: flex;
        align-items: center;
        gap: 14px;
        flex-wrap: wrap;
      }
      #${PANEL_ID} .rca-preview {
        width: 68px;
        height: 68px;
        border-radius: 6px;
        overflow: hidden;
        flex: 0 0 68px;
        border: 1px solid var(--border);
        background: var(--raised);
        display: flex;
        align-items: center;
        justify-content: center;
        color: var(--muted);
        font-size: 12px;
        text-align: center;
      }
      #${PANEL_ID} .rca-preview.is-active {
        border-color: var(--tide);
        box-shadow: 0 0 0 2px var(--tide-border-soft);
      }
      #${PANEL_ID} .rca-preview img {
        width: 100%;
        height: 100%;
        object-fit: cover;
        display: block;
      }
      #${PANEL_ID} .rca-controls {
        flex: 1 1 220px;
        min-width: 0;
        display: flex;
        flex-direction: column;
        gap: 8px;
      }
      #${PANEL_ID} .rca-rules {
        margin: 0;
        font-size: 12px;
        line-height: 1.5;
        color: var(--muted);
      }
      #${PANEL_ID} .rca-meta {
        font-size: 12px;
        color: var(--text-soft);
      }
      #${PANEL_ID} .rca-actions {
        display: flex;
        align-items: center;
        gap: 8px;
        flex-wrap: wrap;
      }
      #${PANEL_ID} .rca-btn {
        display: inline-flex;
        align-items: center;
        justify-content: center;
        min-height: 34px;
        font-size: 12.5px;
        padding: 6px 12px;
        border-radius: 3px;
        cursor: pointer;
        border: 1px solid var(--border);
        background: var(--control);
        color: var(--text);
        font-weight: 700;
        transition: background 0.15s ease, border-color 0.15s ease;
      }
      #${PANEL_ID} .rca-btn:hover:not(:disabled) {
        background: var(--control-hover);
        border-color: var(--tide-border);
      }
      #${PANEL_ID} .rca-btn:disabled {
        opacity: 0.55;
        cursor: not-allowed;
      }
      #${PANEL_ID} .rca-btn--primary {
        background: linear-gradient(135deg, #3297a3, #287f8c);
        border-color: #287f8c;
        color: #fff;
      }
      #${PANEL_ID} .rca-btn--primary:hover:not(:disabled) {
        background: linear-gradient(135deg, #2a8792, #236f7b);
        border-color: #236f7b;
      }
      #${PANEL_ID} .rca-btn--danger {
        background: var(--danger-surface);
        color: var(--operation-error-text);
        border-color: color-mix(in srgb, var(--coral) 45%, var(--border));
      }
      #${PANEL_ID} .rca-status {
        font-size: 12px;
        line-height: 1.45;
        padding: 7px 10px;
        border-radius: 4px;
        display: none;
      }
      #${PANEL_ID} .rca-status.is-visible {
        display: block;
      }
      #${PANEL_ID} .rca-status--error {
        background: var(--danger-surface);
        color: var(--operation-error-text);
        border: 1px solid color-mix(in srgb, var(--coral) 40%, var(--border));
      }
      #${PANEL_ID} .rca-status--success {
        background: var(--reed-surface);
        color: var(--reed);
        border: 1px solid color-mix(in srgb, var(--reed) 40%, var(--border));
      }
      #${PANEL_ID} .rca-status--info {
        background: var(--tide-surface);
        color: var(--tide-deep);
        border: 1px solid var(--tide-border);
      }
      @media (max-width: 640px) {
        #${PANEL_ID} {
          padding: 12px;
        }
        #${PANEL_ID} .rca-body {
          align-items: flex-start;
        }
        #${PANEL_ID} .rca-preview {
          width: 56px;
          height: 56px;
          flex: 0 0 56px;
        }
        #${PANEL_ID} .rca-actions {
          width: 100%;
        }
        #${PANEL_ID} .rca-btn {
          flex: 1 1 auto;
          min-height: 36px;
        }
      }
    `;
    document.head.appendChild(style);
  }

  function readFileAsDataUrl(file) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result || ''));
      reader.onerror = () => reject(new Error('读取图片文件失败，请重试。'));
      reader.readAsDataURL(file);
    });
  }

  function readImageDimensions(dataUrl) {
    return new Promise((resolve, reject) => {
      const img = new Image();
      img.onload = () => resolve({ width: img.naturalWidth, height: img.naturalHeight });
      img.onerror = () => reject(new Error('无法解析该图片文件，请上传有效的 JPG、PNG、WebP 或 GIF 图片。'));
      img.src = dataUrl;
    });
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

  function createPanel() {
    const root = document.createElement('div');
    root.id = PANEL_ID;
    root.innerHTML = `
      <div class="rca-header">
        <span class="rca-title">
          <span>自定义头像</span>
          <span class="rca-badge">自动压缩 256×256 WebP</span>
          <span class="rca-badge rca-badge--free" data-role="cost-badge">首次免费</span>
          <span class="rca-badge rca-badge--active" data-role="active-badge" style="display:none">使用中</span>
        </span>
      </div>
      <div class="rca-body">
        <div class="rca-preview" data-role="preview"><span>未上传</span></div>
        <div class="rca-controls">
          <p class="rca-rules">
            支持 <b>JPG / PNG / WebP / GIF</b>，文件大小不超过 <b>2 MB</b>，尺寸需在 <b>64×64 ~ 2048×2048</b> 像素之间；上传后服务器自动居中裁切并压缩为 256×256 WebP。<b>首次上传免费，之后每次修改消耗 1,000 遗物</b>（已上传头像与自带头像间切换免费）。
          </p>
          <div class="rca-meta" data-role="meta" style="display:none"></div>
          <div class="rca-actions">
            <input type="file" accept="image/jpeg,image/png,image/webp,image/gif" data-role="file-input" style="display:none" />
            <button type="button" class="rca-btn rca-btn--primary" data-role="upload-btn">上传自定义头像（首次免费）</button>
            <button type="button" class="rca-btn" data-role="equip-btn" style="display:none">使用此头像</button>
            <button type="button" class="rca-btn rca-btn--danger" data-role="delete-btn" style="display:none">删除自定义头像</button>
          </div>
        </div>
      </div>
      <div class="rca-status" data-role="status" role="status"></div>
    `;

    const previewEl = root.querySelector('[data-role="preview"]');
    const metaEl = root.querySelector('[data-role="meta"]');
    const costBadgeEl = root.querySelector('[data-role="cost-badge"]');
    const activeBadgeEl = root.querySelector('[data-role="active-badge"]');
    const fileInput = root.querySelector('[data-role="file-input"]');
    const uploadBtn = root.querySelector('[data-role="upload-btn"]');
    const equipBtn = root.querySelector('[data-role="equip-btn"]');
    const deleteBtn = root.querySelector('[data-role="delete-btn"]');
    const statusEl = root.querySelector('[data-role="status"]');

    let state = {
      customAvatar: null,
      equippedAvatarId: null,
      relics: null,
      uploadCount: 0,
      nextCostRelics: 0,
      changeCostRelics: 1000,
      busy: false,
      limits: { ...DEFAULT_LIMITS },
    };

    function setStatus(kind, message) {
      if (!message) {
        statusEl.className = 'rca-status';
        statusEl.textContent = '';
        return;
      }
      statusEl.className = `rca-status is-visible rca-status--${kind}`;
      statusEl.textContent = message;
    }

    function render() {
      const ca = state.customAvatar;
      const isEquipped = Boolean(ca && state.equippedAvatarId === ca.id);
      const isFree = state.nextCostRelics <= 0;
      const costText = `${state.nextCostRelics.toLocaleString('zh-CN')} 遗物`;

      costBadgeEl.className = `rca-badge ${isFree ? 'rca-badge--free' : 'rca-badge--cost'}`;
      costBadgeEl.textContent = isFree
        ? `首次免费（后续 ${state.changeCostRelics.toLocaleString('zh-CN')} 遗物/次）`
        : `修改费用：${costText}`;

      activeBadgeEl.style.display = isEquipped ? 'inline-flex' : 'none';
      previewEl.classList.toggle('is-active', isEquipped);

      const uploadLabel = isFree
        ? (ca ? '更换自定义头像（免费）' : '上传自定义头像（首次免费）')
        : (ca ? `更换自定义头像（${costText}）` : `上传自定义头像（${costText}）`);

      if (ca && ca.imagePath) {
        previewEl.innerHTML = '';
        const img = document.createElement('img');
        img.src = ca.imagePath;
        img.alt = '自定义头像预览';
        previewEl.appendChild(img);

        metaEl.style.display = 'block';
        const relicNote = typeof state.relics === 'number'
          ? ` · 当前遗物：${state.relics.toLocaleString('zh-CN')}`
          : '';
        metaEl.textContent = `当前自定义头像：${ca.width}×${ca.height} WebP · ${formatBytes(ca.sizeBytes)}${relicNote}`;
        uploadBtn.textContent = state.busy ? '上传压缩中…' : uploadLabel;
        equipBtn.style.display = isEquipped ? 'none' : 'inline-flex';
        deleteBtn.style.display = 'inline-flex';
      } else {
        previewEl.innerHTML = '<span>未上传</span>';
        if (typeof state.relics === 'number' && !isFree) {
          metaEl.style.display = 'block';
          metaEl.textContent = `当前遗物：${state.relics.toLocaleString('zh-CN')}（本次上传需消耗 ${costText}）`;
        } else {
          metaEl.style.display = 'none';
          metaEl.textContent = '';
        }
        uploadBtn.textContent = state.busy ? '上传压缩中…' : uploadLabel;
        equipBtn.style.display = 'none';
        deleteBtn.style.display = 'none';
      }

      uploadBtn.disabled = state.busy;
      equipBtn.disabled = state.busy;
      deleteBtn.disabled = state.busy;
    }

    function syncSpa(payload) {
      if (payload && payload.identity) {
        state.equippedAvatarId = payload.identity.avatar?.id || state.equippedAvatarId;
        if (typeof window.__REELAX_SYNC_AVATAR_IDENTITY__ === 'function') {
          try {
            window.__REELAX_SYNC_AVATAR_IDENTITY__(payload);
          } catch (_) {
            // fallback harmless
          }
        }
      }
    }

    async function loadState() {
      try {
        const res = await apiJson('/api/player-profile/avatar/custom', { method: 'GET' });
        state.customAvatar = res.customAvatar || null;
        state.equippedAvatarId = res.equippedAvatarId || null;
        if (typeof res.relics === 'number') state.relics = res.relics;
        if (typeof res.uploadCount === 'number') state.uploadCount = res.uploadCount;
        if (typeof res.nextCostRelics === 'number') state.nextCostRelics = res.nextCostRelics;
        if (typeof res.changeCostRelics === 'number') state.changeCostRelics = res.changeCostRelics;
        if (res.limits) {
          state.limits = {
            ...DEFAULT_LIMITS,
            maxBytes: res.limits.maxBytes || DEFAULT_LIMITS.maxBytes,
            minDimension: res.limits.minDimension || DEFAULT_LIMITS.minDimension,
            maxDimension: res.limits.maxDimension || DEFAULT_LIMITS.maxDimension,
            outputDimension: res.limits.outputDimension || DEFAULT_LIMITS.outputDimension,
          };
        }
        render();
      } catch (err) {
        setStatus('error', err instanceof Error ? err.message : '加载自定义头像信息失败');
      }
    }

    uploadBtn.addEventListener('click', () => {
      if (state.busy) return;
      if (state.nextCostRelics > 0 && typeof state.relics === 'number' && state.relics < state.nextCostRelics) {
        setStatus(
          'error',
          `遗物不足：更换自定义头像需要 ${state.nextCostRelics.toLocaleString('zh-CN')} 遗物，当前拥有 ${state.relics.toLocaleString('zh-CN')} 遗物。`,
        );
        return;
      }
      fileInput.value = '';
      fileInput.click();
    });

    fileInput.addEventListener('change', async () => {
      const file = fileInput.files && fileInput.files[0];
      if (!file) return;
      setStatus('', '');

      const typeOk = DEFAULT_LIMITS.allowedMimeTypes.has((file.type || '').toLowerCase()) || /\.(jpe?g|png|webp|gif)$/i.test(file.name || '');
      if (!typeOk) {
        setStatus('error', '仅支持 JPG、PNG、WebP 或 GIF 格式的图片。');
        return;
      }
      if (file.size > state.limits.maxBytes) {
        setStatus('error', `文件过大（${formatBytes(file.size)}），请选择不超过 ${formatBytes(state.limits.maxBytes)} 的图片。`);
        return;
      }

      state.busy = true;
      render();
      setStatus('info', '正在校验图片尺寸并上传压缩…');

      try {
        const dataUrl = await readFileAsDataUrl(file);
        const dims = await readImageDimensions(dataUrl);
        if (dims.width < state.limits.minDimension || dims.height < state.limits.minDimension) {
          throw new Error(`图片尺寸过小（${dims.width}×${dims.height}），宽和高均不能低于 ${state.limits.minDimension} 像素。`);
        }
        if (dims.width > state.limits.maxDimension || dims.height > state.limits.maxDimension) {
          throw new Error(`图片尺寸过大（${dims.width}×${dims.height}），宽和高均不能超过 ${state.limits.maxDimension} 像素。`);
        }

        if (state.nextCostRelics > 0) {
          const ok = window.confirm(
            `本次修改自定义头像将消耗 ${state.nextCostRelics.toLocaleString('zh-CN')} 遗物，确认上传并替换吗？`,
          );
          if (!ok) {
            setStatus('', '');
            return;
          }
        }

        const res = await apiJson('/api/player-profile/avatar/custom', {
          method: 'POST',
          body: JSON.stringify({ dataUrl }),
        });

        state.customAvatar = res.customAvatar || null;
        state.equippedAvatarId = res.identity?.avatar?.id || res.customAvatar?.id || null;
        if (typeof res.relics === 'number') state.relics = res.relics;
        if (typeof res.uploadCount === 'number') state.uploadCount = res.uploadCount;
        if (typeof res.nextCostRelics === 'number') state.nextCostRelics = res.nextCostRelics;
        syncSpa(res);

        const origBytes = res.customAvatar?.originalBytes || file.size;
        const outBytes = res.customAvatar?.sizeBytes || 0;
        const savedPct = origBytes > 0 && outBytes < origBytes
          ? `，体积减少 ${((1 - outBytes / origBytes) * 100).toFixed(1)}%`
          : '';
        const costMsg = res.costRelics > 0
          ? `已消耗 ${Number(res.costRelics).toLocaleString('zh-CN')} 遗物。`
          : '首次上传免费。';
        setStatus(
          'success',
          `上传成功并已应用！${costMsg}原图 ${dims.width}×${dims.height}（${formatBytes(origBytes)}）→ 压缩为 ${state.limits.outputDimension}×${state.limits.outputDimension} WebP（${formatBytes(outBytes)}${savedPct}）。`,
        );
      } catch (err) {
        setStatus('error', err instanceof Error ? err.message : '上传头像失败，请重试。');
      } finally {
        state.busy = false;
        render();
      }
    });

    equipBtn.addEventListener('click', async () => {
      if (state.busy || !state.customAvatar) return;
      state.busy = true;
      render();
      setStatus('info', '正在切换为自定义头像…');
      try {
        const res = await apiJson('/api/player-profile/avatar', {
          method: 'PUT',
          body: JSON.stringify({ avatarId: state.customAvatar.id }),
        });
        syncSpa(res);
        setStatus('success', '已切换为自定义头像。');
      } catch (err) {
        setStatus('error', err instanceof Error ? err.message : '切换失败，请重试。');
      } finally {
        state.busy = false;
        render();
      }
    });

    deleteBtn.addEventListener('click', async () => {
      if (state.busy || !state.customAvatar) return;
      if (!window.confirm('确定删除当前自定义头像吗？如正在使用，将恢复为默认头像。')) return;
      state.busy = true;
      render();
      setStatus('info', '正在删除自定义头像…');
      try {
        const res = await apiJson('/api/player-profile/avatar/custom', { method: 'DELETE' });
        state.customAvatar = null;
        state.equippedAvatarId = res.identity?.avatar?.id || null;
        if (typeof res.uploadCount === 'number') state.uploadCount = res.uploadCount;
        if (typeof res.nextCostRelics === 'number') state.nextCostRelics = res.nextCostRelics;
        syncSpa(res);
        setStatus('success', '自定义头像已删除。');
      } catch (err) {
        setStatus('error', err instanceof Error ? err.message : '删除失败，请重试。');
      } finally {
        state.busy = false;
        render();
      }
    });

    // Listen to built-in "保存头像" clicks in the same section so "使用中" badge stays accurate
    root.addEventListener('reelax:sync-refresh', () => {
      void loadState();
    });

    render();
    void loadState();
    return root;
  }

  // Preview only. The equip and redemption endpoints are never used here.
  document.addEventListener('click', event => {
    const trigger = event.target instanceof Element && event.target.closest('[data-frame-preview]');
    if (!trigger || document.querySelector('.frame-try-dialog')) return;
    const portrait = trigger.querySelector('[data-avatar-frame]');
    if (!portrait) return;
    const dialog = document.createElement('dialog');
    dialog.className = 'frame-try-dialog';
    dialog.setAttribute('aria-labelledby', 'frame-try-title');
    dialog.innerHTML = `
      <button type="button" aria-label="关闭试戴" class="vr-close">×</button>
      <div class="frame-try-orbit"></div>
      <h3 id="frame-try-title"></h3>
      <p>试戴预览 · 不会更换当前头像框</p>
    `;
    dialog.querySelector('h3').textContent = trigger.dataset.framePreview;
    dialog.querySelector('.frame-try-orbit').append(portrait.cloneNode(true));
    dialog.addEventListener('click', e => {
      if (e.target.closest('button') || e.target === dialog) dialog.close();
    });
    dialog.addEventListener('close', () => dialog.remove(), { once: true });
    document.body.appendChild(dialog);
    dialog.showModal();
  });

  function createFramePanel() {
    const root = document.createElement('div');
    root.id = FRAME_PANEL_ID;
    root.className = 'vr-frame-panel';

    const fState = {
      loading: true,
      busy: false,
      equippedFrameId: null,
      frames: [],
      status: null,
      statusKind: 'info',
    };

    function escHtml(s) {
      return String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
    }

    function currentAvatarSrc() {
      const headerImg = document.querySelector('.account-button img');
      if (headerImg && headerImg.getAttribute('src')) return headerImg.getAttribute('src');
      const customImg = document.querySelector(`#${PANEL_ID} [data-role="preview"] img`);
      if (customImg && customImg.getAttribute('src')) return customImg.getAttribute('src');
      return '/api/avatars/moonfall-scout/image';
    }

    function renderFrames() {
      if (fState.loading) {
        root.innerHTML = `<div class="vr-fp-head"><strong>头像光环边框</strong><span class="vr-muted">加载中…</span></div>`;
        return;
      }
      const imgSrc = currentAvatarSrc();
      const cards = fState.frames.map((f) => {
        const expText = f.expiresAt
          ? `到期：${new Date(f.expiresAt).toLocaleString('zh-CN', { hour12: false })}`
          : f.sourceLabel;
        return `
          <div class="vr-fp-item ${f.equipped ? 'is-equipped' : ''} ${!f.unlocked ? 'is-locked' : ''}">
            <button type="button" class="frame-try-small" data-frame-preview="${escHtml(f.name)}" aria-label="试戴${escHtml(f.name)}">
              <span class="vr-frame-preview" data-avatar-frame="${escHtml(f.id)}">
                <img src="${escHtml(imgSrc)}" alt="" />
              </span>
            </button>
            <div class="vr-fp-info">
              <div class="vr-fp-name">
                <strong>${escHtml(f.name)}</strong>
                ${f.equipped ? '<span class="vr-fp-tag is-active">佩戴中</span>' : f.unlocked ? '<span class="vr-fp-tag is-ok">已解锁</span>' : '<span class="vr-fp-tag">未解锁</span>'}
              </div>
              <div class="vr-fp-desc">${escHtml(f.description)}</div>
              <div class="vr-fp-src">${escHtml(expText)}</div>
            </div>
            ${f.equipped || f.unlocked ? `<div class="vr-fp-act">
              ${f.equipped
                ? `<button type="button" class="vr-fp-btn" data-vr-equip-frame="" ${fState.busy ? 'disabled' : ''}>卸下</button>`
                : `<button type="button" class="vr-fp-btn vr-fp-btn--primary" data-vr-equip-frame="${escHtml(f.id)}" ${fState.busy ? 'disabled' : ''}>佩戴</button>`}
            </div>` : ''}
          </div>
        `;
      }).join('');

      root.innerHTML = `
        <div class="vr-fp-head">
          <div>
            <strong>头像光环边框</strong>
            <span class="vr-fp-sub">点击头像放大试戴，解锁后可佩戴。</span>
          </div>
          ${fState.equippedFrameId ? `<button type="button" class="vr-fp-btn" data-vr-equip-frame="" ${fState.busy ? 'disabled' : ''}>卸下当前光环</button>` : ''}
        </div>
        ${fState.status ? `<div class="vr-fp-status vr-fp-status--${escHtml(fState.statusKind)}">${escHtml(fState.status)}</div>` : ''}
        <div class="vr-fp-grid">${cards}</div>
      `;
    }

    async function loadFrames() {
      fState.loading = true;
      renderFrames();
      try {
        const res = await apiJson('/api/player-profile/avatar/frames', { method: 'GET' });
        fState.equippedFrameId = res.equippedFrameId || null;
        fState.frames = Array.isArray(res.frames) ? res.frames : [];
      } catch (err) {
        fState.statusKind = 'error';
        fState.status = err instanceof Error ? err.message : '加载头像光环失败';
      } finally {
        fState.loading = false;
        renderFrames();
      }
    }

    root.addEventListener('click', async (ev) => {
      const btn = ev.target instanceof Element ? ev.target.closest('[data-vr-equip-frame]') : null;
      if (!btn || fState.busy) return;
      const targetId = btn.getAttribute('data-vr-equip-frame') || null;
      fState.busy = true;
      fState.status = null;
      renderFrames();
      try {
        const res = await apiJson('/api/player-profile/avatar/frame', {
          method: 'PUT',
          body: JSON.stringify({ frameId: targetId }),
        });
        fState.equippedFrameId = res.equippedFrameId || null;
        fState.frames = Array.isArray(res.frames) ? res.frames : fState.frames;
        if (typeof window.__REELAX_SYNC_AVATAR_IDENTITY__ === 'function' && res.identity) {
          try { window.__REELAX_SYNC_AVATAR_IDENTITY__(res); } catch {}
        }
        fState.statusKind = 'success';
        fState.status = targetId ? '头像光环边框已更新并全局生效！' : '已卸下头像光环边框。';
      } catch (err) {
        fState.statusKind = 'error';
        fState.status = err instanceof Error ? err.message : '切换失败，请重试。';
      } finally {
        fState.busy = false;
        renderFrames();
      }
    });

    void loadFrames();
    return root;
  }

  let mountScheduled = false;

  function ensureMounted() {
    mountScheduled = false;
    const titleEl = document.getElementById('avatar-editor-title');
    if (!titleEl) return;
    const section = titleEl.closest('section.profile-editor-section');
    if (!section) return;
    if (section.querySelector(`#${PANEL_ID}`)) {
      if (!section.querySelector(`#${FRAME_PANEL_ID}`)) {
        const existingPanel = section.querySelector(`#${PANEL_ID}`);
        existingPanel.insertAdjacentElement('afterend', createFramePanel());
      }
      return;
    }

    injectStyles();
    const panel = createPanel();
    const framePanel = createFramePanel();
    const heading = section.querySelector('.profile-editor-section-heading');
    if (heading && heading.parentNode === section) {
      heading.insertAdjacentElement('afterend', panel);
      panel.insertAdjacentElement('afterend', framePanel);
    } else {
      section.insertBefore(framePanel, section.firstChild);
      section.insertBefore(panel, framePanel);
    }

    // When user saves a built-in avatar in the same section, refresh our active badge cleanly
    const actions = section.querySelector('.profile-editor-actions');
    if (actions && !actions.dataset.rcaHooked) {
      actions.dataset.rcaHooked = '1';
      actions.addEventListener('click', () => {
        window.setTimeout(() => {
          const p = document.getElementById(PANEL_ID);
          if (p) p.dispatchEvent(new CustomEvent('reelax:sync-refresh'));
        }, 450);
      });
    }
  }

  function scheduleMount() {
    if (mountScheduled) return;
    mountScheduled = true;
    window.requestAnimationFrame(ensureMounted);
  }

  const observer = new MutationObserver((mutations) => {
    for (const m of mutations) {
      if (m.target instanceof Element && (m.target.closest(`#${PANEL_ID}`) || m.target.closest(`#${FRAME_PANEL_ID}`))) {
        continue;
      }
      if (document.getElementById('avatar-editor-title') && (!document.getElementById(PANEL_ID) || !document.getElementById(FRAME_PANEL_ID))) {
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
