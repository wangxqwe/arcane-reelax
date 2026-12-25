import { randomInt } from 'node:crypto';
import { eq, sql } from 'drizzle-orm';
import { db } from '../db/client.js';
import * as schema from '../db/schema.js';
import { AppError } from '../util/errors.js';
import { withPlayerLock } from './playerLock.js';
import { loadReincarnationRoundMap } from './reincarnationDisplay.js';
import { loadEquippedAvatarFrameMap } from './avatarFrames.js';
import { resolveAvatarInfo } from './customAvatar.js';

export type LotteryStatus = 'open' | 'drawing' | 'drawn' | 'cancelled';
export type LotteryEntryMode = 'enroll' | 'auto_active';
export type LotteryBadgeColor = 'gold' | 'violet' | 'cyan' | 'emerald' | 'rose';

export interface LotteryRewardPayload {
  gold: number;
  relics: number;
  fragments: number;
  chestId: string | null;
  chestQuantity: number;
  itemId: string | null;
  itemQuantity: number;
  customText: string;
}

export interface LotteryTier {
  id: string;
  name: string;
  winnerCount: number;
  badgeColor: LotteryBadgeColor;
  rewards: LotteryRewardPayload;
}

export interface LotteryCandidate {
  playerId: string;
  ticketNo: number | null;
}

export interface SelectedLotteryWinner {
  playerId: string;
  ticketNo: number | null;
  tierId: string;
  tierName: string;
  tierRank: number;
  tierBadgeColor: LotteryBadgeColor;
  rewards: LotteryRewardPayload;
  rewardText: string;
}

export const LOTTERY_CHEST_LABELS: Record<string, string> = {
  rusted_gear_chest: '锈蚀宝箱',
  mysterious_gear_chest: '神话宝箱',
  arcane_gear_chest: '奥术宝箱',
};

export const LOTTERY_ITEM_LABELS: Record<string, string> = {
  furnace_carbon: '炉岩碳',
  legendary_gear_crystal: '传说结晶',
  mythic_gear_crystal: '神话结晶',
  exotic_gear_crystal: '奇异结晶',
  relic_fragment_gift_box: '遗物碎片礼盒',
  arcane_guidance: '奥秘指引',
  event_red_packet: '活动红包',
};

const VALID_BADGE_COLORS = new Set<LotteryBadgeColor>(['gold', 'violet', 'cyan', 'emerald', 'rose']);
const DEFAULT_BADGE_ORDER: LotteryBadgeColor[] = ['gold', 'violet', 'cyan', 'emerald', 'rose'];

let tablesEnsured = false;
let ensurePromise: Promise<void> | null = null;

export async function ensureLotteryTables(): Promise<void> {
  if (tablesEnsured) return;
  if (!ensurePromise) {
    ensurePromise = (async () => {
      await db.execute(sql`
        CREATE TABLE IF NOT EXISTS lottery_events (
          id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
          title VARCHAR(100) NOT NULL,
          description TEXT NOT NULL DEFAULT '',
          status VARCHAR(20) NOT NULL DEFAULT 'open',
          entry_mode VARCHAR(24) NOT NULL DEFAULT 'enroll',
          min_level INTEGER NOT NULL DEFAULT 1,
          min_reincarnation INTEGER NOT NULL DEFAULT 0,
          auto_popup BOOLEAN NOT NULL DEFAULT true,
          starts_at TIMESTAMPTZ NOT NULL DEFAULT now(),
          draw_at TIMESTAMPTZ NOT NULL,
          drawn_at TIMESTAMPTZ,
          tiers JSONB NOT NULL DEFAULT '[]'::jsonb,
          created_by VARCHAR(64) NOT NULL DEFAULT 'admin',
          created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
          updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
        )
      `);
      await db.execute(sql`
        CREATE INDEX IF NOT EXISTS lottery_events_status_draw_idx
        ON lottery_events (status, draw_at)
      `);
      await db.execute(sql`
        CREATE TABLE IF NOT EXISTS lottery_entries (
          lottery_id UUID NOT NULL REFERENCES lottery_events(id) ON DELETE CASCADE,
          player_id UUID NOT NULL REFERENCES players(id) ON DELETE CASCADE,
          ticket_no INTEGER NOT NULL,
          joined_at TIMESTAMPTZ NOT NULL DEFAULT now(),
          PRIMARY KEY (lottery_id, player_id)
        )
      `);
      await db.execute(sql`
        CREATE INDEX IF NOT EXISTS lottery_entries_lottery_ticket_idx
        ON lottery_entries (lottery_id, ticket_no)
      `);
      await db.execute(sql`
        CREATE TABLE IF NOT EXISTS lottery_winners (
          id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
          lottery_id UUID NOT NULL REFERENCES lottery_events(id) ON DELETE CASCADE,
          player_id UUID NOT NULL REFERENCES players(id) ON DELETE CASCADE,
          tier_id VARCHAR(64) NOT NULL,
          tier_name VARCHAR(64) NOT NULL,
          tier_rank INTEGER NOT NULL,
          tier_badge_color VARCHAR(24) NOT NULL DEFAULT 'gold',
          ticket_no INTEGER,
          rewards JSONB NOT NULL DEFAULT '{}'::jsonb,
          reward_text TEXT NOT NULL DEFAULT '',
          reward_granted BOOLEAN NOT NULL DEFAULT false,
          granted_at TIMESTAMPTZ,
          created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
          UNIQUE (lottery_id, player_id)
        )
      `);
      await db.execute(sql`
        CREATE INDEX IF NOT EXISTS lottery_winners_lottery_rank_idx
        ON lottery_winners (lottery_id, tier_rank, created_at)
      `);
      tablesEnsured = true;
    })().catch((err) => {
      ensurePromise = null;
      throw err;
    });
  }
  await ensurePromise;
}

function clampInt(raw: unknown, min: number, max: number, fallback = 0): number {
  const n = Math.floor(Number(raw));
  if (!Number.isFinite(n)) return fallback;
  return Math.max(min, Math.min(max, n));
}

export function normalizeLotteryReward(raw: any): LotteryRewardPayload {
  const obj = raw && typeof raw === 'object' ? raw : {};
  const gold = clampInt(obj.gold, 0, 100_000_000_000, 0);
  const relics = clampInt(obj.relics, 0, 100_000_000, 0);
  const fragments = clampInt(obj.fragments, 0, 100_000_000, 0);
  const chestIdRaw = typeof obj.chestId === 'string' && obj.chestId.trim() ? obj.chestId.trim() : null;
  const chestId = chestIdRaw && Object.prototype.hasOwnProperty.call(LOTTERY_CHEST_LABELS, chestIdRaw) ? chestIdRaw : null;
  const chestQuantity = chestId ? clampInt(obj.chestQuantity, 0, 10_000, 0) : 0;
  const itemIdRaw = typeof obj.itemId === 'string' && obj.itemId.trim() ? obj.itemId.trim() : null;
  const itemId = itemIdRaw && Object.prototype.hasOwnProperty.call(LOTTERY_ITEM_LABELS, itemIdRaw) ? itemIdRaw : null;
  const itemQuantity = itemId ? clampInt(obj.itemQuantity, 0, 100_000, 0) : 0;
  const customText = typeof obj.customText === 'string' ? obj.customText.trim().slice(0, 160) : '';
  return {
    gold,
    relics,
    fragments,
    chestId: chestQuantity > 0 ? chestId : null,
    chestQuantity: chestId ? chestQuantity : 0,
    itemId: itemQuantity > 0 ? itemId : null,
    itemQuantity: itemId ? itemQuantity : 0,
    customText,
  };
}

export function hasAnyLotteryReward(r: LotteryRewardPayload): boolean {
  return (
    r.gold > 0
    || r.relics > 0
    || r.fragments > 0
    || (Boolean(r.chestId) && r.chestQuantity > 0)
    || (Boolean(r.itemId) && r.itemQuantity > 0)
    || r.customText.length > 0
  );
}

export function formatLotteryRewardText(r: LotteryRewardPayload): string {
  const parts: string[] = [];
  if (r.gold > 0) parts.push(`${r.gold.toLocaleString('zh-CN')} 金币`);
  if (r.relics > 0) parts.push(`${r.relics.toLocaleString('zh-CN')} 遗物`);
  if (r.fragments > 0) parts.push(`${r.fragments.toLocaleString('zh-CN')} 奥秘碎片`);
  if (r.chestId && r.chestQuantity > 0) {
    parts.push(`${LOTTERY_CHEST_LABELS[r.chestId] ?? r.chestId} ×${r.chestQuantity}`);
  }
  if (r.itemId && r.itemQuantity > 0) {
    parts.push(`${LOTTERY_ITEM_LABELS[r.itemId] ?? r.itemId} ×${r.itemQuantity}`);
  }
  if (r.customText) parts.push(r.customText);
  return parts.length > 0 ? parts.join(' + ') : '幸运奖';
}

export function normalizeLotteryTiers(rawTiers: unknown): LotteryTier[] {
  if (!Array.isArray(rawTiers) || rawTiers.length === 0) {
    throw new AppError('LOTTERY_INVALID_TIERS', '请至少配置一个奖项档次。', 400);
  }
  if (rawTiers.length > 8) {
    throw new AppError('LOTTERY_INVALID_TIERS', '最多支持 8 个奖项档次。', 400);
  }
  const seenIds = new Set<string>();
  const normalized: LotteryTier[] = [];
  for (let i = 0; i < rawTiers.length; i += 1) {
    const entry: any = rawTiers[i];
    if (!entry || typeof entry !== 'object') {
      throw new AppError('LOTTERY_INVALID_TIERS', `第 ${i + 1} 个奖项格式无效。`, 400);
    }
    const name = typeof entry.name === 'string' ? entry.name.trim().slice(0, 48) : '';
    if (!name) {
      throw new AppError('LOTTERY_INVALID_TIERS', `第 ${i + 1} 个奖项名称不能为空。`, 400);
    }
    const winnerCount = clampInt(entry.winnerCount, 0, 500, 0);
    if (winnerCount < 1) {
      throw new AppError('LOTTERY_INVALID_TIERS', `奖项「${name}」的中奖人数至少为 1 人。`, 400);
    }
    const rawColor = String(entry.badgeColor ?? '');
    const badgeColor: LotteryBadgeColor = VALID_BADGE_COLORS.has(rawColor as LotteryBadgeColor)
      ? (rawColor as LotteryBadgeColor)
      : DEFAULT_BADGE_ORDER[i % DEFAULT_BADGE_ORDER.length]!;
    const rewards = normalizeLotteryReward(entry.rewards ?? entry);
    if (!hasAnyLotteryReward(rewards)) {
      throw new AppError('LOTTERY_INVALID_TIERS', `奖项「${name}」请至少设置一项奖励或奖品说明。`, 400);
    }
    let id = typeof entry.id === 'string' && entry.id.trim()
      ? entry.id.trim().slice(0, 48)
      : `tier_${i + 1}`;
    if (seenIds.has(id)) id = `tier_${i + 1}_${seenIds.size}`;
    seenIds.add(id);
    normalized.push({ id, name, winnerCount, badgeColor, rewards });
  }
  return normalized;
}

/**
 * Unbiased Fisher-Yates shuffle + hierarchical no-replacement draw.
 * Draws highest tier first so top prizes are always prioritized when participants < total slots.
 */
export function selectLotteryWinners(
  candidates: ReadonlyArray<LotteryCandidate>,
  tiers: ReadonlyArray<LotteryTier>,
  randIntExclusive: (maxExclusive: number) => number = (max) => randomInt(max),
): SelectedLotteryWinner[] {
  const uniqueMap = new Map<string, LotteryCandidate>();
  for (const c of candidates) {
    if (c.playerId && !uniqueMap.has(c.playerId)) {
      uniqueMap.set(c.playerId, c);
    }
  }
  const pool = Array.from(uniqueMap.values());
  if (pool.length === 0 || tiers.length === 0) return [];

  for (let i = pool.length - 1; i > 0; i -= 1) {
    const j = Math.max(0, Math.min(i, Math.floor(randIntExclusive(i + 1))));
    const tmp = pool[i]!;
    pool[i] = pool[j]!;
    pool[j] = tmp;
  }

  const winners: SelectedLotteryWinner[] = [];
  let cursor = 0;
  for (let tIdx = 0; tIdx < tiers.length; tIdx += 1) {
    const tier = tiers[tIdx]!;
    const rewardText = formatLotteryRewardText(tier.rewards);
    const take = Math.min(tier.winnerCount, pool.length - cursor);
    for (let k = 0; k < take; k += 1) {
      const picked = pool[cursor++]!;
      winners.push({
        playerId: picked.playerId,
        ticketNo: picked.ticketNo,
        tierId: tier.id,
        tierName: tier.name,
        tierRank: tIdx + 1,
        tierBadgeColor: tier.badgeColor,
        rewards: tier.rewards,
        rewardText,
      });
    }
    if (cursor >= pool.length) break;
  }
  return winners;
}

async function grantLotteryRewardToPlayer(playerId: string, rewards: LotteryRewardPayload): Promise<void> {
  const needsWrite =
    rewards.gold > 0
    || rewards.relics > 0
    || rewards.fragments > 0
    || (Boolean(rewards.chestId) && rewards.chestQuantity > 0)
    || (Boolean(rewards.itemId) && rewards.itemQuantity > 0);
  if (!needsWrite) return;

  await withPlayerLock(playerId, async (tx) => {
    if (rewards.gold > 0 || rewards.relics > 0 || rewards.fragments > 0) {
      await tx
        .update(schema.players)
        .set({
          gold: sql`${schema.players.gold} + ${rewards.gold}`,
          relics: sql`${schema.players.relics} + ${rewards.relics}`,
          fragments: sql`${schema.players.fragments} + ${rewards.fragments}`,
        })
        .where(eq(schema.players.id, playerId));
    }
    if (rewards.chestId && rewards.chestQuantity > 0) {
      await tx
        .insert(schema.playerChests)
        .values({ playerId, chestId: rewards.chestId, quantity: rewards.chestQuantity })
        .onConflictDoUpdate({
          target: [schema.playerChests.playerId, schema.playerChests.chestId],
          set: { quantity: sql`${schema.playerChests.quantity} + ${rewards.chestQuantity}` },
        });
    }
    if (rewards.itemId && rewards.itemQuantity > 0) {
      const key = `player-items:${playerId}`;
      const row = (await tx.select().from(schema.globalSettings).where(eq(schema.globalSettings.key, key)))[0];
      const counts = row?.value && typeof row.value === 'object' ? { ...(row.value as Record<string, number>) } : {};
      counts[rewards.itemId] = Number(counts[rewards.itemId] ?? 0) + rewards.itemQuantity;
      await tx
        .insert(schema.globalSettings)
        .values({ key, value: counts })
        .onConflictDoUpdate({
          target: schema.globalSettings.key,
          set: { value: counts, updatedAt: new Date() },
        });
    }
  });
}

function toIso(v: unknown): string | null {
  if (!v) return null;
  const d = v instanceof Date ? v : new Date(String(v));
  return Number.isNaN(d.getTime()) ? null : d.toISOString();
}

function parseStoredTiers(raw: unknown): LotteryTier[] {
  const arr = Array.isArray(raw) ? raw : [];
  const out: LotteryTier[] = [];
  for (let i = 0; i < arr.length; i += 1) {
    const t: any = arr[i];
    if (!t || typeof t !== 'object') continue;
    const rawColor = String(t.badgeColor ?? '');
    const badgeColor: LotteryBadgeColor = VALID_BADGE_COLORS.has(rawColor as LotteryBadgeColor)
      ? (rawColor as LotteryBadgeColor)
      : DEFAULT_BADGE_ORDER[i % DEFAULT_BADGE_ORDER.length]!;
    out.push({
      id: String(t.id ?? `tier_${i + 1}`),
      name: String(t.name ?? `奖项 ${i + 1}`),
      winnerCount: clampInt(t.winnerCount, 1, 500, 1),
      badgeColor,
      rewards: normalizeLotteryReward(t.rewards),
    });
  }
  return out;
}

export interface CreateLotteryInput {
  title: string;
  description?: string;
  entryMode?: LotteryEntryMode;
  minLevel?: number;
  minReincarnation?: number;
  autoPopup?: boolean;
  durationMinutes?: number;
  drawAt?: string | null;
  tiers: unknown[];
}

export async function createLotteryEvent(input: CreateLotteryInput, actor: string) {
  await ensureLotteryTables();
  const title = String(input.title ?? '').trim().slice(0, 100);
  if (!title) {
    throw new AppError('LOTTERY_INVALID_TITLE', '请填写抽奖活动标题。', 400);
  }
  const description = String(input.description ?? '').trim().slice(0, 600);
  const entryMode: LotteryEntryMode = input.entryMode === 'auto_active' ? 'auto_active' : 'enroll';
  const minLevel = clampInt(input.minLevel, 1, 100_000, 1);
  const minReincarnation = clampInt(input.minReincarnation, 0, 1000, 0);
  const autoPopup = input.autoPopup !== false;
  const tiers = normalizeLotteryTiers(input.tiers);

  let drawAtDate: Date;
  if (input.drawAt && String(input.drawAt).trim()) {
    const parsed = new Date(String(input.drawAt).trim());
    if (Number.isNaN(parsed.getTime())) {
      throw new AppError('LOTTERY_INVALID_TIME', '开奖时间格式无效。', 400);
    }
    if (parsed.getTime() <= Date.now() + 15_000) {
      throw new AppError('LOTTERY_INVALID_TIME', '开奖时间必须晚于当前时间至少 15 秒。', 400);
    }
    drawAtDate = parsed;
  } else {
    const durationMin = clampInt(input.durationMinutes, 1, 10080, 10);
    drawAtDate = new Date(Date.now() + durationMin * 60_000);
  }

  const res = await db.execute(sql`
    INSERT INTO lottery_events (
      title, description, status, entry_mode, min_level, min_reincarnation,
      auto_popup, starts_at, draw_at, tiers, created_by
    ) VALUES (
      ${title},
      ${description},
      'open',
      ${entryMode},
      ${minLevel},
      ${minReincarnation},
      ${autoPopup},
      now(),
      ${drawAtDate.toISOString()}::timestamptz,
      ${JSON.stringify(tiers)}::jsonb,
      ${actor.slice(0, 64)}
    )
    RETURNING *
  `);
  const row: any = (res as any).rows?.[0];
  return formatLotterySummary(row, {
    participantCount: 0,
    winners: [],
    myEntry: null,
    myWin: null,
  });
}

async function loadEligibleAutoActiveCandidates(
  minLevel: number,
  minReincarnation: number,
  lotteryId: string,
): Promise<LotteryCandidate[]> {
  const res = await db.execute(sql`
    SELECT DISTINCT p.id AS player_id, le.ticket_no
    FROM players p
    JOIN accounts a ON a.id = p.account_id
    LEFT JOIN player_reincarnations pr ON pr.player_id = p.id
    LEFT JOIN lottery_entries le ON le.lottery_id = ${lotteryId}::uuid AND le.player_id = p.id
    WHERE a.email NOT LIKE '%@bot.reelax.local'
      AND a.email NOT LIKE '%@system.reelax.local'
      AND (
        COALESCE(pr.round, 0) > ${minReincarnation}
        OR (COALESCE(pr.round, 0) = ${minReincarnation} AND p.level >= ${minLevel})
      )
      AND (
        le.player_id IS NOT NULL
        OR EXISTS (
          SELECT 1 FROM fishing_runs fr
          WHERE fr.player_id = p.id
            AND fr.last_sync_at >= (NOW() AT TIME ZONE 'UTC') - INTERVAL '24 hours'
        )
        OR EXISTS (
          SELECT 1 FROM player_login_logs ll
          WHERE ll.player_id = p.id
            AND ll.created_at >= (NOW() AT TIME ZONE 'UTC') - INTERVAL '24 hours'
        )
        OR EXISTS (
          SELECT 1 FROM sessions s
          WHERE s.account_id = p.account_id
            AND s.expires_at > (NOW() AT TIME ZONE 'UTC')
        )
      )
  `);
  const rows: any[] = (res as any).rows ?? [];
  return rows.map((r) => ({
    playerId: String(r.player_id),
    ticketNo: r.ticket_no != null ? Number(r.ticket_no) : null,
  }));
}

async function countEligibleAutoActivePlayers(minLevel: number, minReincarnation: number, lotteryId: string): Promise<number> {
  const candidates = await loadEligibleAutoActiveCandidates(minLevel, minReincarnation, lotteryId);
  return candidates.length;
}

export async function drawLotteryById(lotteryId: string): Promise<{ drawn: boolean; winnerCount: number }> {
  await ensureLotteryTables();
  // Atomic CAS so concurrent workers or manual draw button can never double-draw.
  const claimRes = await db.execute(sql`
    UPDATE lottery_events
    SET status = 'drawing', updated_at = now()
    WHERE id = ${lotteryId}::uuid AND status = 'open'
    RETURNING *
  `);
  const eventRow: any = (claimRes as any).rows?.[0];
  if (!eventRow) {
    return { drawn: false, winnerCount: 0 };
  }

  try {
    const tiers = parseStoredTiers(eventRow.tiers);
    const entryMode: LotteryEntryMode = eventRow.entry_mode === 'auto_active' ? 'auto_active' : 'enroll';
    const minLevel = Number(eventRow.min_level ?? 1);
    const minReincarnation = Number(eventRow.min_reincarnation ?? 0);

    let candidates: LotteryCandidate[];
    if (entryMode === 'auto_active') {
      candidates = await loadEligibleAutoActiveCandidates(minLevel, minReincarnation, lotteryId);
    } else {
      const entryRes = await db.execute(sql`
        SELECT le.player_id, le.ticket_no
        FROM lottery_entries le
        JOIN players p ON p.id = le.player_id
        JOIN accounts a ON a.id = p.account_id
        WHERE le.lottery_id = ${lotteryId}::uuid
          AND a.email NOT LIKE '%@bot.reelax.local'
          AND a.email NOT LIKE '%@system.reelax.local'
        ORDER BY le.ticket_no ASC
      `);
      candidates = ((entryRes as any).rows ?? []).map((r: any) => ({
        playerId: String(r.player_id),
        ticketNo: r.ticket_no != null ? Number(r.ticket_no) : null,
      }));
    }

    const winners = selectLotteryWinners(candidates, tiers);

    for (const w of winners) {
      await db.execute(sql`
        INSERT INTO lottery_winners (
          lottery_id, player_id, tier_id, tier_name, tier_rank, tier_badge_color,
          ticket_no, rewards, reward_text, reward_granted
        ) VALUES (
          ${lotteryId}::uuid,
          ${w.playerId}::uuid,
          ${w.tierId},
          ${w.tierName},
          ${w.tierRank},
          ${w.tierBadgeColor},
          ${w.ticketNo},
          ${JSON.stringify(w.rewards)}::jsonb,
          ${w.rewardText},
          false
        )
        ON CONFLICT (lottery_id, player_id) DO NOTHING
      `);
    }

    // Mark event drawn before crediting rewards so status transitions cleanly even if a single player credit retries.
    await db.execute(sql`
      UPDATE lottery_events
      SET status = 'drawn', drawn_at = now(), updated_at = now()
      WHERE id = ${lotteryId}::uuid
    `);

    // Grant rewards safely per winner using player advisory lock.
    for (const w of winners) {
      try {
        await grantLotteryRewardToPlayer(w.playerId, w.rewards);
        await db.execute(sql`
          UPDATE lottery_winners
          SET reward_granted = true, granted_at = now()
          WHERE lottery_id = ${lotteryId}::uuid AND player_id = ${w.playerId}::uuid
        `);
      } catch (err) {
        console.error('[lottery] failed to grant reward to winner', { lotteryId, playerId: w.playerId, err });
      }
    }

    console.log('[lottery] drawn event', { lotteryId, title: eventRow.title, candidates: candidates.length, winners: winners.length });
    return { drawn: true, winnerCount: winners.length };
  } catch (err) {
    // Roll back to open if we failed before drawing completed so next tick can recover.
    await db.execute(sql`
      UPDATE lottery_events
      SET status = 'open', updated_at = now()
      WHERE id = ${lotteryId}::uuid AND status = 'drawing'
    `).catch(() => {});
    throw err;
  }
}

export async function tickDueLotteries(): Promise<number> {
  await ensureLotteryTables();
  const dueRes = await db.execute(sql`
    SELECT id FROM lottery_events
    WHERE status = 'open' AND draw_at <= now()
    ORDER BY draw_at ASC
    LIMIT 10
  `);
  const rows: any[] = (dueRes as any).rows ?? [];
  let drawnCount = 0;
  for (const row of rows) {
    try {
      const result = await drawLotteryById(String(row.id));
      if (result.drawn) drawnCount += 1;
    } catch (err) {
      console.error('[lottery] tick draw error', { lotteryId: row.id, err });
    }
  }
  return drawnCount;
}

export async function cancelLotteryById(lotteryId: string): Promise<void> {
  await ensureLotteryTables();
  const res = await db.execute(sql`
    UPDATE lottery_events
    SET status = 'cancelled', updated_at = now()
    WHERE id = ${lotteryId}::uuid AND status = 'open'
    RETURNING id
  `);
  if (!((res as any).rows?.length > 0)) {
    throw new AppError('LOTTERY_CANNOT_CANCEL', '抽奖不存在或已开奖/已取消。', 400);
  }
}

export async function deleteLotteryById(lotteryId: string): Promise<void> {
  await ensureLotteryTables();
  const res = await db.execute(sql`
    DELETE FROM lottery_events
    WHERE id = ${lotteryId}::uuid AND status IN ('drawn', 'cancelled')
    RETURNING id
  `);
  if (!((res as any).rows?.length > 0)) {
    throw new AppError('LOTTERY_CANNOT_DELETE', '仅可删除已开奖或已取消的抽奖记录。', 400);
  }
}

export async function joinLotteryEvent(lotteryId: string, playerId: string) {
  await ensureLotteryTables();
  const evRes = await db.execute(sql`
    SELECT * FROM lottery_events WHERE id = ${lotteryId}::uuid LIMIT 1
  `);
  const ev: any = (evRes as any).rows?.[0];
  if (!ev) throw new AppError('LOTTERY_NOT_FOUND', '该抽奖活动不存在。', 404);
  if (ev.status !== 'open') throw new AppError('LOTTERY_CLOSED', '该抽奖活动已结束或已取消。', 400);
  const drawAtMs = new Date(ev.draw_at).getTime();
  if (Number.isFinite(drawAtMs) && drawAtMs <= Date.now()) {
    await drawLotteryById(lotteryId);
    throw new AppError('LOTTERY_CLOSED', '倒计时已结束，正在开奖，请刷新查看中奖名单。', 400);
  }

  const playerRow = (await db
    .select({
      id: schema.players.id,
      level: schema.players.level,
      accountId: schema.players.accountId,
    })
    .from(schema.players)
    .where(eq(schema.players.id, playerId))
    .limit(1))[0];
  if (!playerRow) throw new AppError('PLAYER_NOT_FOUND', '玩家不存在。', 404);

  const minLevel = Number(ev.min_level ?? 1);
  const minReinc = Number(ev.min_reincarnation ?? 0);
  const reincMap = await loadReincarnationRoundMap([playerId]);
  const playerReinc = reincMap.get(playerId) ?? 0;

  if (playerReinc < minReinc || (playerReinc === minReinc && playerRow.level < minLevel)) {
    const reqText = minReinc > 0 ? `${minReinc}转 Lv.${minLevel}` : `Lv.${minLevel}`;
    throw new AppError('LOTTERY_INELIGIBLE', `参与门槛为 ${reqText}，当前暂未满足条件。`, 400);
  }

  // Assign deterministic sequential ticket number inside a lock keyed on the lottery ID.
  const ticketNo = await db.transaction(async (tx) => {
    await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtext(${`lottery-join:${lotteryId}`})::bigint)`);
    const existingRes = await tx.execute(sql`
      SELECT ticket_no FROM lottery_entries
      WHERE lottery_id = ${lotteryId}::uuid AND player_id = ${playerId}::uuid
      LIMIT 1
    `);
    const existing: any = (existingRes as any).rows?.[0];
    if (existing) return Number(existing.ticket_no);

    const maxRes = await tx.execute(sql`
      SELECT COALESCE(MAX(ticket_no), 0)::int AS max_no
      FROM lottery_entries
      WHERE lottery_id = ${lotteryId}::uuid
    `);
    const nextNo = Number((maxRes as any).rows?.[0]?.max_no ?? 0) + 1;
    await tx.execute(sql`
      INSERT INTO lottery_entries (lottery_id, player_id, ticket_no)
      VALUES (${lotteryId}::uuid, ${playerId}::uuid, ${nextNo})
      ON CONFLICT (lottery_id, player_id) DO NOTHING
    `);
    return nextNo;
  });

  return {
    joined: true,
    ticketNo,
    overview: await getPlayerLotteryOverview(playerId),
  };
}

async function hydrateWinnersForLotteries(lotteryIds: string[], viewerPlayerId?: string) {
  const byLottery = new Map<string, any[]>();
  if (lotteryIds.length === 0) return byLottery;

  const winRes = await db.execute(sql`
    SELECT
      lw.id, lw.lottery_id, lw.player_id, lw.tier_id, lw.tier_name, lw.tier_rank,
      lw.tier_badge_color, lw.ticket_no, lw.rewards, lw.reward_text,
      lw.reward_granted, lw.granted_at,
      p.public_id, p.nickname, p.level, p.avatar_id, p.name_style_mode, p.name_style_colors
    FROM lottery_winners lw
    JOIN players p ON p.id = lw.player_id
    WHERE lw.lottery_id = ANY(${sql.raw(`ARRAY[${lotteryIds.map((id) => `'${id.replace(/'/g, '')}'::uuid`).join(',')}]`)})
    ORDER BY lw.tier_rank ASC, lw.created_at ASC
  `);
  const rows: any[] = (winRes as any).rows ?? [];
  if (rows.length === 0) return byLottery;

  const playerIds = rows.map((r) => String(r.player_id));
  const [reincMap, frameMap] = await Promise.all([
    loadReincarnationRoundMap(playerIds),
    loadEquippedAvatarFrameMap(playerIds),
  ]);

  for (const r of rows) {
    const lid = String(r.lottery_id);
    const pid = String(r.player_id);
    const frameId = frameMap.get(pid) ?? null;
    const avatarInfo = resolveAvatarInfo(r.avatar_id, null, frameId);
    const item = {
      id: String(r.id),
      playerId: pid,
      publicId: Number(r.public_id),
      nickname: String(r.nickname),
      level: Number(r.level ?? 1),
      reincarnationRound: reincMap.get(pid) ?? 0,
      avatarId: avatarInfo.id,
      avatarUrl: avatarInfo.imagePath,
      avatarFrameId: frameId,
      nameStyleMode: r.name_style_mode ?? 'default',
      nameStyleColors: Array.isArray(r.name_style_colors) ? r.name_style_colors : [],
      tierId: String(r.tier_id),
      tierName: String(r.tier_name),
      tierRank: Number(r.tier_rank ?? 1),
      tierBadgeColor: String(r.tier_badge_color ?? 'gold'),
      ticketNo: r.ticket_no != null ? Number(r.ticket_no) : null,
      rewards: normalizeLotteryReward(r.rewards),
      rewardText: String(r.reward_text || formatLotteryRewardText(normalizeLotteryReward(r.rewards))),
      rewardGranted: Boolean(r.reward_granted),
      grantedAt: toIso(r.granted_at),
      isMe: Boolean(viewerPlayerId && pid === viewerPlayerId),
    };
    const arr = byLottery.get(lid) ?? [];
    arr.push(item);
    byLottery.set(lid, arr);
  }
  return byLottery;
}

function formatLotterySummary(
  row: any,
  opts: {
    participantCount: number;
    winners: any[];
    myEntry: {
      joined: boolean;
      ticketNo: number | null;
      joinedAt: string | null;
      eligible: boolean;
      ineligibleReason: string | null;
    } | null;
    myWin: any | null;
  },
) {
  const tiers = parseStoredTiers(row.tiers).map((t, idx) => ({
    ...t,
    rank: idx + 1,
    rewardText: formatLotteryRewardText(t.rewards),
  }));
  const totalPrizeSlots = tiers.reduce((sum, t) => sum + t.winnerCount, 0);
  return {
    id: String(row.id),
    title: String(row.title ?? ''),
    description: String(row.description ?? ''),
    status: String(row.status ?? 'open') as LotteryStatus,
    entryMode: (row.entry_mode === 'auto_active' ? 'auto_active' : 'enroll') as LotteryEntryMode,
    minLevel: Number(row.min_level ?? 1),
    minReincarnation: Number(row.min_reincarnation ?? 0),
    autoPopup: Boolean(row.auto_popup),
    startsAt: toIso(row.starts_at),
    drawAt: toIso(row.draw_at),
    drawnAt: toIso(row.drawn_at),
    createdBy: String(row.created_by ?? 'admin'),
    createdAt: toIso(row.created_at),
    tiers,
    totalPrizeSlots,
    participantCount: opts.participantCount,
    winnerCount: opts.winners.length,
    winners: opts.winners,
    myEntry: opts.myEntry,
    myWin: opts.myWin,
  };
}

export async function listAdminLotteries(limit = 50) {
  await ensureLotteryTables();
  await tickDueLotteries();
  const safeLimit = clampInt(limit, 1, 100, 50);
  const evRes = await db.execute(sql`
    SELECT le.*,
      (SELECT COUNT(*)::int FROM lottery_entries e WHERE e.lottery_id = le.id) AS entry_count
    FROM lottery_events le
    ORDER BY
      CASE WHEN le.status = 'open' THEN 0 ELSE 1 END ASC,
      le.created_at DESC
    LIMIT ${safeLimit}
  `);
  const rows: any[] = (evRes as any).rows ?? [];
  const ids = rows.map((r) => String(r.id));
  const winnersByLottery = await hydrateWinnersForLotteries(ids);

  const items = [];
  for (const row of rows) {
    const id = String(row.id);
    let participantCount = Number(row.entry_count ?? 0);
    if (row.entry_mode === 'auto_active' && row.status === 'open') {
      participantCount = await countEligibleAutoActivePlayers(
        Number(row.min_level ?? 1),
        Number(row.min_reincarnation ?? 0),
        id,
      );
    }
    const winners = winnersByLottery.get(id) ?? [];
    items.push(formatLotterySummary(row, {
      participantCount,
      winners,
      myEntry: null,
      myWin: null,
    }));
  }
  return { items, serverTime: new Date().toISOString() };
}

export async function getPlayerLotteryOverview(playerId: string) {
  await ensureLotteryTables();
  // Settle any overdue open lottery immediately so players hitting 00:00:00 see results right away.
  await tickDueLotteries();

  const [openRes, recentDrawnRes, playerRowArr, reincMap] = await Promise.all([
    db.execute(sql`
      SELECT le.*,
        (SELECT COUNT(*)::int FROM lottery_entries e WHERE e.lottery_id = le.id) AS entry_count
      FROM lottery_events le
      WHERE le.status = 'open'
      ORDER BY le.draw_at ASC
      LIMIT 5
    `),
    db.execute(sql`
      SELECT le.*,
        (SELECT COUNT(*)::int FROM lottery_entries e WHERE e.lottery_id = le.id) AS entry_count
      FROM lottery_events le
      WHERE le.status = 'drawn'
      ORDER BY le.drawn_at DESC NULLS LAST, le.created_at DESC
      LIMIT 5
    `),
    db.select({ id: schema.players.id, level: schema.players.level })
      .from(schema.players)
      .where(eq(schema.players.id, playerId))
      .limit(1),
    loadReincarnationRoundMap([playerId]),
  ]);

  const openRows: any[] = (openRes as any).rows ?? [];
  const drawnRows: any[] = (recentDrawnRes as any).rows ?? [];
  const allRows = [...openRows, ...drawnRows];
  if (allRows.length === 0) {
    return { current: null, openList: [], recent: [], serverTime: new Date().toISOString() };
  }

  const playerLevel = Number(playerRowArr[0]?.level ?? 1);
  const playerReinc = reincMap.get(playerId) ?? 0;

  const allIds = allRows.map((r) => String(r.id));
  const [myEntriesRes, winnersByLottery] = await Promise.all([
    db.execute(sql`
      SELECT lottery_id, ticket_no, joined_at
      FROM lottery_entries
      WHERE player_id = ${playerId}::uuid
        AND lottery_id = ANY(${sql.raw(`ARRAY[${allIds.map((id) => `'${id.replace(/'/g, '')}'::uuid`).join(',')}]`)})
    `),
    hydrateWinnersForLotteries(drawnRows.map((r) => String(r.id)), playerId),
  ]);

  const myEntryMap = new Map<string, { ticketNo: number; joinedAt: string | null }>();
  for (const r of ((myEntriesRes as any).rows ?? [])) {
    myEntryMap.set(String(r.lottery_id), {
      ticketNo: Number(r.ticket_no),
      joinedAt: toIso(r.joined_at),
    });
  }

  const buildOne = async (row: any) => {
    const id = String(row.id);
    const minLevel = Number(row.min_level ?? 1);
    const minReinc = Number(row.min_reincarnation ?? 0);
    const eligible = playerReinc > minReinc || (playerReinc === minReinc && playerLevel >= minLevel);
    const reqText = minReinc > 0 ? `${minReinc}转 Lv.${minLevel}` : `Lv.${minLevel}`;
    const entry = myEntryMap.get(id);
    let participantCount = Number(row.entry_count ?? 0);
    if (row.entry_mode === 'auto_active' && row.status === 'open') {
      participantCount = await countEligibleAutoActivePlayers(minLevel, minReinc, id);
    }
    const winners = winnersByLottery.get(id) ?? [];
    const myWin = winners.find((w) => w.isMe) ?? null;
    return formatLotterySummary(row, {
      participantCount,
      winners,
      myEntry: {
        joined: Boolean(entry) || (row.entry_mode === 'auto_active' && eligible),
        ticketNo: entry?.ticketNo ?? null,
        joinedAt: entry?.joinedAt ?? null,
        eligible,
        ineligibleReason: eligible ? null : `需达到 ${reqText} 方可参与`,
      },
      myWin,
    });
  };

  const openList = [];
  for (const r of openRows) openList.push(await buildOne(r));
  const recent = [];
  for (const r of drawnRows) recent.push(await buildOne(r));

  // Choose current: active open lottery takes priority; otherwise most recent drawn lottery within 48h.
  let current = openList[0] ?? null;
  if (!current && recent[0]) {
    const drawnMs = Date.parse(recent[0].drawnAt || recent[0].drawAt || '');
    if (Number.isFinite(drawnMs) && Date.now() - drawnMs <= 48 * 3600_000) {
      current = recent[0];
    }
  }

  return {
    current,
    openList,
    recent,
    serverTime: new Date().toISOString(),
  };
}
