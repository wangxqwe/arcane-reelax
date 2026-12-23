import { eq, inArray, sql } from 'drizzle-orm';
import { db } from '../db/client.js';
import * as schema from '../db/schema.js';
import { AppError } from '../util/errors.js';
import { withPlayerLock } from './playerLock.js';

export type AvatarFrameId =
  | 'tide_mist'
  | 'ember_flame'
  | 'chrono_orbit'
  | 'void_star'
  | 'omniverse_crown'
  | 'rift_sovereign'
  | 'snow_wreath'
  | 'aurora_antler'
  | 'eternal_night'
  | 'starlit_tree'
  | 'phantom_ripple'
  | 'glaze_prism'
  | 'abyss_eclipse'
  | 'aquarium_glass';

export interface AvatarFrameDefinition {
  id: AvatarFrameId;
  name: string;
  tier: 'rare' | 'epic' | 'legendary' | 'mythic' | 'exotic' | 'arcane';
  description: string;
  sourceLabel: string;
  temporary: boolean;
  stardustCost: number | null;
  sortOrder: number;
}

export const AVATAR_FRAMES: readonly AvatarFrameDefinition[] = [
  {
    id: 'tide_mist',
    name: '潮汐微光环',
    tier: 'rare',
    description: '淡青水韵微光轻拂头像边缘，如初入裂隙时的海雾微澜。',
    sourceLabel: '星尘商店兑换（400 裂隙星尘）',
    temporary: false,
    stardustCost: 400,
    sortOrder: 10,
  },
  {
    id: 'ember_flame',
    name: '永烬烈焰环',
    tier: 'epic',
    description: '暗金熔火环绕流转，辉映永烬熔炉不息的初火余晖。',
    sourceLabel: '星尘商店兑换（800 裂隙星尘）',
    temporary: false,
    stardustCost: 800,
    sortOrder: 20,
  },
  {
    id: 'chrono_orbit',
    name: '时镜流光环',
    tier: 'legendary',
    description: '银白与星蓝双色轨迹缓缓旋转，象征跨海回流的岁月之轮。',
    sourceLabel: '星尘商店兑换（1,200 裂隙星尘）',
    temporary: false,
    stardustCost: 1200,
    sortOrder: 30,
  },
  {
    id: 'void_star',
    name: '虚空星环',
    tier: 'mythic',
    description: '深紫星云与细碎星尘在头像周身缓缓律动，裂隙行者的至高印记。',
    sourceLabel: '虚空图鉴收集 18/21 自动解锁',
    temporary: false,
    stardustCost: null,
    sortOrder: 40,
  },
  {
    id: 'omniverse_crown',
    name: '万界归一环',
    tier: 'arcane',
    description: '七彩极光与双层虚空星纹交相辉映，唯有收齐全部 21 种裂隙异兽者方可加冕。',
    sourceLabel: '虚空图鉴收集 21/21 自动解锁',
    temporary: false,
    stardustCost: null,
    sortOrder: 50,
  },
  {
    id: 'rift_sovereign',
    name: '本周裂隙主宰',
    tier: 'exotic',
    description: '璀璨金紫双色皇冠光晕，仅属于上周虚空潮汐裂隙深潜榜前三名（有效期 7 天）。',
    sourceLabel: '每周深潜榜前 3 名自动授予（7 天）',
    temporary: true,
    stardustCost: null,
    sortOrder: 60,
  },
  {
    id: 'snow_wreath',
    name: '星雪花环',
    tier: 'epic',
    description: '霜蓝冰晶与冬青星光环绕头像旋转，纪念 2026 星雪极光夜的温暖共筑。',
    sourceLabel: '圣诞冬潮祭 · 圣诞树五阶宝箱或雪屋商店兑换',
    temporary: false,
    stardustCost: null,
    sortOrder: 70,
  },
  {
    id: 'aurora_antler',
    name: '极光驯鹿冠',
    tier: 'arcane',
    description: '翡翠极光与圣夜金辉交织成双层光冕，专属于点亮冬夜奇迹的圣诞收藏家。',
    sourceLabel: '圣诞冬潮祭 · 集齐 6/6 圣诞限定鱼或雪屋商店兑换',
    temporary: false,
    stardustCost: null,
    sortOrder: 80,
  },
  {
    id: 'eternal_night', name: '永恒圣夜', tier: 'arcane',
    description: '弯月托起紫晶，极光与星轨在漫长的圣夜中交错。',
    sourceLabel: '圣诞冬潮祭 · 累计极光许愿 100 次',
    temporary: false, stardustCost: null, sortOrder: 90,
  },
  {
    id: 'starlit_tree', name: '星耀圣诞树', tier: 'arcane',
    description: '金星照亮常青松枝，红宝石铃铛点缀其间。',
    sourceLabel: '圣诞冬潮祭 · 个人累计装点 12,000 枚铃铛',
    temporary: false, stardustCost: null, sortOrder: 100,
  },
  {
    id: 'phantom_ripple',
    name: '幻潮星涟',
    tier: 'epic',
    description: '青蓝星汐水波在头像边缘轻柔荡漾，献给初踏四色幻潮的寻秘者。',
    sourceLabel: '幻潮博物志 · 累计点亮 60 条生态变异鱼',
    temporary: false,
    stardustCost: null,
    sortOrder: 110,
  },
  {
    id: 'glaze_prism',
    name: '琉璃秘境',
    tier: 'legendary',
    description: '粉紫琉璃与星海折光交织流转，映照跨海寻访的百色收藏。',
    sourceLabel: '幻潮博物志 · 累计点亮 180 条生态变异鱼',
    temporary: false,
    stardustCost: null,
    sortOrder: 120,
  },
  {
    id: 'abyss_eclipse',
    name: '蚀影星穹',
    tier: 'arcane',
    description: '幽紫深渊霓光与鎏金星环双轨共鸣，见证万象幻潮的终极典藏。',
    sourceLabel: '幻潮博物志 · 累计点亮 300 条生态变异鱼',
    temporary: false,
    stardustCost: null,
    sortOrder: 130,
  },
  {
    id: 'aquarium_glass',
    name: '琉璃海镜环',
    tier: 'exotic',
    description: '澄碧穹顶水镜与星尘气泡环绕流转，献给构筑万海秘境的水族馆馆主。',
    sourceLabel: '奥术水族馆 · 全馆生态灵韵分达到 15,000 分领取里程碑',
    temporary: false,
    stardustCost: null,
    sortOrder: 140,
  },
] as const;

export const AVATAR_FRAME_MAP = new Map<AvatarFrameId, AvatarFrameDefinition>(
  AVATAR_FRAMES.map((f) => [f.id, f]),
);

export const VOID_RIFT_TITLE_DEFS = [
  {
    id: 'rift_wanderer',
    name: '裂隙巡行者',
    description: '虚空图鉴收集达到 12/21 种裂隙限定鱼后自动解锁。',
    imagePath: '',
    textColor: '#d8b4fe',
    backgroundColor: '#2e1065',
    borderColor: '#a855f7',
    borderEffect: 'starlight',
    isInternal: false,
    orderIndex: 910,
  },
  {
    id: 'rift_sovereign_title',
    name: '虚空潮汐主宰',
    description: '虚空图鉴集齐全部 21/21 种裂隙限定鱼后自动解锁。',
    imagePath: '',
    textColor: '#fef08a',
    backgroundColor: '#3b0764',
    borderColor: '#f59e0b',
    borderEffect: 'aurora',
    isInternal: false,
    orderIndex: 920,
  },
] as const;

export function isValidAvatarFrameId(value: unknown): value is AvatarFrameId {
  return typeof value === 'string' && AVATAR_FRAME_MAP.has(value as AvatarFrameId);
}

let riftTablesEnsuredPromise: Promise<void> | null = null;

export async function ensureVoidRiftTables(): Promise<void> {
  if (!riftTablesEnsuredPromise) {
    riftTablesEnsuredPromise = (async () => {
      const check = await db.execute(sql`
        SELECT
          to_regclass('public.player_rift_state') AS s,
          to_regclass('public.player_rift_fish') AS f,
          to_regclass('public.player_rift_weekly') AS w
      `);
      const row = (check as any)?.rows?.[0] ?? {};
      if (!row.s) {
        await db.execute(sql`
          CREATE TABLE IF NOT EXISTS "player_rift_state" (
            "player_id" uuid PRIMARY KEY NOT NULL REFERENCES "players"("id") ON DELETE cascade,
            "active_depth" integer DEFAULT 0 NOT NULL,
            "stardust" bigint DEFAULT 0 NOT NULL,
            "mythic_pity" integer DEFAULT 0 NOT NULL,
            "exotic_pity" integer DEFAULT 0 NOT NULL,
            "arcane_pity" integer DEFAULT 0 NOT NULL,
            "equipped_avatar_frame" varchar(32),
            "unlocked_avatar_frames" jsonb DEFAULT '[]'::jsonb NOT NULL,
            "sovereign_frame_ends_at" timestamp,
            "updated_at" timestamp DEFAULT now() NOT NULL
          );
        `);
      }
      if (!row.f) {
        await db.execute(sql`
          CREATE TABLE IF NOT EXISTS "player_rift_fish" (
            "player_id" uuid NOT NULL REFERENCES "players"("id") ON DELETE cascade,
            "fish_id" varchar(32) NOT NULL,
            "quantity" bigint DEFAULT 0 NOT NULL,
            "total_caught" bigint DEFAULT 0 NOT NULL,
            "best_weight_grams" integer DEFAULT 0 NOT NULL,
            "best_tier" varchar(24) DEFAULT 'normal' NOT NULL,
            "is_locked" boolean DEFAULT false NOT NULL,
            "first_caught_at" timestamp DEFAULT now() NOT NULL,
            "last_caught_at" timestamp DEFAULT now() NOT NULL,
            CONSTRAINT "player_rift_fish_player_id_fish_id_pk" PRIMARY KEY ("player_id", "fish_id")
          );
        `);
        await db.execute(sql`
          CREATE INDEX IF NOT EXISTS "player_rift_fish_player_idx"
            ON "player_rift_fish" ("player_id");
        `);
      }
      if (!row.w) {
        await db.execute(sql`
          CREATE TABLE IF NOT EXISTS "player_rift_weekly" (
            "week_key" varchar(16) NOT NULL,
            "player_id" uuid NOT NULL REFERENCES "players"("id") ON DELETE cascade,
            "score" bigint DEFAULT 0 NOT NULL,
            "casts" integer DEFAULT 0 NOT NULL,
            "claimed_milestones" jsonb DEFAULT '[]'::jsonb NOT NULL,
            "shop_purchases" jsonb DEFAULT '{}'::jsonb NOT NULL,
            "reward_settled" boolean DEFAULT false NOT NULL,
            "updated_at" timestamp DEFAULT now() NOT NULL,
            CONSTRAINT "player_rift_weekly_week_key_player_id_pk" PRIMARY KEY ("week_key", "player_id")
          );
        `);
        await db.execute(sql`
          CREATE INDEX IF NOT EXISTS "player_rift_weekly_rank_idx"
            ON "player_rift_weekly" ("week_key", "score" DESC);
        `);
      }

      // Ensure the 2 Void Rift titles exist in titles table
      for (const t of VOID_RIFT_TITLE_DEFS) {
        await db.insert(schema.titles).values({
          id: t.id,
          name: t.name,
          description: t.description,
          imagePath: t.imagePath,
          textColor: t.textColor,
          backgroundColor: t.backgroundColor,
          borderColor: t.borderColor,
          borderEffect: t.borderEffect,
          isInternal: t.isInternal,
          orderIndex: t.orderIndex,
        }).onConflictDoNothing();
      }
    })().catch((err) => {
      riftTablesEnsuredPromise = null;
      throw err;
    });
  }
  return riftTablesEnsuredPromise;
}

export function normalizeUnlockedAvatarFrames(raw: unknown): AvatarFrameId[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<AvatarFrameId>();
  for (const item of raw) {
    if (isValidAvatarFrameId(item) && item !== 'rift_sovereign') {
      seen.add(item);
    }
  }
  return Array.from(seen);
}

export function resolveEffectiveAvatarFrame(
  row: {
    equippedAvatarFrame?: string | null;
    unlockedAvatarFrames?: unknown;
    sovereignFrameEndsAt?: Date | string | null;
  } | null | undefined,
  now: Date = new Date(),
): AvatarFrameId | null {
  if (!row || !isValidAvatarFrameId(row.equippedAvatarFrame)) return null;
  const equipped = row.equippedAvatarFrame;
  if (equipped === 'rift_sovereign') {
    const endsAt = row.sovereignFrameEndsAt ? new Date(row.sovereignFrameEndsAt) : null;
    if (endsAt && endsAt.getTime() > now.getTime()) return 'rift_sovereign';
    return null;
  }
  const unlocked = normalizeUnlockedAvatarFrames(row.unlockedAvatarFrames);
  return unlocked.includes(equipped) ? equipped : null;
}

export async function loadEquippedAvatarFrameMap(
  playerIds: string[],
  conn: any = db,
  now: Date = new Date(),
): Promise<Map<string, AvatarFrameId>> {
  const uniqueIds = Array.from(new Set(playerIds.filter((id) => typeof id === 'string' && id.length > 0)));
  const result = new Map<string, AvatarFrameId>();
  if (uniqueIds.length === 0) return result;
  try {
    await ensureVoidRiftTables();
    const rows = await conn
      .select({
        playerId: schema.playerRiftState.playerId,
        equippedAvatarFrame: schema.playerRiftState.equippedAvatarFrame,
        unlockedAvatarFrames: schema.playerRiftState.unlockedAvatarFrames,
        sovereignFrameEndsAt: schema.playerRiftState.sovereignFrameEndsAt,
      })
      .from(schema.playerRiftState)
      .where(inArray(schema.playerRiftState.playerId, uniqueIds));
    for (const row of rows) {
      const active = resolveEffectiveAvatarFrame(row, now);
      if (active) result.set(row.playerId, active);
    }
  } catch {
    // Graceful degradation if table is unavailable during test mocks
  }
  return result;
}

export async function getPlayerAvatarFramesOverview(playerId: string, now: Date = new Date()) {
  await ensureVoidRiftTables();
  const row = (await db
    .select()
    .from(schema.playerRiftState)
    .where(eq(schema.playerRiftState.playerId, playerId)))[0];

  const unlockedPermanent = new Set(normalizeUnlockedAvatarFrames(row?.unlockedAvatarFrames));
  const sovereignEndsAt = row?.sovereignFrameEndsAt ? new Date(row.sovereignFrameEndsAt) : null;
  const sovereignActive = Boolean(sovereignEndsAt && sovereignEndsAt.getTime() > now.getTime());
  const equippedFrameId = resolveEffectiveAvatarFrame(row, now);

  return {
    equippedFrameId,
    sovereignFrameEndsAt: sovereignActive && sovereignEndsAt ? sovereignEndsAt.toISOString() : null,
    frames: AVATAR_FRAMES.map((def) => {
      const unlocked = def.id === 'rift_sovereign' ? sovereignActive : unlockedPermanent.has(def.id);
      return {
        ...def,
        unlocked,
        equipped: equippedFrameId === def.id,
        expiresAt: def.id === 'rift_sovereign' && sovereignActive && sovereignEndsAt ? sovereignEndsAt.toISOString() : null,
      };
    }),
    serverTime: now.toISOString(),
  };
}

export async function equipPlayerAvatarFrame(playerId: string, frameId: string | null) {
  await ensureVoidRiftTables();
  const normalized = frameId === null || frameId === '' ? null : String(frameId).trim();
  if (normalized !== null && !isValidAvatarFrameId(normalized)) {
    throw new AppError('INVALID_AVATAR_FRAME', '未知的头像光环边框。', 400);
  }

  await withPlayerLock(playerId, async (tx) => {
    const now = new Date();
    const row = (await tx
      .select()
      .from(schema.playerRiftState)
      .where(eq(schema.playerRiftState.playerId, playerId)))[0];

    if (normalized !== null) {
      if (normalized === 'rift_sovereign') {
        const endsAt = row?.sovereignFrameEndsAt ? new Date(row.sovereignFrameEndsAt) : null;
        if (!endsAt || endsAt.getTime() <= now.getTime()) {
          throw new AppError('AVATAR_FRAME_LOCKED', '尚未获得或已过期的限时头像光环，无法佩戴。', 403);
        }
      } else {
        const unlocked = normalizeUnlockedAvatarFrames(row?.unlockedAvatarFrames);
        if (!unlocked.includes(normalized)) {
          throw new AppError('AVATAR_FRAME_LOCKED', '尚未解锁该头像光环边框。', 403);
        }
      }
    }

    if (row) {
      await tx
        .update(schema.playerRiftState)
        .set({ equippedAvatarFrame: normalized, updatedAt: now })
        .where(eq(schema.playerRiftState.playerId, playerId));
    } else {
      await tx.insert(schema.playerRiftState).values({
        playerId,
        equippedAvatarFrame: normalized,
        unlockedAvatarFrames: [],
        updatedAt: now,
      });
    }
  });

  return getPlayerAvatarFramesOverview(playerId);
}

export async function unlockPlayerAvatarFrameTx(
  tx: any,
  playerId: string,
  frameId: Exclude<AvatarFrameId, 'rift_sovereign'>,
): Promise<boolean> {
  const now = new Date();
  const row = (await tx
    .select()
    .from(schema.playerRiftState)
    .where(eq(schema.playerRiftState.playerId, playerId)))[0];
  const unlocked = normalizeUnlockedAvatarFrames(row?.unlockedAvatarFrames);
  if (unlocked.includes(frameId)) return false;
  const next = [...unlocked, frameId];
  if (row) {
    await tx
      .update(schema.playerRiftState)
      .set({
        unlockedAvatarFrames: next,
        updatedAt: now,
      })
      .where(eq(schema.playerRiftState.playerId, playerId));
  } else {
    await tx.insert(schema.playerRiftState).values({
      playerId,
      unlockedAvatarFrames: next,
      updatedAt: now,
    });
  }
  return true;
}

export async function grantSovereignFrameTx(
  tx: any,
  playerId: string,
  endsAt: Date,
): Promise<void> {
  const now = new Date();
  const row = (await tx
    .select()
    .from(schema.playerRiftState)
    .where(eq(schema.playerRiftState.playerId, playerId)))[0];
  const existingEnds = row?.sovereignFrameEndsAt ? new Date(row.sovereignFrameEndsAt) : null;
  const nextEnds = existingEnds && existingEnds.getTime() > endsAt.getTime() ? existingEnds : endsAt;
  if (row) {
    const nextEquipped = row.equippedAvatarFrame ? row.equippedAvatarFrame : 'rift_sovereign';
    await tx
      .update(schema.playerRiftState)
      .set({
        sovereignFrameEndsAt: nextEnds,
        equippedAvatarFrame: nextEquipped,
        updatedAt: now,
      })
      .where(eq(schema.playerRiftState.playerId, playerId));
  } else {
    await tx.insert(schema.playerRiftState).values({
      playerId,
      equippedAvatarFrame: 'rift_sovereign',
      unlockedAvatarFrames: [],
      sovereignFrameEndsAt: nextEnds,
      updatedAt: now,
    });
  }
}
