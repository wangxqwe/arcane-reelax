import { eq } from 'drizzle-orm';
import { db } from '../db/client.js';
import * as schema from '../db/schema.js';
import { AppError } from '../util/errors.js';

export type TideCompassStanceId = 'balanced' | 'enlightenment' | 'treasure' | 'titan' | 'seeker';

export interface TideCompassModifiers {
  xpMult: number;
  goldMult: number;
  gearWeightMult: number;
  chestWeightMult: number;
  relicWeightMult: number;
  highRarityWeightMult: number;
  weightMult: number;
  trophyRateMult: number;
}

export interface TideCompassStanceDef {
  id: TideCompassStanceId;
  name: string;
  shortName: string;
  tagline: string;
  benefitText: string;
  tradeoffText: string;
  modifiers: TideCompassModifiers;
}

export const TIDE_COMPASS_COOLDOWN_MS = 10 * 60_000; // 10 minutes

const DEFAULT_MODIFIERS: TideCompassModifiers = {
  xpMult: 1,
  goldMult: 1,
  gearWeightMult: 1,
  chestWeightMult: 1,
  relicWeightMult: 1,
  highRarityWeightMult: 1,
  weightMult: 1,
  trophyRateMult: 1,
};

export const TIDE_COMPASS_STANCES: readonly TideCompassStanceDef[] = [
  {
    id: 'balanced',
    name: '平潮指针',
    shortName: '平潮',
    tagline: '默认均衡姿态，无任何倾向修正',
    benefitText: '全项收益保持基准',
    tradeoffText: '无减益',
    modifiers: { ...DEFAULT_MODIFIERS },
  },
  {
    id: 'enlightenment',
    name: '悟道指针',
    shortName: '悟道',
    tagline: '冲级 / 转生快速练级流派',
    benefitText: '钓鱼经验 +8%',
    tradeoffText: '直接金币 -5%',
    modifiers: { ...DEFAULT_MODIFIERS, xpMult: 1.08, goldMult: 0.95 },
  },
  {
    id: 'treasure',
    name: '寻宝指针',
    shortName: '寻宝',
    tagline: '刷装备 / 攒宝箱与遗物流派',
    benefitText: '装备、宝箱与遗物权重 +10%',
    tradeoffText: '钓鱼经验 -5%',
    modifiers: { ...DEFAULT_MODIFIERS, gearWeightMult: 1.1, chestWeightMult: 1.1, relicWeightMult: 1.1, xpMult: 0.95 },
  },
  {
    id: 'titan',
    name: '巨物指针',
    shortName: '巨物',
    tagline: '冲海域鱼王榜 / 每周巨物赛流派',
    benefitText: '鱼体重 +8% · 巨物/传奇概率 +35%',
    tradeoffText: '直接金币 -5%',
    modifiers: { ...DEFAULT_MODIFIERS, weightMult: 1.08, trophyRateMult: 1.35, goldMult: 0.95 },
  },
  {
    id: 'seeker',
    name: '寻秘指针',
    shortName: '寻秘',
    tagline: '追梦传说 / 神话 / 奇异 / 奥秘流派',
    benefitText: '传说~奥秘鱼类权重 +8%',
    tradeoffText: '直接金币 -5%',
    modifiers: { ...DEFAULT_MODIFIERS, highRarityWeightMult: 1.08, goldMult: 0.95 },
  },
] as const;

const STANCE_MAP = new Map<TideCompassStanceId, TideCompassStanceDef>(
  TIDE_COMPASS_STANCES.map((s) => [s.id, s]),
);

export function tideCompassSettingKey(playerId: string): string {
  // global_settings.key is varchar(64); 13 + 36 (UUID) = 49 chars
  return `tide-compass:${playerId}`;
}

export function isValidTideCompassStance(id: unknown): id is TideCompassStanceId {
  return typeof id === 'string' && STANCE_MAP.has(id as TideCompassStanceId);
}

export function getTideCompassStance(id: unknown): TideCompassStanceDef {
  if (isValidTideCompassStance(id)) return STANCE_MAP.get(id)!;
  return STANCE_MAP.get('balanced')!;
}

export function getTideCompassModifiers(id: unknown): TideCompassModifiers {
  return getTideCompassStance(id).modifiers;
}

export interface PlayerTideCompassState {
  stanceId: TideCompassStanceId;
  switchedAt: string | null;
}

export function normalizePlayerTideCompassState(raw: any): PlayerTideCompassState {
  const stanceId: TideCompassStanceId = isValidTideCompassStance(raw?.stanceId) ? raw.stanceId : 'balanced';
  const switchedAt = typeof raw?.switchedAt === 'string' && Number.isFinite(Date.parse(raw.switchedAt))
    ? raw.switchedAt
    : null;
  return { stanceId, switchedAt };
}

export function computeTideCompassCooldown(
  state: PlayerTideCompassState,
  nowMs: number = Date.now(),
): { cooldownRemainingMs: number; nextSwitchAt: string | null } {
  // Switching away from default balanced stance has no cooldown
  if (state.stanceId === 'balanced' || !state.switchedAt) {
    return { cooldownRemainingMs: 0, nextSwitchAt: null };
  }
  const switchedMs = Date.parse(state.switchedAt);
  if (!Number.isFinite(switchedMs)) {
    return { cooldownRemainingMs: 0, nextSwitchAt: null };
  }
  const nextMs = switchedMs + TIDE_COMPASS_COOLDOWN_MS;
  const remaining = Math.max(0, nextMs - nowMs);
  return {
    cooldownRemainingMs: remaining,
    nextSwitchAt: remaining > 0 ? new Date(nextMs).toISOString() : null,
  };
}

export async function loadPlayerTideCompassState(
  playerId: string,
  conn: any = db,
): Promise<PlayerTideCompassState> {
  const row = (await conn
    .select()
    .from(schema.globalSettings)
    .where(eq(schema.globalSettings.key, tideCompassSettingKey(playerId))))[0];
  return normalizePlayerTideCompassState(row?.value);
}

export async function getPlayerTideCompassOverview(playerId: string, nowMs: number = Date.now()) {
  const state = await loadPlayerTideCompassState(playerId);
  const { cooldownRemainingMs, nextSwitchAt } = computeTideCompassCooldown(state, nowMs);
  const activeStance = getTideCompassStance(state.stanceId);
  return {
    activeStanceId: state.stanceId,
    activeStance,
    switchedAt: state.switchedAt,
    nextSwitchAt,
    cooldownRemainingMs,
    cooldownMs: TIDE_COMPASS_COOLDOWN_MS,
    stances: TIDE_COMPASS_STANCES,
    serverTime: new Date(nowMs).toISOString(),
  };
}

export async function switchPlayerTideCompass(
  playerId: string,
  stanceId: string,
  nowMs: number = Date.now(),
) {
  if (!isValidTideCompassStance(stanceId)) {
    throw new AppError('INVALID_COMPASS_STANCE', '无效的潮汐罗盘指针。', 400);
  }
  const current = await loadPlayerTideCompassState(playerId);
  if (current.stanceId === stanceId) {
    return getPlayerTideCompassOverview(playerId, nowMs);
  }
  // Returning to balanced is always instant; switching between non-balanced stances respects 10m cooldown
  if (stanceId !== 'balanced') {
    const { cooldownRemainingMs } = computeTideCompassCooldown(current, nowMs);
    if (cooldownRemainingMs > 0) {
      const mins = Math.ceil(cooldownRemainingMs / 60_000);
      throw new AppError(
        'COMPASS_COOLDOWN',
        `潮汐罗盘校准冷却中，约 ${mins} 分钟后可切换其他流派（可随时免费切回「平潮指针」）。`,
        400,
      );
    }
  }

  const nextState: PlayerTideCompassState = {
    stanceId,
    switchedAt: stanceId === 'balanced' ? null : new Date(nowMs).toISOString(),
  };
  const key = tideCompassSettingKey(playerId);
  await db
    .insert(schema.globalSettings)
    .values({ key, value: nextState })
    .onConflictDoUpdate({
      target: schema.globalSettings.key,
      set: { value: nextState, updatedAt: new Date(nowMs) },
    });

  return getPlayerTideCompassOverview(playerId, nowMs);
}
