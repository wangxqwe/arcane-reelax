(() => {
  const TAB_ATTR = 'data-golden-tide-tab';
  const ROOT_ID = 'golden-tide-root';
  const PILL_ID = 'golden-tide-floating-pill';

  let stateData = null;
  let shopData = null;
  let shopMsg = null;
  let shopBusyId = null;
  let showPointsLogs = false;
  let selectedBiomeId = '';
  let inputAmount = '500000';
  let statusMsg = null; // { ok: boolean, text: string }
  let busy = false;
  let isActiveView = false;
  let showTierGuide = false;
  let chargingTab = 'leaderboard'; // 'leaderboard' | 'logs'
  const activeTabByRound = {}; // { [roundId]: 'rewards' | 'contribs' }
  const expandedHistoryIds = new Set();
  const historyTabById = {}; // { [historyId]: 'rewards' | 'contribs' }

  const fmt = (n) => Number(n || 0).toLocaleString('zh-CN');
  const fmtGoldShort = (n) => {
    const v = Number(n || 0);
    if (v >= 100_000_000) return `${(v / 100_000_000).toFixed(v % 100_000_000 === 0 ? 0 : 1)} 亿`;
    if (v >= 10_000) return `${Math.round(v / 10_000).toLocaleString('zh-CN')} 万`;
    return fmt(v);
  };
  const fmtRankReward = (r) => {
    if (!r) return '—';
    const parts = [];
    if (r.lighthouseFreeDraws) parts.push(`灯塔免费抽奖×${r.lighthouseFreeDraws}`);
    if (r.arcaneGuidance) parts.push(`奥秘指引×${r.arcaneGuidance}`);
    if (r.arcaneChest) parts.push(`奥术宝箱×${r.arcaneChest}`);
    if (r.giftBox) parts.push(`遗物碎片礼盒×${r.giftBox}`);
    if (r.furnaceCarbon) parts.push(`炉岩碳×${r.furnaceCarbon}`);
    return parts.length ? parts.join(' + ') : '—';
  };
  const fmtTime = (iso) => (iso ? new Date(iso).toLocaleTimeString('zh-CN') : '—');
  const fmtDateTime = (iso) => (iso ? new Date(iso).toLocaleString('zh-CN') : '—');
  const fmtCountdown = (iso) => {
    if (!iso) return '--:--';
    const ms = Math.max(0, Date.parse(iso) - Date.now());
    const sec = Math.floor(ms / 1000);
    const h = Math.floor(sec / 3600);
    const m = Math.floor((sec % 3600) / 60);
    const s = sec % 60;
    if (h > 0) return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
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
            ? `千金引潮已在该地图引爆（T${body.round?.tierLevel || 1} ${body.round?.tierName || ''}）！快前往【${body.round?.biomeName || selectedBiomeId}】钓鱼抢限量大奖！`
            : myGold >= 1_000_000
              ? `已成功撒金打窝 ${fmt(amount)} 金币（本场累计 ${fmt(myGold)} 金币），你已获得本场鱼潮抢钓资格！将于 ${body.nextSlotLabel || stateData?.schedule?.nextSlotLabel || '12:00 / 19:00'} 准点开启引潮！`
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
    const overcharging = stateData?.overchargingRounds || [];
    const onGoldenTidePage = window.location.pathname.startsWith('/events') && isActiveView;
    if ((!active.length && !overcharging.length) || onGoldenTidePage) {
      if (pill) pill.remove();
      return;
    }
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
    let nextText = '';
    if (active.length) {
      const first = active[0];
      nextText = `千金引潮进行中：【${first.biomeName}】T${first.tierLevel || 1} 剩余 ${first.remainingTotal}/${first.initialTotal} · ${fmtCountdown(first.endsAt)} · 查看`;
    } else {
      const ov = overcharging[0];
      nextText = `千金引潮冲档中：【${ov.biomeName}】T${ov.tierLevel || 1} ${ov.tierName || ''} · ${fmtCountdown(ov.overchargeEndsAt)} 后引爆 · 查看`;
    }
    if (pill.textContent !== nextText) pill.textContent = nextText;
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

  async function fetchShop() {
    try {
      const res = await fetch('/api/events/golden-tide/shop', { credentials: 'include' });
      if (!res.ok) return;
      shopData = await res.json();
      if (isActiveView) renderPanel();
    } catch {
      // ignore
    }
  }

  async function redeemShopItem(itemId) {
    if (shopBusyId) return;
    shopBusyId = itemId;
    shopMsg = null;
    renderPanel();
    try {
      const res = await fetch(`/api/events/golden-tide/shop/${encodeURIComponent(itemId)}/redeem`, {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ quantity: 1 }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        shopMsg = { ok: false, text: json?.error?.message || json?.message || '兑换失败' };
      } else {
        shopMsg = { ok: true, text: `兑换成功：获得 ${json.redeemedName}（消耗 ${json.costPoints} 积分，剩余 ${json.points?.balance ?? 0} 积分）` };
        await fetchShop();
      }
    } catch {
      shopMsg = { ok: false, text: '网络异常，请稍后重试' };
    } finally {
      shopBusyId = null;
      renderPanel();
    }
  }

  function renderShopSectionHtml() {
    const pts = shopData?.points ?? { balance: 0, totalEarned: 0, totalSpent: 0, logs: [] };
    const rp = shopData?.rankPoints ?? { rank1: 100, rank2: 70, rank3: 50, rank4: 35, rank5: 25, top10: 15, participation: 10 };
    const items = Array.isArray(shopData?.items) ? shopData.items : [];
    const cardsHtml = items.length
      ? items.map((it) => {
          const soldOutDaily = it.remainingToday !== null && it.remainingToday <= 0;
          const soldOutTotal = it.remainingTotal !== null && it.remainingTotal <= 0;
          const cantAfford = pts.balance < it.costPoints;
          const disabled = Boolean(shopBusyId) || soldOutDaily || soldOutTotal || cantAfford;
          const limitParts = [];
          if (it.dailyLimit !== null) limitParts.push(`今日剩余 ${it.remainingToday}/${it.dailyLimit}`);
          if (it.totalLimit !== null) limitParts.push(`总剩余 ${it.remainingTotal}/${it.totalLimit}`);
          const limitText = limitParts.length ? limitParts.join(' · ') : '不限次数';
          const btnText = shopBusyId === it.id ? '兑换中…' : soldOutDaily ? '今日已兑完' : soldOutTotal ? '已达上限' : cantAfford ? '积分不足' : '兑换';
          return `
            <article class="gt-shop-card">
              <div>
                <div class="gt-shop-card-head">
                  <span class="gt-shop-card-title">${escapeHtml(it.name)}</span>
                  <span class="gt-shop-card-price">${Number(it.costPoints).toLocaleString('zh-CN')} 积分</span>
                </div>
                ${it.description ? `<p class="gt-shop-card-desc" style="margin-top:6px">${escapeHtml(it.description)}</p>` : ''}
              </div>
              <div class="gt-shop-card-foot">
                <span class="gt-shop-card-limit">${escapeHtml(limitText)}</span>
                <button type="button" class="primary-button gt-btn-xs" data-gt-redeem="${escapeHtml(it.id)}" ${disabled ? 'disabled' : ''}>${btnText}</button>
              </div>
            </article>
          `;
        }).join('')
      : '<p class="gt-muted">暂未上架积分兑换物品。</p>';

    const logsHtml = (pts.logs || []).length
      ? (pts.logs || []).slice(0, 15).map((l) => `
          <div class="gt-claim-row">
            <span>${escapeHtml(l.note)}</span>
            <span><b style="color:${l.delta >= 0 ? 'var(--reed)' : 'var(--brass)'}">${l.delta >= 0 ? '+' : ''}${l.delta}</b> · 余额 ${l.balanceAfter} · ${fmtDateTime(l.at)}</span>
          </div>
        `).join('')
      : '<div class="gt-claim-row"><span class="gt-muted">暂无积分流水记录</span></div>';

    return `
      <section class="gt-panel">
        <div class="gt-panel-head">
          <h3>千金积分兑换商店</h3>
          <button type="button" class="secondary-button gt-btn-xs" id="gt-toggle-pts-logs">${showPointsLogs ? '收起流水' : `积分流水（${(pts.logs || []).length}）`}</button>
        </div>
        <div class="gt-shop-summary">
          <div class="gt-shop-balance">
            <span class="gt-muted">当前可用积分</span>
            <strong>${Number(pts.balance).toLocaleString('zh-CN')}</strong>
            <span class="gt-muted">（累计获得 ${Number(pts.totalEarned).toLocaleString('zh-CN')} · 已兑换 ${Number(pts.totalSpent).toLocaleString('zh-CN')}）</span>
          </div>
          <div class="gt-shop-rules">
            每场排名积分：第1名 ${rp.rank1} · 第2名 ${rp.rank2} · 第3名 ${rp.rank3} · 第4名 ${rp.rank4} · 第5名 ${rp.rank5} · 6–10名 ${rp.top10} · 满100万入场 ${rp.participation}
          </div>
        </div>
        ${shopMsg ? `<div class="gt-msg ${shopMsg.ok ? 'gt-msg-ok' : 'gt-msg-err'}" style="margin-bottom:10px">${escapeHtml(shopMsg.text)}</div>` : ''}
        <div class="gt-shop-grid">${cardsHtml}</div>
        ${showPointsLogs ? `<div class="gt-claims-list" style="margin-top:10px">${logsHtml}</div>` : ''}
      </section>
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
    const overchargingRounds = stateData.overchargingRounds || [];
    const chargingRounds = stateData.chargingRounds || [];
    const poolTiers = stateData.poolTiers || [];
    const personalTiers = stateData.personalTiers || [];
    const rankRewardsByTier = stateData.rankRewardsByTier || [];
    const maxTotalGold = stateData.maxTotalGold || 1_000_000_000;
    const schedule = stateData.schedule || { times: ['12:00', '19:00'], nextEruptAt: null, nextSlotLabel: '12:00 / 19:00' };
    const biomes = stateData.biomes || [];
    const history = stateData.history || [];

    const chargingMap = new Map(chargingRounds.map((r) => [r.biomeId, r]));
    const activeMap = new Map(activeTides.map((r) => [r.biomeId, r]));
    const curCharging = chargingMap.get(selectedBiomeId) || null;
    const curProgress = curCharging?.progressGold || 0;
    const curTarget = curCharging?.targetGold || cfg.targetGold || 80_000_000;
    const curPct = Math.min(100, Math.round((curProgress / Math.max(1, maxTotalGold)) * 1000) / 10);
    const remainingToFirstTier = Math.max(0, curTarget - curProgress);
    const remainingToCap = Math.max(0, maxTotalGold - curProgress);
    const nextTier = poolTiers.find((t) => curProgress < t.minGold) || null;
    const remainingToNextTier = nextTier ? Math.max(0, nextTier.minGold - curProgress) : 0;
    const curUnlockedTier = [...poolTiers].reverse().find((t) => curProgress >= t.minGold) || null;
    const curBiomeObj = biomes.find((b) => b.id === selectedBiomeId);
    const curBiomeName = curBiomeObj?.name || selectedBiomeId;
    const isSelectedActive = activeMap.has(selectedBiomeId);

    const hasAnyActiveTide = activeTides.length > 0;
    const firstActiveTide = activeTides[0] || null;
    const selectedActiveRound = activeMap.get(selectedBiomeId) || null;
    const curIsReady = Boolean(curCharging && curProgress >= curTarget);
    const isInputBlocked = isSelectedActive || remainingToCap <= 0;

    const activeHtml = activeTides.map((t) => {
      const tab = activeTabByRound[t.id] || 'rewards';
      const rewardCount = (t.claims?.length || 0) + (t.guaranteedPayouts?.length || 0);
      const contribCount = (t.contributionLogs?.length || 0) || (t.leaderboard?.length || 0);
      const startedMs = t.startedAt ? Date.parse(t.startedAt) : Date.now();
      const elapsedSec = Math.max(0, Math.floor((Date.now() - startedMs) / 1000));
      const phaseLabel = elapsedSec < 300
        ? '前 5 分钟：奥秘鱼/奥秘指引仅限【优势钓位】抢钓'
        : elapsedSec < 600
          ? '5~10 分钟：奥秘鱼/奥秘指引开放【优势 + 次级钓位】'
          : '10 分钟后：奥秘鱼/奥秘指引全员开放抢钓';
      const unlockMs = t.myTopPrizeUnlockAt ? Date.parse(t.myTopPrizeUnlockAt) : null;
      const myTopUnlocked = t.isEligible && (unlockMs === null || unlockMs <= Date.now());
      const spotTagClass = t.mySpotTier === 'prime' ? 'gt-tag-brass' : t.mySpotTier === 'secondary' ? 'gt-tag-ok' : '';
      return `
      <section class="gt-panel gt-panel-brass">
        <div class="gt-panel-head">
          <div>
            <span class="gt-tag gt-tag-brass">千金引潮进行中 · T${t.tierLevel || 1} ${escapeHtml(t.tierName || '金潮初涌')}</span>
            <span class="gt-tag" style="margin-left:6px">${escapeHtml(phaseLabel)}</span>
            <h2 style="margin-top:6px">【${escapeHtml(t.biomeName)}】限量鱼群抢钓</h2>
          </div>
          <div style="text-align:right">
            <span class="gt-tag ${spotTagClass}">${escapeHtml(t.mySpotLabel || (t.isEligible ? '普通钓位' : '未入场'))}${t.isEligible ? (myTopUnlocked ? ' · 奥秘已开放' : '') : ''}</span>
            <div class="gt-muted" style="margin-top:4px">剩余时间 <b style="font-family:var(--data)" data-gt-countdown="${escapeHtml(t.endsAt || '')}">${fmtCountdown(t.endsAt)}</b> · 剩余限量 <b>${t.remainingTotal}/${t.initialTotal}</b></div>
          </div>
        </div>
        <div class="gt-pool-grid">
          <div class="gt-pool-item"><small>稀有 · 当前地图奥秘鱼</small><strong>${t.remainingPool.arcaneFish || 0} / ${t.initialPool.arcaneFish || 0}</strong></div>
          <div class="gt-pool-item"><small>稀有 · 当前地图奇异鱼</small><strong>${t.remainingPool.exoticFish || 0} / ${t.initialPool.exoticFish || 0}</strong></div>
          <div class="gt-pool-item"><small>稀有 · 奥秘指引</small><strong>${t.remainingPool.arcaneGuidance || 0} / ${t.initialPool.arcaneGuidance || 0}</strong></div>
          <div class="gt-pool-item"><small>稀有 · 奥术宝箱</small><strong>${t.remainingPool.arcaneChest || 0} / ${t.initialPool.arcaneChest || 0}</strong></div>
          <div class="gt-pool-item"><small>稀有 · 遗物碎片礼盒</small><strong>${t.remainingPool.giftBox || 0} / ${t.initialPool.giftBox || 0}</strong></div>
          <div class="gt-pool-item"><small>普通 · 当前地图神话鱼</small><strong>${t.remainingPool.mythicFish || 0} / ${t.initialPool.mythicFish || 0}</strong></div>
          <div class="gt-pool-item"><small>普通 · 炉岩碳 ×5</small><strong>${t.remainingPool.furnaceCarbon || 0} / ${t.initialPool.furnaceCarbon || 0}</strong></div>
          <div class="gt-pool-item"><small>普通 · 遗物补给 ×100</small><strong>${t.remainingPool.relicPack || 0} / ${t.initialPool.relicPack || 0}</strong></div>
        </div>
        ${t.isEligible
          ? (myTopUnlocked
            ? `<p class="gt-muted">你当前为 <b>${escapeHtml(t.mySpotLabel || '已入场')}</b>（本场撒金 <b>${fmt(t.myContributionGold)}</b> 金币），奥秘鱼与奥秘指引已对你开放，请立刻前往 <b>${escapeHtml(t.biomeName)}</b> 抢钓！</p>`
            : `<div class="gt-msg gt-msg-warn">你当前为 <b>${escapeHtml(t.mySpotLabel || '已入场')}</b>（本场撒金 <b>${fmt(t.myContributionGold)}</b> 金币）：奇异鱼 / 宝箱 / 礼盒已可抢钓，<b>奥秘鱼与奥秘指引</b>将在 <b style="font-family:var(--data)" data-gt-countdown="${escapeHtml(t.myTopPrizeUnlockAt || '')}">${fmtCountdown(t.myTopPrizeUnlockAt)}</b> 后对你开放！</div>`)
          : `<p class="gt-muted">本场仅限在蓄能阶段累计撒金满 100 万金币的玩家抢钓限量池，本轮结束后将开放下一轮撒金打窝。</p>`}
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
      const suffix = act
        ? `（引潮进行中 · T${act.tierLevel || 1}）`
        : ch?.status === 'overcharging'
          ? `（冲档中 · ${fmtGoldShort(ch.progressGold)}）`
          : ch
            ? `（已蓄 ${fmtGoldShort(ch.progressGold)} / ${fmtGoldShort(maxTotalGold)}）`
            : '';
      return `<option value="${escapeHtml(b.id)}" ${b.id === selectedBiomeId ? 'selected' : ''}>${escapeHtml(b.name)}${suffix}</option>`;
    }).join('');

    const lbRows = curCharging?.leaderboard?.length
      ? curCharging.leaderboard.map((row) => {
          const spotCls = row.spotTier === 'prime' ? 'gt-tag-brass' : row.spotTier === 'secondary' ? 'gt-tag-ok' : '';
          const spotBadge = row.spotLabel && row.spotTier !== 'none'
            ? `<span class="gt-tag ${spotCls}" style="margin-left:4px">${escapeHtml(row.spotLabel)}</span>`
            : '';
          return `
          <tr>
            <td>#${row.rank}</td>
            <td>${escapeHtml(row.nickname)} <span class="gt-muted">#${row.publicId}</span>${row.isMe ? ' <span class="gt-tag gt-tag-ok">我</span>' : ''}${spotBadge}</td>
            <td style="font-family:var(--data)">${fmt(row.gold)}</td>
            <td class="gt-muted">${escapeHtml(row.previewSummary || (row.gold >= 1_000_000 ? '已获抢钓资格' : `差 ${fmt(1_000_000 - row.gold)} 获抢钓资格`))}</td>
          </tr>
        `;
        }).join('')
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
              <td><b>${escapeHtml(h.biomeName)}</b>${h.tierLevel ? ` <span class="gt-tag gt-tag-brass" style="margin-left:4px">T${h.tierLevel}</span>` : ''}</td>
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

    const tierStripHtml = poolTiers.map((t) => {
      const reached = curProgress >= t.minGold;
      const isCurrent = curUnlockedTier?.level === t.level;
      const total = (t.pool.arcaneFish || 0) + (t.pool.exoticFish || 0) + (t.pool.arcaneGuidance || 0) + (t.pool.arcaneChest || 0) + (t.pool.giftBox || 0) + (t.pool.mythicFish || 0) + (t.pool.furnaceCarbon || 0) + (t.pool.relicPack || 0);
      return `
        <div class="gt-tier-cell ${isCurrent ? 'is-current' : reached ? 'is-reached' : ''}">
          <strong>T${t.level} ${escapeHtml(t.name)}</strong>
          <small>${fmtGoldShort(t.minGold)} · 限量 ${total} 份</small>
          <small>奥秘${t.pool.arcaneFish} / 指引${t.pool.arcaneGuidance} / ${t.durationMinutes}分</small>
        </div>
      `;
    }).join('');

    const tierGuideHtml = showTierGuide ? `
      <div class="gt-detail-box" style="margin-top:10px">
        <div class="gt-detail-title" style="margin-top:0">一、总贡献分段鱼潮奖池（含稀有奖励 + 普通奖励，单场上限 10 亿）</div>
        <div style="overflow-x:auto">
          <table class="gt-table">
            <thead><tr><th>档位</th><th>门槛</th><th>奥秘鱼</th><th>奇异鱼</th><th>奥秘指引</th><th>奥术宝箱</th><th>遗物碎片礼盒</th><th>神话鱼</th><th>炉岩碳×5</th><th>遗物×100</th><th>时长</th></tr></thead>
            <tbody>
              ${poolTiers.map((t) => `
                <tr>
                  <td><b>T${t.level} ${escapeHtml(t.name)}</b></td>
                  <td style="font-family:var(--data)">${fmtGoldShort(t.minGold)}</td>
                  <td>${t.pool.arcaneFish || 0}</td>
                  <td>${t.pool.exoticFish || 0}</td>
                  <td>${t.pool.arcaneGuidance || 0}</td>
                  <td>${t.pool.arcaneChest || 0}</td>
                  <td>${t.pool.giftBox || 0}</td>
                  <td>${t.pool.mythicFish || 0}</td>
                  <td>${t.pool.furnaceCarbon || 0}</td>
                  <td>${t.pool.relicPack || 0}</td>
                  <td>${t.durationMinutes}分</td>
                </tr>
              `).join('')}
            </tbody>
          </table>
        </div>
        <div class="gt-detail-title" style="margin-top:12px">二、排名分段保底奖励（随本场达成档位升级）</div>
        <div style="overflow-x:auto">
          <table class="gt-table">
            <thead><tr><th>档位</th><th>第 1 名</th><th>第 2~3 名</th><th>第 4~5 名</th></tr></thead>
            <tbody>
              ${rankRewardsByTier.map((row) => `
                <tr>
                  <td><b>T${row.tierLevel}</b></td>
                  <td>${escapeHtml(fmtRankReward(row.rank1))}</td>
                  <td>${escapeHtml(fmtRankReward(row.rank23))}</td>
                  <td>${escapeHtml(fmtRankReward(row.rank45))}</td>
                </tr>
              `).join('')}
            </tbody>
          </table>
        </div>
        <div class="gt-detail-title" style="margin-top:12px">三、个人累计贡献分段保底（可与排名奖励叠加，取最高达成档）</div>
        <div style="overflow-x:auto">
          <table class="gt-table">
            <thead><tr><th>档位</th><th>个人累计投入</th><th>保底奖励</th></tr></thead>
            <tbody>
              ${personalTiers.map((pt) => {
                const parts = [`遗物×${pt.relics}`, `奥秘碎片×${pt.fragments}`];
                if (pt.furnaceCarbon) parts.push(`炉岩碳×${pt.furnaceCarbon}`);
                if (pt.arcaneChest) parts.push(`奥术宝箱×${pt.arcaneChest}`);
                if (pt.lighthouseFreeDraws) parts.push(`灯塔免费抽奖×${pt.lighthouseFreeDraws}`);
                if (pt.arcaneGuidance) parts.push(`奥秘指引×${pt.arcaneGuidance}`);
                return `
                  <tr>
                    <td><b>${escapeHtml(pt.name)}</b></td>
                    <td style="font-family:monospace">≥ ${fmtGoldShort(pt.minGold)}</td>
                    <td>${escapeHtml(parts.join(' + '))}</td>
                  </tr>
                `;
              }).join('')}
            </tbody>
          </table>
        </div>
        <div class="gt-detail-title" style="margin-top:12px">四、分段钓位与奥秘鱼 / 奥秘指引开放时段</div>
        <div style="overflow-x:auto">
          <table class="gt-table">
            <thead><tr><th>钓位等级</th><th>达成条件</th><th>奥秘鱼 & 奥秘指引开放时间</th><th>其他限量奖池（奇异鱼/宝箱/礼盒）</th></tr></thead>
            <tbody>
              <tr><td><b>优势钓位</b></td><td>本场撒金排名前 5 名（且 ≥ 100 万）</td><td><b>开启即开放（0 分钟起）</b></td><td>开启即开放</td></tr>
              <tr><td><b>次级钓位</b></td><td>非前 5 名，累计撒金 ≥ 300 万（满保底线）</td><td><b>开启 5 分钟后开放</b></td><td>开启即开放</td></tr>
              <tr><td><b>普通钓位</b></td><td>累计撒金 ≥ 100 万（获得入场资格）</td><td><b>开启 10 分钟后全员开放</b></td><td>开启即开放</td></tr>
            </tbody>
          </table>
        </div>
      </div>
    ` : '';

    const nextIs12 = String(schedule.nextSlotLabel || '').includes('12:00');
    const myCurGold = curCharging?.myContributionGold || 0;
    const myCurEligible = myCurGold >= 1_000_000;

    root.innerHTML = `
      <header class="gt-heading">
        <div>
          <h1>千金引潮</h1>
          <p>每日固定北京时间 <b>12:00</b> 与 <b>19:00</b> 准点开启引潮。蓄满 ${fmtGoldShort(curTarget)} 即可参与当期引爆（<b>支持多地图同时开启引潮</b>，未达标进度保留至下期），单场最高可累积至 ${fmtGoldShort(maxTotalGold)}，按总贡献分段解锁稀缺鱼潮与排名/个人保底。</p>
        </div>
        <button type="button" class="secondary-button" id="gt-refresh-btn">刷新状态</button>
      </header>

      <section class="gt-summary">
        <div class="gt-schedule-rail">
          <div class="gt-schedule-step" data-state="${hasAnyActiveTide ? 'active' : nextIs12 ? 'next' : 'idle'}">
            <b>12</b>
            <span>
              <strong>午间引潮 · 12:00</strong>
              <small>${hasAnyActiveTide ? '当前鱼潮进行中' : nextIs12 ? '下一场开启档期' : '每日固定准点开启'}</small>
            </span>
          </div>
          <div class="gt-schedule-step" data-state="${hasAnyActiveTide ? 'active' : !nextIs12 ? 'next' : 'idle'}">
            <b>19</b>
            <span>
              <strong>晚间引潮 · 19:00</strong>
              <small>${hasAnyActiveTide ? '当前鱼潮进行中' : !nextIs12 ? '下一场开启档期' : '每日固定准点开启'}</small>
            </span>
          </div>
        </div>
        <dl>
          <div>
            <dt>${hasAnyActiveTide ? '本轮鱼潮剩余时间' : `下期开启（${escapeHtml(schedule.nextSlotLabel)}）`}</dt>
            <dd data-gt-countdown="${escapeHtml(hasAnyActiveTide ? (firstActiveTide?.endsAt || '') : (schedule.nextEruptAt || ''))}">${fmtCountdown(hasAnyActiveTide ? firstActiveTide?.endsAt : schedule.nextEruptAt)}</dd>
          </div>
          <div>
            <dt>【${escapeHtml(curBiomeName)}】当前蓄能 / 档位</dt>
            <dd>${fmtGoldShort(curProgress)} <small>${curUnlockedTier ? `T${curUnlockedTier.level} ${escapeHtml(curUnlockedTier.name)}` : `距首档差 ${fmtGoldShort(remainingToFirstTier)}`}</small></dd>
          </div>
          <div>
            <dt>我的金币 · 本场钓位</dt>
            <dd>${fmtGoldShort(player.gold)} <small>${myCurEligible ? `${escapeHtml(curCharging?.mySpotLabel || '已入场')}（已投 ${fmtGoldShort(myCurGold)}）` : `未入场（已投 ${fmtGoldShort(myCurGold)} / 100 万）`}</small></dd>
          </div>
        </dl>
      </section>

      <section class="gt-panel gt-panel-brass" style="padding:14px 20px">
        <div class="gt-panel-head" style="margin-bottom:0;align-items:center">
          <div>
            <h3>档位奖池与分段保底</h3>
            <span class="gt-muted">前 5 为优势钓位（0 分起抢奥秘），满 300 万为次级钓位（5 分后抢奥秘），满 100 万为普通钓位（10 分后全员开放）</span>
          </div>
          <button type="button" class="secondary-button gt-btn-xs" id="gt-toggle-guide">${showTierGuide ? '收起档位与保底表' : '查看档位与保底表'}</button>
        </div>
        ${tierGuideHtml}
      </section>

      ${activeHtml}

      <div class="gt-layout">
        <div class="gt-main">
          <section class="gt-panel">
            <div class="gt-panel-head">
              <div>
                <h3>撒金打窝 · 为【${escapeHtml(curBiomeName)}】蓄能</h3>
                <span class="gt-muted">累计撒金满 100 万获本场抢钓资格 · 单场上限 10 亿</span>
              </div>
              <span class="gt-tag ${curUnlockedTier ? 'gt-tag-brass' : ''}">${curUnlockedTier ? `已解锁 T${curUnlockedTier.level} ${escapeHtml(curUnlockedTier.name)}` : `进度 ${curPct}%`}</span>
            </div>

            <div class="gt-progress-bar"><div class="gt-progress-fill" style="width:${curPct}%"></div></div>
            <div class="gt-progress-meta">
              <span>当前蓄能 <b>${fmt(curProgress)}</b> / ${fmt(maxTotalGold)} 金币（${curPct}%）</span>
              <span>${nextTier ? `距下一档 T${nextTier.level}（${escapeHtml(nextTier.name)}）还差 <b>${fmt(remainingToNextTier)}</b>` : '已达 10 亿最高档，静候准点引爆'}</span>
            </div>

            <div class="gt-tier-strip">${tierStripHtml}</div>

            ${curIsReady && !isSelectedActive ? `<div class="gt-msg gt-msg-ok">【${escapeHtml(curBiomeName)}】已达引潮门槛（当前 T${curUnlockedTier?.level || 1} ${escapeHtml(curUnlockedTier?.name || '')}），将于 <b>${escapeHtml(schedule.nextSlotLabel)}</b>（倒计时 <b style="font-family:var(--data)" data-gt-countdown="${escapeHtml(schedule.nextEruptAt || '')}">${fmtCountdown(schedule.nextEruptAt)}</b>）准点引爆，继续撒金可冲击更高档位。</div>` : ''}
            ${!curIsReady && !isSelectedActive ? `<div class="gt-msg">当前尚未满最低开启档位（T1 ${fmtGoldShort(curTarget)}，还差 <b>${fmt(remainingToFirstTier)}</b> 金币）；若 <b>${escapeHtml(schedule.nextSlotLabel)}</b> 仍未达标则本场不开，已贡献金币全额保留并延期至下一场，直至达标为止。</div>` : ''}
            ${isSelectedActive && selectedActiveRound ? `<div class="gt-msg gt-msg-warn">当前【${escapeHtml(selectedActiveRound.biomeName)}】千金引潮正在进行中（剩余 <b style="font-family:var(--data)" data-gt-countdown="${escapeHtml(selectedActiveRound.endsAt || '')}">${fmtCountdown(selectedActiveRound.endsAt)}</b>），请直接前往抢钓；你也可以切换其他地图继续撒金打窝。</div>` : ''}

            <div class="gt-form-row">
              <label>选择地图
                <select id="gt-biome-select">${biomeOptionsHtml}</select>
              </label>
              <label>投入金币
                <input id="gt-amount-input" type="number" min="1" max="${remainingToCap}" step="100000" value="${escapeHtml(inputAmount)}" style="width:160px" ${isInputBlocked ? 'disabled' : ''} />
              </label>
              <button type="button" class="primary-button" id="gt-submit-btn" ${busy || !cfg.enabled || isSelectedActive || isInputBlocked ? 'disabled' : ''}>
                ${!cfg.enabled ? '活动已暂停' : isSelectedActive ? '该地图引潮进行中' : remainingToCap <= 0 ? '已达 10 亿上限' : busy ? '撒金中…' : curIsReady ? '继续冲档加码' : '撒金打窝'}
              </button>
            </div>

            <div class="gt-quick-btns">
              <button type="button" class="secondary-button gt-btn-xs gt-quick" data-amt="1000000" ${isInputBlocked ? 'disabled' : ''}>100 万</button>
              <button type="button" class="secondary-button gt-btn-xs gt-quick" data-amt="3000000" ${isInputBlocked ? 'disabled' : ''}>300 万</button>
              <button type="button" class="secondary-button gt-btn-xs gt-quick" data-amt="5000000" ${isInputBlocked ? 'disabled' : ''}>500 万</button>
              <button type="button" class="secondary-button gt-btn-xs gt-quick" data-amt="10000000" ${isInputBlocked ? 'disabled' : ''}>1,000 万</button>
              <button type="button" class="secondary-button gt-btn-xs gt-quick" data-amt="50000000" ${isInputBlocked ? 'disabled' : ''}>5,000 万</button>
              ${nextTier && remainingToNextTier > 0 ? `<button type="button" class="secondary-button gt-btn-xs gt-quick" data-amt="${remainingToNextTier}" ${isInputBlocked ? 'disabled' : ''}>冲至 T${nextTier.level} (${fmtGoldShort(remainingToNextTier)})</button>` : ''}
              ${remainingToCap > 0 && (!nextTier || remainingToCap !== remainingToNextTier) ? `<button type="button" class="secondary-button gt-btn-xs gt-quick" data-amt="${remainingToCap}" ${isInputBlocked ? 'disabled' : ''}>补满 10 亿 (${fmtGoldShort(remainingToCap)})</button>` : ''}
            </div>

            ${statusMsg ? `<div class="gt-msg ${statusMsg.ok ? 'gt-msg-ok' : 'gt-msg-err'}">${escapeHtml(statusMsg.text)}</div>` : ''}
          </section>

          ${renderShopSectionHtml()}

          <section class="gt-panel">
            <div class="gt-panel-head">
              <h3>近期千金引潮记录</h3>
              <span class="gt-muted">点击「查看记录」展开每轮完整获奖与撒金明细</span>
            </div>
            <div style="overflow-x:auto">
              <table class="gt-table">
                <thead><tr><th>地图</th><th>榜首玩家</th><th>累计撒金</th><th>抢钓出货</th><th>结束时间</th><th>每轮记录</th></tr></thead>
                <tbody>${histRows}</tbody>
              </table>
            </div>
          </section>
        </div>

        <div class="gt-side">
          <section class="gt-panel gt-panel-brass">
            <div class="gt-panel-head" style="margin-bottom:4px">
              <h3>【${escapeHtml(curBiomeName)}】本场榜单与记录</h3>
            </div>
            <div class="gt-subtabs" style="margin-top:4px">
              <button type="button" class="gt-subtab ${chargingTab === 'leaderboard' ? 'is-active' : ''}" data-charging-tab="leaderboard">撒金榜（${curCharging?.contributorCount || 0} 人）</button>
              <button type="button" class="gt-subtab ${chargingTab === 'logs' ? 'is-active' : ''}" data-charging-tab="logs">撒金记录（${chargingLogs.length} 笔）</button>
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
        </div>
      </div>
    `;

    root.querySelector('#gt-refresh-btn')?.addEventListener('click', () => { fetchOverview(); fetchShop(); });
    root.querySelector('#gt-toggle-pts-logs')?.addEventListener('click', () => {
      showPointsLogs = !showPointsLogs;
      renderPanel();
    });
    root.querySelectorAll('[data-gt-redeem]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const id = btn.getAttribute('data-gt-redeem');
        if (id) redeemShopItem(id);
      });
    });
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
    root.querySelector('#gt-toggle-guide')?.addEventListener('click', () => {
      showTierGuide = !showTierGuide;
      renderPanel();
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

  function updateGtUrlParams(mutator) {
    try {
      const url = new URL(window.location.href);
      mutator(url.searchParams);
      const next = url.toString();
      if (next !== window.location.href) {
        window.history.replaceState({}, '', next);
      }
    } catch {}
  }

  function openGoldenTideTab() {
    const eventsPage = document.querySelector('.events-page');
    const tabBar = eventsPage?.querySelector('.world-event-tabs');
    if (!eventsPage || !tabBar) return;
    isActiveView = true;
    // Clear conflicting tab=trophy-fish param BEFORE dispatching event so observers never ping-pong
    updateGtUrlParams((params) => {
      if (params.get('tab') === 'trophy-fish') params.delete('tab');
      params.set('event', 'golden-tide');
    });
    window.dispatchEvent(new CustomEvent('reelax:world-event-tab', { detail: { active: 'golden-tide' } }));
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
    renderFloatingPill();
    renderPanel();
    fetchOverview();
    fetchShop();
  }

  function closeGoldenTideTab() {
    isActiveView = false;
    updateGtUrlParams((params) => {
      if (params.get('event') === 'golden-tide') params.delete('event');
    });
    const eventsPage = document.querySelector('.events-page');
    if (eventsPage) setNativeChildrenHidden(eventsPage, false);
    const root = document.getElementById(ROOT_ID);
    if (root) root.style.display = 'none';
    renderFloatingPill();
  }

  function ensureEventsTab() {
    if (!window.location.pathname.startsWith('/events')) {
      if (isActiveView) isActiveView = false;
      return;
    }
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
      btn.innerHTML = '<svg xmlns="http://www.w3.org/2000/svg" width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="8" cy="8" r="6"/><path d="M18.09 10.37A6 6 0 1 1 10.34 18"/><path d="M7 6h1v4"/><path d="m16.71 13.88.7.71-2.82 2.82"/></svg>千金引潮';
      btn.addEventListener('click', (e) => {
        e.preventDefault();
        e.stopPropagation();
        openGoldenTideTab();
      });
      tabBar.appendChild(btn);

      // Restore native tabs when user clicks 奥术献祭 or 渊潮围猎 (skip trophy-fish plugin tab)
      tabBar.querySelectorAll(`button[role="tab"]:not([${TAB_ATTR}]):not([data-trophy-fish-tab])`).forEach((nativeBtn) => {
        if (nativeBtn.dataset.gtBound) return;
        nativeBtn.dataset.gtBound = '1';
        nativeBtn.addEventListener('click', () => {
          closeGoldenTideTab();
        });
      });
    }

    if (!isActiveView && new URLSearchParams(window.location.search).get('event') === 'golden-tide') {
      openGoldenTideTab();
    }
  }

  const RN_SEEN_KEY = 'reelax:seen-release-notice';
  const RN_DISMISSED_KEY = 'reelax:dismissed-release-toast';
  const RN_MODAL_ID = 'rn-release-modal';
  const RN_TOAST_ID = 'rn-update-toast';
  const seenReleaseVersions = new Set();
  const dismissedToastKeys = new Set();
  let initialReleaseVersion = null;
  let initialReleaseUpdatedAt = null;
  let initialReleaseUpdatedAtMs = 0;
  let currentReleaseData = null;
  let pendingRemoteUpdate = false;
  let releaseFetchInFlight = false;

  function parseReleaseTimeMs(value) {
    if (!value) return 0;
    const ms = Date.parse(String(value));
    return Number.isFinite(ms) ? ms : 0;
  }

  function makeReleaseToastKey(data) {
    return `${String(data?.version || '')}:${String(data?.updatedAt || '')}`;
  }

  function isNoticeSeen(version) {
    const ver = String(version || '').trim();
    if (!ver) return true;
    if (seenReleaseVersions.has(ver)) return true;
    try {
      const stored = window.localStorage.getItem(RN_SEEN_KEY) || '';
      if (stored === ver) {
        seenReleaseVersions.add(ver);
        return true;
      }
    } catch {
      // ignore storage errors (private mode / webview restrictions)
    }
    return false;
  }

  function markNoticeSeen(version) {
    const ver = String(version || '').trim();
    if (!ver) return;
    seenReleaseVersions.add(ver);
    try { window.localStorage.setItem(RN_SEEN_KEY, ver); } catch {}
  }

  function isToastDismissed(key) {
    if (!key) return true;
    if (dismissedToastKeys.has(key)) return true;
    try {
      const stored = window.localStorage.getItem(RN_DISMISSED_KEY) || '';
      if (stored === key) {
        dismissedToastKeys.add(key);
        return true;
      }
    } catch {
      // ignore storage errors
    }
    return false;
  }

  function markToastDismissed(key) {
    if (!key) return;
    dismissedToastKeys.add(key);
    try { window.localStorage.setItem(RN_DISMISSED_KEY, key); } catch {}
  }

  function isAuthPathname() {
    return /^\/(login|register|forgot-password|reset-password)/i.test(window.location.pathname);
  }

  function shouldShowReleaseNoticeModal(data) {
    if (!data || !data.popupEnabled || !data.version) return false;
    if (pendingRemoteUpdate) return false;
    if (isAuthPathname()) return false;
    if (document.getElementById(RN_MODAL_ID)) return false;
    return !isNoticeSeen(data.version);
  }

  window.addEventListener('storage', (e) => {
    if (e.key === RN_SEEN_KEY && e.newValue) {
      seenReleaseVersions.add(e.newValue);
      const modal = document.getElementById(RN_MODAL_ID);
      if (modal && modal.getAttribute('data-rn-mode') === 'notice' && modal.getAttribute('data-rn-ver') === e.newValue) {
        modal.remove();
      }
    } else if (e.key === RN_DISMISSED_KEY && e.newValue) {
      dismissedToastKeys.add(e.newValue);
      const toast = document.getElementById(RN_TOAST_ID);
      if (toast && toast.getAttribute('data-rn-key') === e.newValue) {
        toast.remove();
      }
    }
  });

  let ensureScheduled = false;
  function scheduleEnsureEventsTab() {
    if (ensureScheduled) return;
    ensureScheduled = true;
    window.requestAnimationFrame(() => {
      ensureScheduled = false;
      if (window.location.pathname.startsWith('/events')) {
        ensureEventsTab();
      } else if (isActiveView) {
        isActiveView = false;
      }
      if (rpState?.active && !rpDismissed && !document.getElementById(RP_PILL_ID)) {
        renderRedPacketPill();
      }
      if (currentReleaseData?.version) {
        syncDisplayedAppVersion(currentReleaseData.version);
      }
      if (shouldShowReleaseNoticeModal(currentReleaseData)) {
        showReleaseModal(currentReleaseData, false);
      }
    });
  }

  const rootTarget = document.getElementById('root') || document.body;
  const observer = new MutationObserver((records) => {
    for (const r of records) {
      const node = r.target;
      if (
        node instanceof Element
        && (
          node.closest(`#${ROOT_ID}`)
          || node.closest('#trophy-fish-root')
          || node.closest('#trophy-weekly-root')
        )
      ) {
        continue;
      }
      scheduleEnsureEventsTab();
      return;
    }
  });
  observer.observe(rootTarget, { childList: true, subtree: true });
  window.addEventListener('popstate', scheduleEnsureEventsTab);
  window.addEventListener('reelax:world-event-tab', (e) => {
    if (e.detail?.active !== 'golden-tide' && isActiveView) {
      isActiveView = false;
      const root = document.getElementById(ROOT_ID);
      if (root) root.style.display = 'none';
    }
  });

  let pollTicks = 0;
  window.setInterval(() => {
    if (document.visibilityState !== 'visible') return;
    pollTicks += 1;
    // Active Golden Tide tab: refresh every 15s; other pages: refresh every 60s
    if (isActiveView || pollTicks % 4 === 0) {
      fetchOverview();
    }
    if (pollTicks % 2 === 0) {
      fetchReleaseNotice(false);
    }
    if (pollTicks % 4 === 0) {
      fetchRedPacketStatus();
    }
  }, 15_000);

  // ============ Red Packet Event Banner (活动红包开启提示) ============
  const RP_PILL_ID = 'rp-floating-pill';
  let rpState = null;
  let rpDismissed = false;

  async function fetchRedPacketStatus() {
    try {
      const res = await fetch('/api/events/red-packet', { credentials: 'include' });
      if (!res.ok) return;
      const data = await res.json();
      const wasActive = Boolean(rpState?.active);
      rpState = data;
      // If event just transitioned from inactive -> active, un-dismiss so players see the new start
      if (!wasActive && data?.active) rpDismissed = false;
      renderRedPacketPill();
    } catch {
      // ignore
    }
  }

  function renderRedPacketPill() {
    let el = document.getElementById(RP_PILL_ID);
    const active = Boolean(rpState?.active) && (!rpState?.config?.endsAt || Date.parse(rpState.config.endsAt) > Date.now());
    if (!active || rpDismissed) {
      if (el) el.remove();
      return;
    }
    const host = document.querySelector('.page-scroll-body') || document.querySelector('.main-content');
    if (!host) return;
    if (!el) {
      el = document.createElement('section');
      el.id = RP_PILL_ID;
      el.className = 'rp-top-banner';
      el.setAttribute('role', 'status');
      el.setAttribute('aria-label', '活动红包掉落提示');
      host.prepend(el);
    } else if (el.parentElement !== host) {
      host.prepend(el);
    }

    const ratePct = Math.round(Number(rpState?.config?.dropRatePerCast ?? 0.01) * 10000) / 100;
    const endsAt = rpState?.config?.endsAt;
    const subText = endsAt
      ? `每次抛竿有 ${ratePct}% 概率钓得活动红包 · 随机开出货币、任意鱼类或稀有道具 · 剩余 ${fmtCountdown(endsAt)}`
      : `每次抛竿有 ${ratePct}% 概率钓得活动红包 · 随机开出金币、遗物、碎片、任意鱼类或稀有道具`;

    const existingSub = el.querySelector('[data-rp-sub]');
    if (existingSub) {
      if (existingSub.textContent !== subText) existingSub.textContent = subText;
      return;
    }

    el.innerHTML = `
      <div class="rp-top-banner-left">
        <img class="rp-top-banner-icon" src="/items/event-red-packet.webp" alt="" aria-hidden="true" />
        <div class="rp-top-banner-body">
          <div class="rp-top-banner-head">
            <span class="rp-top-banner-tag">限时活动</span>
            <strong class="rp-top-banner-title">活动红包掉落进行中</strong>
          </div>
          <span class="rp-top-banner-meta" data-rp-sub="1">${escapeHtml(subText)}</span>
        </div>
      </div>
      <div class="rp-top-banner-actions">
        <button type="button" class="rp-top-banner-btn" data-rp-go="1">前往道具背包</button>
        <button type="button" class="rp-top-banner-close" data-rp-close="1" title="暂时隐藏" aria-label="暂时隐藏">×</button>
      </div>
    `;
    el.querySelector('[data-rp-go]')?.addEventListener('click', () => {
      window.location.href = '/inventory?tab=items';
    });
    el.querySelector('[data-rp-close]')?.addEventListener('click', (e) => {
      e.stopPropagation();
      rpDismissed = true;
      el.remove();
    });
  }

  window.setInterval(() => {
    if (stateData?.activeTides?.length || stateData?.schedule?.nextEruptAt) {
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
    if (rpState?.active && !rpDismissed) {
      renderRedPacketPill();
    }
  }, 1_000);

  ensureEventsTab();
  fetchOverview();
  fetchRedPacketStatus();
  fetchReleaseNotice(true);

  // ============ Release Notice Popup & Online Update Prompt ============
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') {
      fetchReleaseNotice(false);
    }
  });

  function renderChangeItemsHtml(changes) {
    if (!Array.isArray(changes) || !changes.length) return '';
    const labels = { feature: '新增', improvement: '优化', fix: '修复' };
    return `<ul class="rn-changes-list">${changes.map((c) => {
      const k = c.kind === 'feature' || c.kind === 'fix' ? c.kind : 'improvement';
      return `<li class="rn-change-item"><span class="rn-kind-tag is-${k}">${labels[k]}</span><span>${escapeHtml(c.description || '')}</span></li>`;
    }).join('')}</ul>`;
  }

  function showReleaseModal(data, isRequiredUpdate) {
    const existing = document.getElementById(RN_MODAL_ID);
    if (existing) {
      if (existing.getAttribute('data-rn-mode') === (isRequiredUpdate ? 'required' : 'notice')
        && existing.getAttribute('data-rn-ver') === String(data.version || '')) {
        return;
      }
      existing.remove();
    }
    const backdrop = document.createElement('div');
    backdrop.id = RN_MODAL_ID;
    backdrop.className = 'rn-modal-backdrop';
    backdrop.setAttribute('role', 'dialog');
    backdrop.setAttribute('aria-modal', 'true');
    backdrop.setAttribute('data-rn-mode', isRequiredUpdate ? 'required' : 'notice');
    backdrop.setAttribute('data-rn-ver', String(data.version || ''));

    const badgeText = isRequiredUpdate ? `必须更新 · v${data.version}` : `v${data.version}`;
    const titleText = isRequiredUpdate ? (data.title || '发现新版本，请刷新页面') : (data.title || '版本更新公告');
    const summaryText = data.summary || (isRequiredUpdate ? '服务器已发布重要更新，请刷新页面加载最新资源后继续游戏。' : '');

    backdrop.innerHTML = `
      <div class="rn-modal ${isRequiredUpdate ? 'is-required' : ''}">
        <div class="rn-modal-head">
          <div>
            <div class="rn-modal-head-meta">
              <span class="rn-ver-badge">${escapeHtml(badgeText)}</span>
              ${data.releasedAt ? `<span class="rn-date-meta">${escapeHtml(data.releasedAt)}</span>` : ''}
            </div>
            <h3 class="rn-modal-title">${escapeHtml(titleText)}</h3>
          </div>
          ${isRequiredUpdate ? '' : '<button type="button" class="rp-top-banner-close" data-rn-close="1" aria-label="关闭">×</button>'}
        </div>
        <div class="rn-modal-body">
          ${summaryText ? `<p class="rn-modal-summary">${escapeHtml(summaryText)}</p>` : ''}
          ${renderChangeItemsHtml(data.changes)}
        </div>
        <div class="rn-modal-foot">
          ${isRequiredUpdate
            ? '<button type="button" class="primary-button" data-rn-reload="1">立即刷新进入新版本</button>'
            : '<button type="button" class="primary-button" data-rn-ack="1">我知道了</button>'}
        </div>
      </div>
    `;
    document.body.appendChild(backdrop);

    if (isRequiredUpdate) {
      backdrop.querySelector('[data-rn-reload]')?.addEventListener('click', () => {
        markToastDismissed(makeReleaseToastKey(data));
        window.location.reload();
      });
    } else {
      const closeAndMarkSeen = () => {
        markNoticeSeen(data.version);
        markToastDismissed(makeReleaseToastKey(data));
        const toast = document.getElementById(RN_TOAST_ID);
        if (toast) toast.remove();
        backdrop.remove();
      };
      backdrop.querySelector('[data-rn-ack]')?.addEventListener('click', closeAndMarkSeen);
      backdrop.querySelector('[data-rn-close]')?.addEventListener('click', closeAndMarkSeen);
      backdrop.addEventListener('click', (e) => {
        if (e.target === backdrop) closeAndMarkSeen();
      });
    }
  }

  function showOptionalUpdateToast(data) {
    const key = makeReleaseToastKey(data);
    if (isToastDismissed(key)) return;
    const modal = document.getElementById(RN_MODAL_ID);
    if (modal && modal.getAttribute('data-rn-ver') === String(data.version || '')) return;
    let el = document.getElementById(RN_TOAST_ID);
    if (el && el.getAttribute('data-rn-key') === key) return;
    if (el) el.remove();

    el = document.createElement('aside');
    el.id = RN_TOAST_ID;
    el.className = 'rn-toast' + (document.getElementById(PILL_ID) ? ' is-stacked' : '');
    el.setAttribute('role', 'status');
    el.setAttribute('data-rn-key', key);
    const previewDesc = data.summary || (Array.isArray(data.changes) && data.changes[0]?.description) || '发现新版本资源，刷新页面即可体验最新内容。';
    el.innerHTML = `
      <div class="rn-toast-head">
        <div class="rn-toast-title">
          <span class="rn-ver-badge">v${escapeHtml(data.version || '')}</span>
          <span>发现新版本</span>
        </div>
        <button type="button" class="rp-top-banner-close" data-rn-dismiss="1" aria-label="稍后">×</button>
      </div>
      <p class="rn-toast-desc">${escapeHtml(previewDesc)}</p>
      <div class="rn-toast-actions">
        <button type="button" class="secondary-button gt-btn-xs" data-rn-dismiss="1">稍后</button>
        <button type="button" class="primary-button gt-btn-xs" data-rn-reload="1">立即刷新</button>
      </div>
    `;
    document.body.appendChild(el);
    el.querySelectorAll('[data-rn-dismiss]').forEach((btn) => {
      btn.addEventListener('click', () => {
        markToastDismissed(key);
        el.remove();
      });
    });
    el.querySelector('[data-rn-reload]')?.addEventListener('click', () => {
      markToastDismissed(key);
      window.location.reload();
    });
  }

  function syncDisplayedAppVersion(version) {
    if (!version) return;
    const label = version.startsWith('v') ? version : `v${version}`;
    const infoNav = document.querySelector('a.nav-item[href="/information"]');
    if (infoNav) {
      const small = infoNav.querySelector('small');
      if (small && small.textContent !== label) small.textContent = label;
      const expectedTitle = `信息，当前版本 ${label}`;
      if (infoNav.getAttribute('title') !== expectedTitle) {
        infoNav.setAttribute('title', expectedTitle);
        infoNav.setAttribute('aria-label', expectedTitle);
      }
    }
  }

  async function fetchReleaseNotice(isInitial) {
    if (releaseFetchInFlight) return;
    releaseFetchInFlight = true;
    try {
      const res = await fetch('/api/meta/frontend-release', { cache: 'no-store', credentials: 'include' });
      if (!res.ok) return;
      const data = await res.json();
      if (!data || typeof data.version !== 'string') return;
      currentReleaseData = data;
      syncDisplayedAppVersion(data.version);

      const remoteUpdatedAt = String(data.updatedAt || '');
      const remoteUpdatedAtMs = parseReleaseTimeMs(remoteUpdatedAt);

      if (initialReleaseVersion === null) {
        initialReleaseVersion = data.version;
        initialReleaseUpdatedAt = remoteUpdatedAt;
        initialReleaseUpdatedAtMs = remoteUpdatedAtMs;
      }

      // 1. Online update prompt when server version changes or updatedAt strictly advances
      const versionChanged = data.version !== initialReleaseVersion;
      const updatedAtAdvanced = remoteUpdatedAtMs > 0
        ? (initialReleaseUpdatedAtMs > 0 ? remoteUpdatedAtMs > initialReleaseUpdatedAtMs : true)
        : (initialReleaseUpdatedAt !== null && remoteUpdatedAt !== '' && remoteUpdatedAt !== initialReleaseUpdatedAt);
      const hasRemoteChange = versionChanged || updatedAtAdvanced;

      if (!isInitial && hasRemoteChange) {
        if (data.updatePolicy === 'required') {
          pendingRemoteUpdate = true;
          const toast = document.getElementById(RN_TOAST_ID);
          if (toast) toast.remove();
          showReleaseModal(data, true);
          return;
        }
        if (data.updatePolicy === 'optional') {
          pendingRemoteUpdate = true;
          showOptionalUpdateToast(data);
          return;
        }
      }

      // 2. Post-login update announcement popup (once per version per browser, with in-memory fallback)
      if (shouldShowReleaseNoticeModal(data)) {
        showReleaseModal(data, false);
      }
    } catch {
      // ignore
    } finally {
      releaseFetchInFlight = false;
    }
  }
})();
