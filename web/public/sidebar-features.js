(function () {
  if (window.__REELAX_SIDEBAR__) return;

  const entries = new Map();
  const listeners = new Set();
  const routeListeners = new Set();
  let revision = 0;
  let current;
  let client;
  let navigate;
  let shellApplyBiome;
  let shellRequest;
  let lastRouteKey = '';
  const path = id => '/explore/' + id;
  const subscribe = fn => {
    listeners.add(fn);
    return () => listeners.delete(fn);
  };
  function refresh() {
    revision++;
    listeners.forEach(fn => fn());
  }
  function notifyRoute(loc) {
    const key = `${loc.pathname}${loc.search}`;
    if (key === lastRouteKey) return;
    lastRouteKey = key;
    routeListeners.forEach(fn => {
      try { fn(loc); } catch {}
    });
  }

  // Use the same React instance, router and query cache as the player shell.
  function connect(React, NavLink, useNavigate, useLocation, useQueryClient, applyBiome, request) {
    const h = React.createElement;
    shellApplyBiome = applyBiome;
    shellRequest = request;
    function Group({ group, close }) {
      React.useSyncExternalStore(subscribe, () => revision);
      const go = useNavigate();
      const loc = useLocation();
      const cache = useQueryClient();
      React.useEffect(() => {
        navigate = go;
        client = cache;
        for (const item of entries.values()) {
          if (item.group === group) item.onSidebarReady?.();
        }
      }, [go, cache, group]);
      React.useEffect(() => {
        if (group === 'explore') notifyRoute(loc);
      }, [loc.pathname, loc.search, group]);
      const items = [...entries.values()].filter(it => it.group === group && !it.hidden)
        .sort((a, b) => a.order - b.order);
      if (!items.length) return null;
      const links = items.map(item => {
        const isPage = group === 'explore';
        const props = {
          key: item.id,
          'data-reelax-nav': item.id,
          title: item.title || item.label,
          'aria-label': [item.label, item.dotLabel || item.badge].filter(Boolean).join('，'),
          className: 'nav-item' + (!isPage && item.active ? ' active' : '') + (item.muted ? ' is-muted' : ''),
          onClick: () => { close(); if (!isPage) item.onClick(); },
        };
        if (isPage) props.to = path(item.id) + (item.startSearch?.() || '');
        else props.type = 'button';
        return h(isPage ? NavLink : 'button', props,
          h('span', { className: 'feature-icon', dangerouslySetInnerHTML: { __html: item.iconSvg } }),
          h('span', { className: 'nav-label' }, item.label),
          (item.badge || item.dot) && h('span', { className: 'feature-indicator' },
            item.badge && h('small', null, item.badge),
            item.dot && h('span', { className: 'notification-dot' },
              h('span', { className: 'sr-only' }, item.dotLabel || '有待领取内容'))));
      });
      return group === 'social' ? links : h('div', { className: 'nav-group', id: 'reelax-nav-group-explore' },
        h('span', { className: 'nav-group-title' }, '探索与生态'), links);
    }

    function Page({ item }) {
      const ref = React.useRef(null);
      const { search } = useLocation();
      const go = useNavigate();
      const cache = useQueryClient();
      React.useLayoutEffect(() => {
        current = { item, root: ref.current, go, cache, applyBiome, request };
        return () => {
          current.dialog?.close();
          current = null;
          item.onHide();
        };
      }, [item, go, cache]);
      React.useLayoutEffect(() => {
        const params = new URLSearchParams(search);
        current.dialog?.close();
        const scroll = ref.current.closest('.page-scroll');
        if (scroll) scroll.scrollTop = 0;
        item.onShow(params);
      }, [item, search, go, cache]);
      return h('div', { className: 'explore-page', ref, 'data-explore': item.id });
    }

    return {
      Group,
      routes: Route => [...entries.values()].filter(item => item.group === 'explore')
        .map(item => h(Route, { key: item.id, path: path(item.id), element: h(Page, { key: item.id, item }) })),
    };
  }

  function escape(value) {
    return String(value ?? '').replaceAll('&', '&amp;').replaceAll('<', '&lt;')
      .replaceAll('>', '&gt;').replaceAll('"', '&quot;');
  }

  function open(id, tab, extra = {}, replace = false) {
    const params = new URLSearchParams({ ...entries.get(id)?.context?.(), ...extra });
    if (tab) params.set('tab', tab);
    const url = path(id) + (params.size ? '?' + params : '');
    if (location.pathname + location.search !== url) (current?.go || navigate)?.(url, { replace });
  }

  // Feature data is refreshed independently of the router. Keep keyboard focus
  // and unsaved text when replacing the current panel after a request.
  function render(id, { subtitle, meta = '', active, tabs = [], body, error, retry, state }) {
    if (current?.item.id !== id) return;
    const { root, item } = current;
    const field = document.activeElement;
    const tab = field?.dataset.exploreTab;
    const search = field?.type === 'search' && root.contains(field);
    const controls = 'button, input, select';
    const focused = root.contains(field) ? [...root.querySelectorAll(controls)].indexOf(field) : -1;
    const start = field?.selectionStart;
    const end = field?.selectionEnd;
    const failure = state?.failures?.[state.activeTab];
    if (!error && failure) ({ error, retry } = failure);
    if (error && (!state?.overview || failure)) body = '';
    const nav = tabs.map(([key, label, count]) => `
      <button type="button" role="tab" aria-selected="${key === active}" data-explore-tab="${key}">
        ${escape(label)}${count > 0 ? `<small>${escape(count)}</small>` : ''}
      </button>`).join('');
    root.innerHTML = `
      <header class="shop-page-heading" style="--scene: url(/illustrations/explore/${id}.webp)">
        <div>${item.iconSvg}<span><h1>${item.label}</h1><p>${subtitle}</p></span></div>
        ${meta ? `<strong>${meta}</strong>` : ''}
      </header>
      ${nav ? `<nav class="shop-tabs" role="tablist" aria-label="${item.label}分区">${nav}</nav>` : ''}
      ${error ? `<div role="alert" class="explore-error">${escape(error)}<button type="button" class="secondary-button">重试</button></div>` : ''}
      ${state?.toast ? `<div class="explore-status" role="${state.toastKind === 'error' ? 'alert' : 'status'}">${escape(state.toast)}</div>` : ''}
      <div class="explore-content" ${nav ? 'role="tabpanel"' : ''}>${body}</div>`;
    root.querySelector('.explore-error button')?.addEventListener('click', retry);
    const buttons = [...root.querySelectorAll('[data-explore-tab]')];
    buttons.forEach((button, i) => {
      button.onclick = () => {
        if (button.dataset.exploreTab !== (state?.activeTab || active)) open(id, button.dataset.exploreTab);
      };
      button.onkeydown = ev => {
        if (!['ArrowLeft', 'ArrowRight'].includes(ev.key)) return;
        ev.preventDefault();
        const next = buttons[(i + (ev.key === 'ArrowRight' ? 1 : -1) + buttons.length) % buttons.length];
        next.focus();
        next.click();
      };
    });
    const next = tab ? buttons.find(btn => btn.dataset.exploreTab === tab)
      : search ? root.querySelector('input[type=search]') : root.querySelectorAll(controls)[focused];
    if (next && (tab || search || next.outerHTML === field.outerHTML)) {
      if (search) next.value = field.value;
      next.focus({ preventScroll: true });
      if (start != null) next.setSelectionRange(start, end);
    }
    return root;
  }

  // Only the most recent filter request may replace the displayed results.
  async function loadSection(state, tab, key, getData, renderPage) {
    state.requests ??= {};
    state.failures ??= {};
    const token = Symbol();
    state.requests[tab] = token;
    delete state.failures[tab];
    state[key + 'Loading'] = true;
    renderPage();
    try {
      const data = await getData();
      if (state.requests[tab] === token) state[key] = data;
    } catch (err) {
      if (state.requests[tab] === token) {
        state.failures[tab] = {
          error: err.message || '加载失败，请稍后重试',
          retry: () => loadSection(state, tab, key, getData, renderPage),
        };
      }
    } finally {
      if (state.requests[tab] === token) {
        state[key + 'Loading'] = false;
        if (state.activeTab === tab) renderPage();
      }
    }
  }

  function confirmAction(title, description) {
    const page = current;
    if (!page || page.dialog) return Promise.resolve(false);
    const dialog = document.createElement('dialog');
    dialog.className = 'explore-confirm';
    dialog.setAttribute('aria-labelledby', 'explore-confirm-title');
    dialog.innerHTML = `<form method="dialog">
      <h2 id="explore-confirm-title">${escape(title)}</h2>
      <p>${escape(description)}</p>
      <footer><button class="secondary-button" value="cancel" autofocus>取消</button>
        <button class="primary-button" value="confirm">确认${escape(title)}</button></footer>
    </form>`;
    document.body.append(dialog);
    page.dialog = dialog;
    return new Promise(resolve => {
      dialog.onclose = () => {
        page.dialog = null;
        dialog.remove();
        resolve(current === page && dialog.returnValue === 'confirm');
      };
      dialog.showModal();
    });
  }

  window.__REELAX_SIDEBAR__ = {
    connect, open, render, refresh, loadSection, confirmAction,
    go(url, opts = {}) {
      (current?.go || navigate)?.(url, opts);
    },
    onRouteChange(fn) {
      routeListeners.add(fn);
      return () => routeListeners.delete(fn);
    },
    register(config) {
      entries.set(config.id, config);
      refresh();
    },
    update(id, patch) {
      const item = entries.get(id);
      if (!item || !Object.keys(patch).some(k => item[k] !== patch[k])) return;
      Object.assign(item, patch);
      refresh();
    },
    refreshPlayer() {
      for (const key of ['session', 'fishing']) client?.invalidateQueries({ queryKey: [key] });
    },
    async travel(biomeId) {
      const req = current?.request || shellRequest;
      const apply = current?.applyBiome || shellApplyBiome;
      const cache = current?.cache || client;
      const go = current?.go || navigate;
      if (!req) throw new Error('暂无法切换海域');
      const data = await req('/api/player/current-biome', { method: 'PUT', body: { biomeId } });
      if (cache && cache.getQueryData(['session'])?.player.id !== data.player.id) return;
      if (apply && cache) apply(cache, data);
      if (cache) {
        for (const key of ['biomes', 'weather', 'baits', 'fishing']) {
          cache.invalidateQueries({ queryKey: [key] });
        }
      }
      go?.('/fishing');
    },
  };
})();
