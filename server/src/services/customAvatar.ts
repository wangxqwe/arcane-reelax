import sharp from 'sharp';
import { nanoid } from 'nanoid';
import { eq, and, desc, sql } from 'drizzle-orm';
import { db } from '../db/client.js';
import * as schema from '../db/schema.js';
import { AppError } from '../util/errors.js';
import { withPlayerLock } from './playerLock.js';

export const CUSTOM_AVATAR_PREFIX = 'custom:';
export const CUSTOM_AVATAR_MAX_BYTES = 2 * 1024 * 1024; // 2 MB
export const CUSTOM_AVATAR_MIN_DIM = 64;
export const CUSTOM_AVATAR_MAX_DIM = 2048;
export const CUSTOM_AVATAR_TARGET_DIM = 256;
export const CUSTOM_AVATAR_CHANGE_RELIC_COST = 1000;
export const CUSTOM_AVATAR_ALLOWED_FORMATS = new Set(['jpeg', 'png', 'webp', 'gif']);

export function customAvatarUploadCountKey(playerId: string): string {
  // global_settings.key is varchar(64); 18 + 36 (UUID) = 54 chars
  return `custom-avatar-cnt:${playerId}`;
}

export function computeCustomAvatarUploadCost(uploadCount: number): number {
  const normalized = Number.isFinite(uploadCount) && uploadCount > 0 ? Math.floor(uploadCount) : 0;
  return normalized < 1 ? 0 : CUSTOM_AVATAR_CHANGE_RELIC_COST;
}

const DATA_URL_REGEX = /^data:image\/(jpeg|jpg|png|webp|gif);base64,([A-Za-z0-9+/=\s]+)$/i;
const CUSTOM_AVATAR_ID_REGEX = /^custom:[A-Za-z0-9_-]{8,40}$/;

const IMAGE_CACHE_MAX = 200;
const imageCache = new Map<string, { buffer: Buffer; mimeType: string }>();

let tableEnsuredPromise: Promise<void> | null = null;

export async function ensureCustomAvatarTable(): Promise<void> {
  if (!tableEnsuredPromise) {
    tableEnsuredPromise = (async () => {
      const check = await db.execute(sql`SELECT to_regclass('public.player_custom_avatars') AS reg`);
      const reg = (check as any)?.rows?.[0]?.reg;
      if (reg) return;
      await db.execute(sql`
        CREATE TABLE IF NOT EXISTS "player_custom_avatars" (
          "id" varchar(64) PRIMARY KEY NOT NULL,
          "player_id" uuid NOT NULL REFERENCES "players"("id") ON DELETE cascade,
          "mime_type" varchar(32) DEFAULT 'image/webp' NOT NULL,
          "width" integer DEFAULT 256 NOT NULL,
          "height" integer DEFAULT 256 NOT NULL,
          "size_bytes" integer DEFAULT 0 NOT NULL,
          "data_base64" text NOT NULL,
          "created_at" timestamp DEFAULT now() NOT NULL
        );
      `);
      await db.execute(sql`
        CREATE INDEX IF NOT EXISTS "player_custom_avatars_player_idx"
          ON "player_custom_avatars" ("player_id");
      `);
    })().catch((err) => {
      tableEnsuredPromise = null;
      throw err;
    });
  }
  return tableEnsuredPromise;
}

export function isCustomAvatarId(avatarId: string | null | undefined): avatarId is `custom:${string}` {
  return typeof avatarId === 'string' && CUSTOM_AVATAR_ID_REGEX.test(avatarId);
}

export function resolveAvatarInfo(
  avatarId: string | null | undefined,
  catalogRow?: { id: string; name: string; imagePath: string } | null,
  frameId?: string | null,
) {
  const base = catalogRow
    ? { id: catalogRow.id, name: catalogRow.name, imagePath: catalogRow.imagePath, isActive: true }
    : isCustomAvatarId(avatarId)
      ? { id: avatarId, name: '自定义头像', imagePath: `/api/avatars/${avatarId}/image`, isActive: true }
      : (() => {
          const fallbackId = avatarId || 'moonfall-scout';
          return {
            id: fallbackId,
            name: fallbackId === 'moonfall-scout' ? '溪谷巡游者' : fallbackId,
            imagePath: `/api/avatars/${fallbackId}/image`,
            isActive: true,
          };
        })();
  return frameId ? { ...base, frameId } : base;
}

export interface ProcessedCustomAvatar {
  buffer: Buffer;
  mimeType: 'image/webp';
  width: number;
  height: number;
  sizeBytes: number;
  originalBytes: number;
  originalWidth: number;
  originalHeight: number;
}

export function decodeAvatarDataUrl(dataUrl: string): Buffer {
  if (typeof dataUrl !== 'string' || !dataUrl.trim()) {
    throw new AppError('INVALID_AVATAR_DATA', '请选择要上传的图片文件。', 400);
  }
  const trimmed = dataUrl.trim();
  // Base64 expands size by ~4/3; reject huge payloads before decoding
  const maxEncodedLen = Math.ceil((CUSTOM_AVATAR_MAX_BYTES * 4) / 3) + 128;
  if (trimmed.length > maxEncodedLen) {
    throw new AppError('AVATAR_TOO_LARGE', '头像文件不能超过 2 MB。', 400);
  }
  const match = DATA_URL_REGEX.exec(trimmed);
  if (!match) {
    throw new AppError('INVALID_AVATAR_FORMAT', '仅支持 JPG、PNG、WebP 或 GIF 格式的图片。', 400);
  }
  const rawBase64 = match[2]!.replace(/\s+/g, '');
  const buffer = Buffer.from(rawBase64, 'base64');
  if (buffer.length === 0) {
    throw new AppError('INVALID_AVATAR_DATA', '图片内容为空，请重新选择文件。', 400);
  }
  if (buffer.length > CUSTOM_AVATAR_MAX_BYTES) {
    throw new AppError('AVATAR_TOO_LARGE', '头像文件不能超过 2 MB。', 400);
  }
  return buffer;
}

export async function validateAndCompressCustomAvatar(input: Buffer): Promise<ProcessedCustomAvatar> {
  if (!Buffer.isBuffer(input) || input.length === 0) {
    throw new AppError('INVALID_AVATAR_DATA', '图片内容为空，请重新选择文件。', 400);
  }
  if (input.length > CUSTOM_AVATAR_MAX_BYTES) {
    throw new AppError('AVATAR_TOO_LARGE', '头像文件不能超过 2 MB。', 400);
  }

  let meta: sharp.Metadata;
  try {
    meta = await sharp(input, {
      limitInputPixels: CUSTOM_AVATAR_MAX_DIM * CUSTOM_AVATAR_MAX_DIM,
      pages: 1,
    }).metadata();
  } catch (err: any) {
    const msg = String(err?.message ?? '');
    if (msg.includes('pixel limit')) {
      throw new AppError(
        'AVATAR_DIMENSIONS_TOO_LARGE',
        `头像尺寸不能超过 ${CUSTOM_AVATAR_MAX_DIM}×${CUSTOM_AVATAR_MAX_DIM} 像素。`,
        400,
      );
    }
    throw new AppError('INVALID_AVATAR_IMAGE', '无法解析该图片，请上传有效的 JPG、PNG、WebP 或 GIF 图片。', 400);
  }

  if (!meta.format || !CUSTOM_AVATAR_ALLOWED_FORMATS.has(meta.format)) {
    throw new AppError('INVALID_AVATAR_FORMAT', '仅支持 JPG、PNG、WebP 或 GIF 格式的图片。', 400);
  }

  // Respect EXIF orientation (5..8 swaps width/height)
  const swapAxes = (meta.orientation ?? 1) >= 5;
  const origWidth = (swapAxes ? meta.height : meta.width) ?? 0;
  const origHeight = (swapAxes ? meta.width : meta.height) ?? 0;

  if (origWidth < CUSTOM_AVATAR_MIN_DIM || origHeight < CUSTOM_AVATAR_MIN_DIM) {
    throw new AppError(
      'AVATAR_DIMENSIONS_TOO_SMALL',
      `头像尺寸过小，宽和高均不能低于 ${CUSTOM_AVATAR_MIN_DIM} 像素（当前 ${origWidth}×${origHeight}）。`,
      400,
    );
  }
  if (origWidth > CUSTOM_AVATAR_MAX_DIM || origHeight > CUSTOM_AVATAR_MAX_DIM) {
    throw new AppError(
      'AVATAR_DIMENSIONS_TOO_LARGE',
      `头像尺寸过大，宽和高均不能超过 ${CUSTOM_AVATAR_MAX_DIM} 像素（当前 ${origWidth}×${origHeight}）。`,
      400,
    );
  }

  const pipeline = sharp(input, {
    limitInputPixels: CUSTOM_AVATAR_MAX_DIM * CUSTOM_AVATAR_MAX_DIM,
    pages: 1,
  })
    .rotate()
    .resize(CUSTOM_AVATAR_TARGET_DIM, CUSTOM_AVATAR_TARGET_DIM, {
      fit: 'cover',
      position: 'centre',
      withoutEnlargement: false,
    });

  let output = await pipeline.clone().webp({ quality: 80, effort: 4 }).toBuffer();
  if (output.length > 80 * 1024) {
    output = await pipeline.clone().webp({ quality: 65, effort: 5 }).toBuffer();
  }
  if (output.length > 100 * 1024) {
    output = await pipeline.clone().webp({ quality: 50, effort: 5 }).toBuffer();
  }

  return {
    buffer: output,
    mimeType: 'image/webp',
    width: CUSTOM_AVATAR_TARGET_DIM,
    height: CUSTOM_AVATAR_TARGET_DIM,
    sizeBytes: output.length,
    originalBytes: input.length,
    originalWidth: origWidth,
    originalHeight: origHeight,
  };
}

function putImageCache(id: string, entry: { buffer: Buffer; mimeType: string }) {
  if (imageCache.has(id)) imageCache.delete(id);
  imageCache.set(id, entry);
  if (imageCache.size > IMAGE_CACHE_MAX) {
    const oldest = imageCache.keys().next().value;
    if (oldest) imageCache.delete(oldest);
  }
}

export function evictCustomAvatarCache(id: string) {
  imageCache.delete(id);
}

export async function getCustomAvatarImage(avatarId: string): Promise<{ buffer: Buffer; mimeType: string } | null> {
  if (!isCustomAvatarId(avatarId)) return null;
  const cached = imageCache.get(avatarId);
  if (cached) {
    // Refresh LRU order
    imageCache.delete(avatarId);
    imageCache.set(avatarId, cached);
    return cached;
  }
  await ensureCustomAvatarTable();
  const row = (await db
    .select({
      mimeType: schema.playerCustomAvatars.mimeType,
      dataBase64: schema.playerCustomAvatars.dataBase64,
    })
    .from(schema.playerCustomAvatars)
    .where(eq(schema.playerCustomAvatars.id, avatarId)))[0];
  if (!row) return null;
  const entry = {
    buffer: Buffer.from(row.dataBase64, 'base64'),
    mimeType: row.mimeType || 'image/webp',
  };
  putImageCache(avatarId, entry);
  return entry;
}

export async function getPlayerCustomAvatarMeta(playerId: string) {
  await ensureCustomAvatarTable();
  const row = (await db
    .select({
      id: schema.playerCustomAvatars.id,
      mimeType: schema.playerCustomAvatars.mimeType,
      width: schema.playerCustomAvatars.width,
      height: schema.playerCustomAvatars.height,
      sizeBytes: schema.playerCustomAvatars.sizeBytes,
      createdAt: schema.playerCustomAvatars.createdAt,
    })
    .from(schema.playerCustomAvatars)
    .where(eq(schema.playerCustomAvatars.playerId, playerId))
    .orderBy(desc(schema.playerCustomAvatars.createdAt))
    .limit(1))[0];
  if (!row) return null;
  return {
    id: row.id,
    imagePath: `/api/avatars/${row.id}/image`,
    mimeType: row.mimeType,
    width: row.width,
    height: row.height,
    sizeBytes: row.sizeBytes,
    createdAt: row.createdAt.toISOString(),
  };
}

export async function getCustomAvatarUploadState(playerId: string) {
  await ensureCustomAvatarTable();
  const [countRow, existingRow] = await Promise.all([
    db.select().from(schema.globalSettings).where(eq(schema.globalSettings.key, customAvatarUploadCountKey(playerId))),
    db.select({ id: schema.playerCustomAvatars.id }).from(schema.playerCustomAvatars).where(eq(schema.playerCustomAvatars.playerId, playerId)).limit(1),
  ]);
  const storedCount = Number(countRow[0]?.value ?? 0);
  const uploadCount = Math.max(
    Number.isFinite(storedCount) && storedCount > 0 ? Math.floor(storedCount) : 0,
    existingRow.length > 0 ? 1 : 0,
  );
  return {
    uploadCount,
    nextCostRelics: computeCustomAvatarUploadCost(uploadCount),
    changeCostRelics: CUSTOM_AVATAR_CHANGE_RELIC_COST,
  };
}

export async function savePlayerCustomAvatar(playerId: string, dataUrl: string) {
  await ensureCustomAvatarTable();
  const rawBuffer = decodeAvatarDataUrl(dataUrl);
  const processed = await validateAndCompressCustomAvatar(rawBuffer);
  const newAvatarId = `${CUSTOM_AVATAR_PREFIX}${nanoid(16)}`;
  const dataBase64 = processed.buffer.toString('base64');
  const countKey = customAvatarUploadCountKey(playerId);

  const txResult = await withPlayerLock(playerId, async (tx) => {
    const existing = await tx
      .select({ id: schema.playerCustomAvatars.id })
      .from(schema.playerCustomAvatars)
      .where(eq(schema.playerCustomAvatars.playerId, playerId));
    const countRow = (await tx
      .select()
      .from(schema.globalSettings)
      .where(eq(schema.globalSettings.key, countKey)))[0];
    const storedCount = Number(countRow?.value ?? 0);
    const usedCount = Math.max(
      Number.isFinite(storedCount) && storedCount > 0 ? Math.floor(storedCount) : 0,
      existing.length > 0 ? 1 : 0,
    );
    const costRelics = computeCustomAvatarUploadCost(usedCount);

    const [updatedPlayer] = costRelics > 0
      ? await tx
          .update(schema.players)
          .set({
            avatarId: newAvatarId,
            relics: sql`${schema.players.relics} - ${costRelics}`,
          })
          .where(and(eq(schema.players.id, playerId), sql`${schema.players.relics} >= ${costRelics}`))
          .returning({ relics: schema.players.relics })
      : await tx
          .update(schema.players)
          .set({ avatarId: newAvatarId })
          .where(eq(schema.players.id, playerId))
          .returning({ relics: schema.players.relics });

    if (!updatedPlayer) {
      throw new AppError(
        'INSUFFICIENT_RELICS',
        `遗物不足，更换自定义头像需要 ${costRelics.toLocaleString('zh-CN')} 遗物。`,
        400,
      );
    }

    if (existing.length > 0) {
      await tx.delete(schema.playerCustomAvatars).where(eq(schema.playerCustomAvatars.playerId, playerId));
    }
    await tx.insert(schema.playerCustomAvatars).values({
      id: newAvatarId,
      playerId,
      mimeType: processed.mimeType,
      width: processed.width,
      height: processed.height,
      sizeBytes: processed.sizeBytes,
      dataBase64,
    });

    const nextUploadCount = usedCount + 1;
    await tx
      .insert(schema.globalSettings)
      .values({ key: countKey, value: nextUploadCount })
      .onConflictDoUpdate({
        target: schema.globalSettings.key,
        set: { value: nextUploadCount, updatedAt: new Date() },
      });

    return {
      oldIds: existing.map((r: { id: string }) => r.id),
      costRelics,
      uploadCount: nextUploadCount,
      nextCostRelics: computeCustomAvatarUploadCost(nextUploadCount),
      relics: Number(updatedPlayer.relics ?? 0),
    };
  });

  for (const oldId of txResult.oldIds) evictCustomAvatarCache(oldId);
  putImageCache(newAvatarId, { buffer: processed.buffer, mimeType: processed.mimeType });

  return {
    customAvatar: {
      id: newAvatarId,
      imagePath: `/api/avatars/${newAvatarId}/image`,
      mimeType: processed.mimeType,
      width: processed.width,
      height: processed.height,
      sizeBytes: processed.sizeBytes,
      originalBytes: processed.originalBytes,
      originalWidth: processed.originalWidth,
      originalHeight: processed.originalHeight,
      createdAt: new Date().toISOString(),
    },
    costRelics: txResult.costRelics,
    nextCostRelics: txResult.nextCostRelics,
    uploadCount: txResult.uploadCount,
    relics: txResult.relics,
  };
}

export async function deletePlayerCustomAvatar(playerId: string) {
  await ensureCustomAvatarTable();
  const deletedIds = await db.transaction(async (tx) => {
    const existing = await tx
      .select({ id: schema.playerCustomAvatars.id })
      .from(schema.playerCustomAvatars)
      .where(eq(schema.playerCustomAvatars.playerId, playerId));
    if (existing.length > 0) {
      await tx.delete(schema.playerCustomAvatars).where(eq(schema.playerCustomAvatars.playerId, playerId));
    }
    const playerRow = (await tx
      .select({ avatarId: schema.players.avatarId })
      .from(schema.players)
      .where(eq(schema.players.id, playerId)))[0];
    if (playerRow && isCustomAvatarId(playerRow.avatarId)) {
      await tx
        .update(schema.players)
        .set({ avatarId: 'moonfall-scout' })
        .where(eq(schema.players.id, playerId));
    }
    return existing.map((r) => r.id);
  });
  for (const id of deletedIds) evictCustomAvatarCache(id);
  return { deletedCount: deletedIds.length };
}
