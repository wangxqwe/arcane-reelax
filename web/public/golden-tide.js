(() => {
  const TAB_ATTR = 'data-golden-tide-tab';
  const ROOT_ID = 'golden-tide-root';
  const PILL_ID = 'golden-tide-floating-pill';

  let stateData = null;
  let selectedBiomeId = '';
  let inputAmount = '500000';
  let statusMsg = null; // { ok: boolean, text: string }
  let busy = false;
  let isActiveView = false;
  let chargingTab = 'leaderboard'; // 'leaderboard' | 'logs'
  const activeTabByRound = {}; // { [roundId]: 'rewards' | 'contribs' }
  const expandedHistoryIds = new Set();
  const historyTabById = {}; // { [historyId]: 'rewards' | 'contribs' }

  const fmt = (n) => Number(n || 0).toLocaleString('zh-CN');
  const fmtTime = (iso) => (iso ? new Date(iso).toLocaleTimeString('zh-CN') : '—');
  const fmtDateTime = (iso) => (iso ? new Date(iso).toLocaleString('zh-CN') : '—');
  const fmtCountdown = (iso) => {
    if (!iso) return '--:--';
    const ms = Math.max(0, Date.parse(iso) - Date.now());
    const sec = Math.floor(ms / 1000);
    const m = Math.floor(sec / 60);
    const s = sec % 60;
    return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  };

  async function fetchOverview() {
    try {
      const res = await fetch('/api/events/golden-tide', {
        credentials: 'same-origin',
        cache: 'no-store',
        headers: { Accept: 'application/json' },
      });
      if (!res.ok) return null;
      const data = await res.json();
      stateData = data;
      if (!selectedBiomeId) {
        const charging = data.chargingRounds?.[0]?.biomeId;
        selectedBiomeId = charging || data.player?.currentBiomeId || data.biomes?.[0]?.id || 'b_001';
      }
      renderFloatingPill();
      if (isActiveView) renderPanel();
      return data;
    } catch {
      return null;
    }
  }

  async function submitContribute(amount) {
    if (busy || !selectedBiomeId) return;
    busy = true;
    statusMsg = null;
    renderPanel();
    try {
      const res = await fetch('/api/events/golden-tide/contribute', {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({ biomeId: selectedBiomeId, amount: Number(amount) }),
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) {
        statusMsg = { ok: false, text: body?.message || body?.error || '撒金失败，请重试。' };
      } else {
        if (body.overview) {
          stateData = { ...body.overview, player: { ...(stateData?.player || {}), gold: body.goldAfter } };
        }
        const myGold = Number(body.round?.contributors?.[stateData?.player?.id]?.gold ?? 0)
          || Number((body.overview?.chargingRounds || []).find((r) => r.biomeId === selectedBiomeId)?.myContributionGold ?? 0);
        statusMsg = {
          ok: true,
          text: body.erupted
            ? `千金引潮已在该地图引爆！快前往【${body.round?.biomeName || selectedBiomeId}】钓鱼抢限量大奖！`
            : myGold >= 1_000_000
              ? `已成功撒金打窝 ${fmt(amount)} 金币（本场累计 ${fmt(myGold)} 金币），你已获得本场鱼潮抢钓资格！`
              : `已成功撒金打窝 ${fmt(amount)} 金币（本场累计 ${fmt(myGold)} 金币），累计满 100 万金币即可获得本场鱼潮抢钓资格！`,
        };
      }
    } catch (e) {
      statusMsg = { ok: false, text: '网络异常，请稍后再试。' };
    } finally {
      busy = false;
      renderFloatingPill();
      renderPanel();
    }
  }

  function renderFloatingPill() {
    let pill = document.getElementById(PILL_ID);
    const active = stateData?.activeTides || [];
    const onGoldenTidePage = window.location.pathname.startsWith('/events') && isActiveView;
    if (!active.length || onGoldenTidePage) {
      if (pill) pill.remove();
      return;
    }
    const first = active[0];
    if (!pill) {
      pill = document.createElement('button');
      pill.id = PILL_ID;
      pill.type = 'button';
      pill.className = 'gt-floating-pill';
      pill.addEventListener('click', () => {
        if (window.location.pathname.startsWith('/events')) {
          openGoldenTideTab();
        } else {
          window.location.href = '/events?event=golden-tide';
        }
      });
      document.body.appendChild(pill);
    }
    pill.textContent = `千金引潮进行中：【${first.biomeName}】剩余 ${first.remainingTotal}/${first.initialTotal} · ${fmtCountdown(first.endsAt)} · 查看`;
  }

  function escapeHtml(s) {
    return String(s ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function renderRewardRecordsHtml(claims, guaranteedPayouts) {
    const cList = Array.isArray(claims) ? claims : [];
    const gList = Array.isArray(guaranteedPayouts) ? guaranteedPayouts : [];
    const claimsHtml = cList.length
      ? `<div class="gt-claims-list">
          ${cList.map((c) => `
            <div class="gt-claim-row">
              <span><b>${escapeHtml(c.nickname)}</b> <span class="gt-muted">#${c.publicId}</span> 抢钓获得 <b>${escapeHtml(c.rewardLabel)}</b></span>
              <span class="gt-muted">${fmtTime(c.claimedAt)}</span>
            </div>
          `).join('')}
        </div>`
      : '<p class="gt-muted" style="margin:4px 0 8px">暂无限量池抢钓获奖记录</p>';

    const payoutsHtml = gList.length
      ? `<div style="overflow-x:auto">
          <table class="gt-table">
            <thead><tr><th>排名</th><th>玩家</th><th>累计撒金</th><th>保底奖励</th></tr></thead>
            <tbody>
              ${gList.map((p) => `
                <tr>
                  <td>#${p.rank}</td>
                  <td>${escapeHtml(p.nickname)} <span class="gt-muted">#${p.publicId}</span></td>
                  <td style="font-family:monospace">${fmt(p.gold)}</td>
                  <td class="gt-muted">${escapeHtml(String(p.summary || '').replace(/首席窝主：/g, '第1名：'))}</td>
                </tr>
              `).join('')}
            </tbody>
          </table>
        </div>`
      : '<p class="gt-muted" style="margin:4px 0">暂无保底发放记录</p>';

    return `
      <div class="gt-detail-title">限量池抢钓获奖（${cList.length}）</div>
      ${claimsHtml}
      <div class="gt-detail-title" style="margin-top:12px">引潮爆发保底发放（${gList.length}）</div>
      ${payoutsHtml}
    `;
  }

  function renderContributionRecordsHtml(logs, contributors) {
    const lList = Array.isArray(logs) ? logs : [];
    const cList = Array.isArray(contributors) ? contributors : [];
    const logsHtml = lList.length
      ? `<div class="gt-claims-list">
          ${lList.map((l) => `
            <div class="gt-claim-row">
              <span><b>${escapeHtml(l.nickname)}</b> <span class="gt-muted">#${l.publicId}</span> 撒金 <b style="font-family:monospace">${fmt(l.amount)}</b> 金币</span>
              <span class="gt-muted">${fmtDateTime(l.createdAt)}</span>
            </div>
          `).join('')}
        </div>`
      : '<p class="gt-muted" style="margin:4px 0">暂无逐笔撒金流水记录</p>';

    const summaryHtml = cList.length
      ? `<div style="overflow-x:auto;margin-top:8px">
          <table class="gt-table">
            <thead><tr><th>排名</th><th>玩家</th><th>累计撒金</th></tr></thead>
            <tbody>
              ${cList.map((c, idx) => `
                <tr>
                  <td>#${c.rank || idx + 1}</td>
                  <td>${escapeHtml(c.nickname)} <span class="gt-muted">#${c.publicId}</span></td>
                  <td style="font-family:monospace">${fmt(c.gold)}</td>
                </tr>
              `).join('')}
            </tbody>
          </table>
        </div>`
      : '';

    return `
      <div class="gt-detail-title">逐笔撒金记录（${lList.length} 笔）</div>
      ${logsHtml}
      ${summaryHtml ? `<div class="gt-detail-title" style="margin-top:12px">本轮撒金汇总榜（${cList.length} 人）</div>${summaryHtml}` : ''}
    `;
  }

  function renderPanel() {
    const root = document.getElementById(ROOT_ID);
    if (!root) return;
    if (!stateData) {
      root.innerHTML = '<div class="gt-card"><p class="gt-muted">正在读取千金引潮数据…</p></div>';
      return;
    }

    const cfg = stateData.config || {};
    const player = stateData.player || { gold: 0, currentBiomeId: 'b_001' };
    const activeTides = stateData.activeTides || [];
    const chargingRounds = stateData.chargingRounds || [];
    const biomes = stateData.biomes || [];
    const history = stateData.history || [];

    const chargingMap = new Map(chargingRounds.map((r) => [r.biomeId, r]));
    const activeMap = new Map(activeTides.map((r) => [r.biomeId, r]));
    const curCharging = chargingMap.get(selectedBiomeId) || null;
    const curProgress = curCharging?.progressGold || 0;
    const curTarget = curCharging?.targetGold || cfg.targetGold || 80_000_000;
    const curPct = Math.min(100, Math.round((curProgress / Math.max(1, curTarget)) * 1000) / 10);
    const remainingToTrigger = Math.max(0, curTarget - curProgress);
    const curBiomeObj = biomes.find((b) => b.id === selectedBiomeId);
    const curBiomeName = curBiomeObj?.name || selectedBiomeId;
    const isSelectedActive = activeMap.has(selectedBiomeId);

    const hasAnyActiveTide = activeTides.length > 0;
    const blockingActive = activeTides[0] || null;

    const activeHtml = activeTides.map((t) => {
      const tab = activeTabByRound[t.id] || 'rewards';
      const rewardCount = (t.claims?.length || 0) + (t.guaranteedPayouts?.length || 0);
      const contribCount = (t.contributionLogs?.length || 0) || (t.leaderboard?.length || 0);
      return `
      <section class="gt-card gt-card-active">
        <div class="gt-head">
          <div>
            <span class="gt-badge">千金引潮进行中</span>
            <h2 style="margin-top:6px">【${escapeHtml(t.biomeName)}】限量鱼群抢钓</h2>
          </div>
          <div style="text-align:right">
            <div class="gt-badge">${t.isEligible ? '已获本场抢钓资格' : '未参与本场撒金'}</div>
            <div class="gt-muted" style="margin-top:4px">剩余时间 <b style="font-family:monospace" data-gt-countdown="${escapeHtml(t.endsAt || '')}">${fmtCountdown(t.endsAt)}</b> · 剩余限量 <b>${t.remainingTotal}/${t.initialTotal}</b></div>
          </div>
        </div>
        <div class="gt-pool-grid">
          <div class="gt-pool-item"><small>当前地图奥秘鱼</small><strong>${t.remainingPool.arcaneFish} / ${t.initialPool.arcaneFish}</strong></div>
          <div class="gt-pool-item"><small>当前地图奇异鱼</small><strong>${t.remainingPool.exoticFish} / ${t.initialPool.exoticFish}</strong></div>
          <div class="gt-pool-item"><small>奥秘指引</small><strong>${t.remainingPool.arcaneGuidance} / ${t.initialPool.arcaneGuidance}</strong></div>
          <div class="gt-pool-item"><small>奥术宝箱</small><strong>${t.remainingPool.arcaneChest} / ${t.initialPool.arcaneChest}</strong></div>
          <div class="gt-pool-item"><small>遗物碎片礼盒</small><strong>${t.remainingPool.giftBox} / ${t.initialPool.giftBox}</strong></div>
        </div>
        ${t.isEligible ? `<p class="gt-muted">你已为本场撒金 <b>${fmt(t.myContributionGold)}</b> 金币，请立刻前往 <b>${escapeHtml(t.biomeName)}</b> 钓鱼，每杆均有概率直接从限量池抢钓大奖！</p>` : `<p class="gt-muted">本场仅限在蓄能阶段累计撒金满 100 万金币的玩家抢钓限量池，本轮结束后将开放下一轮撒金打窝。</p>`}
        <div class="gt-subtabs">
          <button type="button" class="gt-subtab ${tab === 'rewards' ? 'is-active' : ''}" data-active-tab="${escapeHtml(t.id)}" data-tab="rewards">本轮获奖记录（${rewardCount}）</button>
          <button type="button" class="gt-subtab ${tab === 'contribs' ? 'is-active' : ''}" data-active-tab="${escapeHtml(t.id)}" data-tab="contribs">本轮撒金记录（${contribCount}）</button>
        </div>
        <div class="gt-detail-box">
          ${tab === 'rewards'
            ? renderRewardRecordsHtml(t.claims, t.guaranteedPayouts)
            : renderContributionRecordsHtml(t.contributionLogs, t.leaderboard)}
        </div>
      </section>
    `;
    }).join('');

    const biomeOptionsHtml = biomes.map((b) => {
      const ch = chargingMap.get(b.id);
      const act = activeMap.get(b.id);
      const suffix = act ? '（引潮进行中）' : ch ? `（已蓄 ${fmt(ch.progressGold)} / ${fmt(ch.targetGold)}）` : '';
      return `<option value="${escapeHtml(b.id)}" ${b.id === selectedBiomeId ? 'selected' : ''}>${escapeHtml(b.name)}${suffix}</option>`;
    }).join('');

    const lbRows = curCharging?.leaderboard?.length
      ? curCharging.leaderboard.map((row) => `
          <tr>
            <td>#${row.rank}</td>
            <td>${escapeHtml(row.nickname)} <span class="gt-muted">#${row.publicId}</span>${row.isMe ? ' <span class="gt-badge gt-badge-ok">我</span>' : ''}</td>
            <td style="font-family:monospace">${fmt(row.gold)}</td>
            <td class="gt-muted">${row.rank === 1 ? '第1名：灯塔抽奖机会×3（可累计） + 炉岩碳×20' : row.rank <= 3 ? '前3名：奥术宝箱×1 + 炉岩碳×10' : row.gold >= 3_000_000 ? '满300万保底：遗物×300 + 碎片×50' : row.gold >= 1_000_000 ? '已获抢钓资格' : `差 ${fmt(1_000_000 - row.gold)} 获抢钓资格`}</td>
          </tr>
        `).join('')
      : '<tr><td colspan="4" class="gt-muted" style="text-align:center;padding:16px">该地图尚未有人撒金打窝，成为第一位引潮人吧！</td></tr>';

    const chargingLogs = curCharging?.contributionLogs || [];
    const chargingLogRows = chargingLogs.length
      ? chargingLogs.map((l) => `
          <tr>
            <td>${escapeHtml(l.nickname)} <span class="gt-muted">#${l.publicId}</span></td>
            <td style="font-family:monospace">${fmt(l.amount)}</td>
            <td class="gt-muted">${fmtDateTime(l.createdAt)}</td>
          </tr>
        `).join('')
      : '<tr><td colspan="3" class="gt-muted" style="text-align:center;padding:16px">该地图暂无撒金记录</td></tr>';

    const histRows = history.length
      ? history.slice(0, 20).map((h) => {
          const isOpen = expandedHistoryIds.has(h.id);
          const hTab = historyTabById[h.id] || 'rewards';
          const hRewardCount = (h.claims?.length || 0) + (h.guaranteedPayouts?.length || 0);
          const hContribCount = (h.contributionLogs?.length || 0) || (h.contributors?.length || 0);
          return `
            <tr>
              <td><b>${escapeHtml(h.biomeName)}</b></td>
              <td>${h.topContributor ? `${escapeHtml(h.topContributor.nickname)} (#${h.topContributor.publicId})` : '—'}</td>
              <td style="font-family:monospace">${fmt(h.totalGold)}</td>
              <td style="font-family:monospace">${h.claimedCount} / ${h.totalPoolCount}</td>
              <td class="gt-muted">${fmtDateTime(h.endedAt)}</td>
              <td><button type="button" class="secondary-button gt-btn-xs" data-hist-toggle="${escapeHtml(h.id)}">${isOpen ? '收起' : '查看记录'}</button></td>
            </tr>
            ${isOpen ? `
              <tr>
                <td colspan="6" style="padding:8px 4px 12px">
                  <div class="gt-detail-box">
                    <div class="gt-subtabs" style="margin-top:0">
                      <button type="button" class="gt-subtab ${hTab === 'rewards' ? 'is-active' : ''}" data-hist-tab="${escapeHtml(h.id)}" data-tab="rewards">本轮获奖记录（${hRewardCount}）</button>
                      <button type="button" class="gt-subtab ${hTab === 'contribs' ? 'is-active' : ''}" data-hist-tab="${escapeHtml(h.id)}" data-tab="contribs">本轮撒金记录（${hContribCount}）</button>
                    </div>
                    ${hTab === 'rewards'
                      ? renderRewardRecordsHtml(h.claims, h.guaranteedPayouts)
                      : renderContributionRecordsHtml(h.contributionLogs, h.contributors)}
                  </div>
                </td>
              </tr>
            ` : ''}
          `;
        }).join('')
      : '<tr><td colspan="6" class="gt-muted" style="text-align:center;padding:16px">暂无历史引潮记录</td></tr>';

    root.innerHTML = `
      <header class="page-heading events-heading" style="margin-bottom:0">
        <div>
          <h1>千金引潮</h1>
          <p>全服真实玩家向心仪地图撒金打窝，蓄满 ${fmt(cfg.targetGold || 80_000_000)} 金币立刻引爆 ${cfg.durationMinutes || 15} 分钟限量稀缺鱼潮，抢钓奥秘鱼、奇异鱼与奥秘指引！</p>
        </div>
        <button type="button" class="secondary-button" id="gt-refresh-btn">刷新状态</button>
      </header>

      ${activeHtml}

      <section class="gt-card">
        <div class="gt-head">
          <div>
            <h3>撒金打窝 · 为【${escapeHtml(curBiomeName)}】蓄能</h3>
            <span class="gt-muted">我的金币：<b style="font-family:monospace">${fmt(player.gold)}</b> · 累计撒金满 100 万即可获得本场抢钓资格</span>
          </div>
          <span class="gt-badge">进度 ${curPct}%</span>
        </div>

        <div class="gt-progress-bar"><div class="gt-progress-fill" style="width:${curPct}%"></div></div>
        <div class="gt-head" style="margin-bottom:6px">
          <span class="gt-muted">当前蓄能：<b style="font-family:monospace">${fmt(curProgress)}</b> / ${fmt(curTarget)} 金币</span>
          <span class="gt-muted">还差 <b style="font-family:monospace">${fmt(remainingToTrigger)}</b> 金币引爆鱼潮</span>
        </div>

        ${hasAnyActiveTide ? `<div class="gt-msg gt-msg-warn">当前【${escapeHtml(blockingActive.biomeName)}】千金引潮正在进行中（剩余 <b style="font-family:monospace" data-gt-countdown="${escapeHtml(blockingActive.endsAt || '')}">${fmtCountdown(blockingActive.endsAt)}</b>），需等待本轮结束后才可开启下一轮撒金打窝。</div>` : ''}

        <div class="gt-form-row">
          <label>选择地图
            <select id="gt-biome-select">${biomeOptionsHtml}</select>
          </label>
          <label>投入金币
            <input id="gt-amount-input" type="number" min="1" step="100000" value="${escapeHtml(inputAmount)}" style="width:150px" ${hasAnyActiveTide ? 'disabled' : ''} />
          </label>
          <button type="button" class="primary-button" id="gt-submit-btn" ${busy || !cfg.enabled || isSelectedActive || hasAnyActiveTide ? 'disabled' : ''}>
            ${!cfg.enabled ? '活动已暂停' : hasAnyActiveTide ? '等待本轮引潮结束' : busy ? '撒金中…' : '撒金打窝'}
          </button>
        </div>

        <div class="gt-quick-btns">
          <button type="button" class="secondary-button gt-quick" data-amt="1000000" ${hasAnyActiveTide ? 'disabled' : ''}>100 万</button>
          <button type="button" class="secondary-button gt-quick" data-amt="3000000" ${hasAnyActiveTide ? 'disabled' : ''}>300 万</button>
          <button type="button" class="secondary-button gt-quick" data-amt="5000000" ${hasAnyActiveTide ? 'disabled' : ''}>500 万</button>
          <button type="button" class="secondary-button gt-quick" data-amt="10000000" ${hasAnyActiveTide ? 'disabled' : ''}>1,000 万</button>
          ${remainingToTrigger > 0 ? `<button type="button" class="secondary-button gt-quick" data-amt="${remainingToTrigger}" ${hasAnyActiveTide ? 'disabled' : ''}>补满触发 (${fmt(remainingToTrigger)})</button>` : ''}
        </div>

        ${statusMsg ? `<div class="gt-msg ${statusMsg.ok ? 'gt-msg-ok' : 'gt-msg-err'}">${escapeHtml(statusMsg.text)}</div>` : ''}

        <p class="gt-muted" style="margin-top:10px">
          <b>引潮爆发即发保底：</b>第 1 名必得<b>灯塔抽奖机会 ×3（可累计） + 炉岩碳 ×20</b>；第 2~3 名必得<b>奥术宝箱 ×1 + 炉岩碳 ×10</b>；累计撒金 ≥ 300 万玩家必得<b>遗物 ×300 + 奥秘碎片 ×50</b>。本场累计撒金满 100 万的玩家均可在鱼潮期间前往该地图抢钓限量稀缺池！
        </p>

        <div class="gt-subtabs">
          <button type="button" class="gt-subtab ${chargingTab === 'leaderboard' ? 'is-active' : ''}" data-charging-tab="leaderboard">【${escapeHtml(curBiomeName)}】本场撒金榜（${curCharging?.contributorCount || 0} 人）</button>
          <button type="button" class="gt-subtab ${chargingTab === 'logs' ? 'is-active' : ''}" data-charging-tab="logs">本场撒金记录（${chargingLogs.length} 笔）</button>
        </div>
        ${chargingTab === 'leaderboard' ? `
          <div style="overflow-x:auto">
            <table class="gt-table">
              <thead><tr><th>排名</th><th>玩家</th><th>累计撒金</th><th>预计保底/资格</th></tr></thead>
              <tbody>${lbRows}</tbody>
            </table>
          </div>
        ` : `
          <div style="overflow-x:auto">
            <table class="gt-table">
              <thead><tr><th>玩家</th><th>投入金币</th><th>撒金时间</th></tr></thead>
              <tbody>${chargingLogRows}</tbody>
            </table>
          </div>
        `}
      </section>

      <section class="gt-card">
        <h3 style="margin:0 0 8px;font-size:16px">近期千金引潮记录</h3>
        <div style="overflow-x:auto">
          <table class="gt-table">
            <thead><tr><th>地图</th><th>榜首玩家</th><th>累计撒金</th><th>抢钓出货</th><th>结束时间</th><th>每轮记录</th></tr></thead>
            <tbody>${histRows}</tbody>
          </table>
        </div>
      </section>
    `;

    root.querySelector('#gt-refresh-btn')?.addEventListener('click', () => { fetchOverview(); });
    root.querySelector('#gt-biome-select')?.addEventListener('change', (e) => {
      selectedBiomeId = e.target.value;
      statusMsg = null;
      renderPanel();
    });
    root.querySelector('#gt-amount-input')?.addEventListener('input', (e) => {
      inputAmount = e.target.value;
    });
    root.querySelectorAll('.gt-quick').forEach((btn) => {
      btn.addEventListener('click', () => {
        inputAmount = btn.getAttribute('data-amt') || '100000';
        const inp = root.querySelector('#gt-amount-input');
        if (inp) inp.value = inputAmount;
      });
    });
    root.querySelector('#gt-submit-btn')?.addEventListener('click', () => {
      submitContribute(inputAmount);
    });
    root.querySelectorAll('[data-charging-tab]').forEach((btn) => {
      btn.addEventListener('click', () => {
        chargingTab = btn.getAttribute('data-charging-tab') || 'leaderboard';
        renderPanel();
      });
    });
    root.querySelectorAll('[data-active-tab]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const rid = btn.getAttribute('data-active-tab');
        const t = btn.getAttribute('data-tab') || 'rewards';
        if (rid) {
          activeTabByRound[rid] = t;
          renderPanel();
        }
      });
    });
    root.querySelectorAll('[data-hist-toggle]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const hid = btn.getAttribute('data-hist-toggle');
        if (!hid) return;
        if (expandedHistoryIds.has(hid)) expandedHistoryIds.delete(hid);
        else expandedHistoryIds.add(hid);
        renderPanel();
      });
    });
    root.querySelectorAll('[data-hist-tab]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const hid = btn.getAttribute('data-hist-tab');
        const t = btn.getAttribute('data-tab') || 'rewards';
        if (hid) {
          historyTabById[hid] = t;
          renderPanel();
        }
      });
    });
  }

  function setNativeChildrenHidden(eventsPage, hidden) {
    Array.from(eventsPage.children).forEach((child) => {
      if (child.classList?.contains('world-event-tabs') || child.id === ROOT_ID) return;
      child.style.display = hidden ? 'none' : '';
    });
  }

  function openGoldenTideTab() {
    const eventsPage = document.querySelector('.events-page');
    const tabBar = eventsPage?.querySelector('.world-event-tabs');
    if (!eventsPage || !tabBar) return;
    isActiveView = true;
    tabBar.querySelectorAll('button[role="tab"]').forEach((btn) => {
      const isOurs = btn.hasAttribute(TAB_ATTR);
      btn.setAttribute('aria-selected', isOurs ? 'true' : 'false');
    });
    setNativeChildrenHidden(eventsPage, true);
    let root = document.getElementById(ROOT_ID);
    if (!root) {
      root = document.createElement('div');
      root.id = ROOT_ID;
      root.className = 'gt-root';
      tabBar.insertAdjacentElement('afterend', root);
    }
    root.style.display = '';
    const url = new URL(window.location.href);
    url.searchParams.set('event', 'golden-tide');
    window.history.replaceState({}, '', url.toString());
    renderFloatingPill();
    renderPanel();
    fetchOverview();
  }

  function closeGoldenTideTab() {
    isActiveView = false;
    const eventsPage = document.querySelector('.events-page');
    if (eventsPage) setNativeChildrenHidden(eventsPage, false);
    const root = document.getElementById(ROOT_ID);
    if (root) root.style.display = 'none';
    renderFloatingPill();
  }

  function ensureEventsTab() {
    const eventsPage = document.querySelector('.events-page');
    const tabBar = eventsPage?.querySelector('.world-event-tabs');
    if (!eventsPage || !tabBar) {
      if (isActiveView) isActiveView = false;
      return;
    }
    if (!tabBar.querySelector(`button[${TAB_ATTR}]`)) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.setAttribute('role', 'tab');
      btn.setAttribute('aria-selected', 'false');
      btn.setAttribute(TAB_ATTR, 'true');
      btn.textContent = '千金引潮';
      btn.addEventListener('click', (e) => {
        e.preventDefault();
        e.stopPropagation();
        openGoldenTideTab();
      });
      tabBar.appendChild(btn);

      // Restore native tabs when user clicks 奥术献祭 or 渊潮围猎
      tabBar.querySelectorAll(`button[role="tab"]:not([${TAB_ATTR}])`).forEach((nativeBtn) => {
        nativeBtn.addEventListener('click', () => {
          closeGoldenTideTab();
        });
      });
    }

    const params = new URLSearchParams(window.location.search);
    if (params.get('event') === 'golden-tide' && !isActiveView) {
      openGoldenTideTab();
    }
  }

  const observer = new MutationObserver(() => {
    ensureEventsTab();
  });
  observer.observe(document.documentElement, { childList: true, subtree: true });

  window.setInterval(() => {
    if (document.visibilityState !== 'visible') return;
    fetchOverview();
  }, 15_000);

  window.setInterval(() => {
    if (stateData?.activeTides?.length) {
      renderFloatingPill();
      if (isActiveView) {
        const root = document.getElementById(ROOT_ID);
        let anyExpired = false;
        root?.querySelectorAll('[data-gt-countdown]').forEach((el) => {
          const iso = el.getAttribute('data-gt-countdown');
          el.textContent = fmtCountdown(iso);
          if (iso && Date.parse(iso) <= Date.now()) anyExpired = true;
        });
        if (anyExpired) fetchOverview();
      }
    }
  }, 1_000);

  ensureEventsTab();
  fetchOverview();
})();
