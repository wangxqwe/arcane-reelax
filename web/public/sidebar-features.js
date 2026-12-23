(function () {
  if (window.__REELAX_SIDEBAR__) return;

  const STYLE_ID = 'reelax-sidebar-features-style';
  const EXPLORE_GROUP_ID = 'reelax-nav-group-explore';
  const entries = new Map(); // id -> config
  let renderScheduled = false;
  let mountedNavEl = null;

  function esc(str) {
    return String(str ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function ensureStyle() {
    if (document.getElementById(STYLE_ID)) return;
    const style = document.createElement('style');
    style.id = STYLE_ID;
    style.textContent = `
      .reelax-nav-trailing {
        display: inline-flex;
        align-items: center;
        gap: 6px;
        flex-shrink: 0;
      }
      .reelax-nav-trailing small {
        font-size: 11px;
        font-weight: 600;
        color: var(--muted);
        white-space: nowrap;
      }
      .nav-item.active .reelax-nav-trailing small {
        color: rgba(255, 255, 255, 0.9);
      }
      @media (max-width: 960px) {
        .reelax-nav-trailing {
          gap: 4px;
        }
        .reelax-nav-trailing small {
          font-size: 10px;
        }
      }
    `;
    (document.head || document.documentElement).appendChild(style);
  }

  function closeMobileDrawer() {
    if (document.querySelector('.app-shell[data-nav-open="true"]')) {
      const backdrop = document.querySelector('button.nav-backdrop');
      if (backdrop instanceof HTMLElement) backdrop.click();
    }
  }

  function findGroupByTitle(nav, titleText) {
    const groups = nav.querySelectorAll(':scope > .nav-group');
    for (const g of groups) {
      const title = g.querySelector(':scope > .nav-group-title');
      if (title && title.textContent && title.textContent.trim() === titleText) {
        return g;
      }
    }
    return null;
  }

  function ensureExploreGroup(nav) {
    let group = document.getElementById(EXPLORE_GROUP_ID);
    if (group && group.parentElement === nav) return group;
    if (group) group.remove();
    group = document.createElement('div');
    group.id = EXPLORE_GROUP_ID;
    group.className = 'nav-group';
    group.setAttribute('data-reelax-sidebar', '1');
    group.innerHTML = '<span class="nav-group-title">探索与生态</span>';
    const growthGroup = findGroupByTitle(nav, '钓鱼与成长');
    if (growthGroup && growthGroup.parentElement === nav) {
      growthGroup.insertAdjacentElement('afterend', group);
    } else {
      nav.prepend(group);
    }
    return group;
  }

  function buildButton(item) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'nav-item' + (item.active ? ' active' : '');
    btn.setAttribute('data-reelax-sidebar', '1');
    btn.setAttribute('data-reelax-nav', item.id);
    const titleStr = item.title || (item.dotLabel ? `${item.label}，${item.dotLabel}` : item.badge ? `${item.label}，${item.badge}` : item.label);
    btn.setAttribute('title', titleStr);
    btn.setAttribute('aria-label', titleStr);
    if (item.active) btn.setAttribute('aria-current', 'page');

    const trailingHtml = (item.badge || item.dot)
      ? `<span class="reelax-nav-trailing">${item.badge ? `<small>${esc(item.badge)}</small>` : ''}${item.dot ? `<span class="notification-dot"><span class="sr-only">${esc(item.dotLabel || '有待处理内容')}</span></span>` : ''}</span>`
      : '';

    btn.innerHTML = `${item.iconSvg || ''}<span class="nav-label">${esc(item.label)}</span>${trailingHtml}`;
    btn.addEventListener('click', (ev) => {
      ev.preventDefault();
      closeMobileDrawer();
      try {
        if (typeof item.onClick === 'function') item.onClick();
      } catch (err) {
        console.error('[sidebar-features] click error:', item.id, err);
      }
    });
    return btn;
  }

  function renderAll() {
    renderScheduled = false;
    const nav = document.querySelector('nav.primary-nav');
    if (!nav) return;
    ensureStyle();

    const exploreItems = [];
    const socialItems = [];
    for (const item of entries.values()) {
      if (item.hidden) continue;
      if (item.group === 'social') socialItems.push(item);
      else exploreItems.push(item);
    }
    exploreItems.sort((a, b) => (a.order ?? 100) - (b.order ?? 100));
    socialItems.sort((a, b) => (a.order ?? 100) - (b.order ?? 100));

    // 1. Render dedicated "探索与生态" group
    const existingExplore = document.getElementById(EXPLORE_GROUP_ID);
    if (exploreItems.length > 0) {
      const group = ensureExploreGroup(nav);
      group.querySelectorAll(':scope > button[data-reelax-nav]').forEach((el) => el.remove());
      for (const item of exploreItems) {
        group.appendChild(buildButton(item));
      }
    } else if (existingExplore) {
      existingExplore.remove();
    }

    // 2. Render injected items in native "社交与活动" group
    const socialGroup = findGroupByTitle(nav, '社交与活动');
    if (socialGroup) {
      socialGroup.querySelectorAll(':scope > button[data-reelax-nav]').forEach((el) => el.remove());
      const eventsLink = socialGroup.querySelector('a.nav-item[href="/events"]');
      let anchor = eventsLink;
      for (const item of socialItems) {
        const btn = buildButton(item);
        if (anchor && anchor.parentElement === socialGroup) {
          anchor.insertAdjacentElement('afterend', btn);
          anchor = btn;
        } else {
          socialGroup.appendChild(btn);
        }
      }
    }

    if (nav !== mountedNavEl) {
      mountedNavEl = nav;
      for (const item of entries.values()) {
        if (typeof item.onSidebarReady === 'function') {
          try { item.onSidebarReady(); } catch {}
        }
      }
    }
  }

  function scheduleRender() {
    if (renderScheduled) return;
    renderScheduled = true;
    window.requestAnimationFrame(renderAll);
  }

  window.__REELAX_SIDEBAR__ = {
    register(config) {
      if (!config || !config.id) return;
      entries.set(config.id, {
        group: 'explore',
        order: 100,
        hidden: false,
        active: false,
        badge: '',
        dot: false,
        dotLabel: '',
        ...config,
      });
      scheduleRender();
    },
    update(id, patch) {
      const cur = entries.get(id);
      if (!cur || !patch) return;
      let changed = false;
      for (const [k, v] of Object.entries(patch)) {
        if (cur[k] !== v) {
          cur[k] = v;
          changed = true;
        }
      }
      if (changed) scheduleRender();
    },
    closeMobileDrawer,
    refresh: scheduleRender,
  };

  const observer = new MutationObserver((mutations) => {
    for (const m of mutations) {
      if (m.target instanceof Element && m.target.closest('[data-reelax-sidebar="1"]')) {
        continue;
      }
      const nav = document.querySelector('nav.primary-nav');
      if (!nav) continue;
      const needExplore = [...entries.values()].some((it) => !it.hidden && it.group !== 'social')
        && !document.getElementById(EXPLORE_GROUP_ID);
      const needSocial = [...entries.values()].some((it) => !it.hidden && it.group === 'social')
        && !nav.querySelector('button[data-reelax-nav="christmas-event"]');
      if (needExplore || needSocial || nav !== mountedNavEl) {
        scheduleRender();
        return;
      }
    }
  });

  function startObserver() {
    if (!document.body) return;
    observer.observe(document.body, { childList: true, subtree: true });
    scheduleRender();
  }

  if (document.body) startObserver();
  else document.addEventListener('DOMContentLoaded', startObserver);
})();
