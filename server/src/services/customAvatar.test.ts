import { describe, it, expect } from 'vitest';
import sharp from 'sharp';
import {
  CUSTOM_AVATAR_CHANGE_RELIC_COST,
  CUSTOM_AVATAR_MAX_BYTES,
  CUSTOM_AVATAR_TARGET_DIM,
  computeCustomAvatarUploadCost,
  customAvatarUploadCountKey,
  decodeAvatarDataUrl,
  isCustomAvatarId,
  resolveAvatarInfo,
  validateAndCompressCustomAvatar,
} from './customAvatar.js';

async function makeTestImage(width: number, height: number, format: 'png' | 'jpeg' | 'webp' = 'png') {
  const img = sharp({
    create: {
      width,
      height,
      channels: 4,
      background: { r: 72, g: 148, b: 224, alpha: 1 },
    },
  });
  if (format === 'jpeg') return img.jpeg({ quality: 92 }).toBuffer();
  if (format === 'webp') return img.webp({ quality: 90 }).toBuffer();
  return img.png().toBuffer();
}

describe('customAvatar service', () => {
  it('validates and compresses a valid PNG/JPEG into 256x256 WebP', async () => {
    const png = await makeTestImage(640, 480, 'png');
    const result = await validateAndCompressCustomAvatar(png);
    expect(result.mimeType).toBe('image/webp');
    expect(result.width).toBe(CUSTOM_AVATAR_TARGET_DIM);
    expect(result.height).toBe(CUSTOM_AVATAR_TARGET_DIM);
    expect(result.originalWidth).toBe(640);
    expect(result.originalHeight).toBe(480);
    expect(result.sizeBytes).toBeGreaterThan(0);
    expect(result.sizeBytes).toBeLessThanOrEqual(80 * 1024);

    const outMeta = await sharp(result.buffer).metadata();
    expect(outMeta.format).toBe('webp');
    expect(outMeta.width).toBe(256);
    expect(outMeta.height).toBe(256);
  });

  it('rejects images smaller than 64x64', async () => {
    const tiny = await makeTestImage(48, 48, 'png');
    await expect(validateAndCompressCustomAvatar(tiny)).rejects.toThrow(/尺寸过小/);
  });

  it('rejects images larger than 2048x2048', async () => {
    const huge = await makeTestImage(2200, 1000, 'png');
    await expect(validateAndCompressCustomAvatar(huge)).rejects.toThrow(/尺寸/);
  });

  it('rejects payloads exceeding 2 MB', async () => {
    const oversized = Buffer.alloc(CUSTOM_AVATAR_MAX_BYTES + 10, 0x41);
    await expect(validateAndCompressCustomAvatar(oversized)).rejects.toThrow(/不能超过 2 MB/);
  });

  it('rejects non-image or SVG payloads', async () => {
    const svg = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="256" height="256"><rect width="256" height="256"/></svg>');
    await expect(validateAndCompressCustomAvatar(svg)).rejects.toThrow(/仅支持|无法解析/);
    expect(() => decodeAvatarDataUrl('data:image/svg+xml;base64,PHN2Zz4=')).toThrow(/仅支持/);
  });

  it('decodes valid data URLs and resolves custom avatar metadata', async () => {
    const jpeg = await makeTestImage(256, 256, 'jpeg');
    const dataUrl = `data:image/jpeg;base64,${jpeg.toString('base64')}`;
    const decoded = decodeAvatarDataUrl(dataUrl);
    expect(decoded.equals(jpeg)).toBe(true);

    expect(isCustomAvatarId('custom:abc1234567890xyz')).toBe(true);
    expect(isCustomAvatarId('custom:../etc/passwd')).toBe(false);
    expect(isCustomAvatarId('moonfall-scout')).toBe(false);

    const info = resolveAvatarInfo('custom:abc1234567890xyz', null);
    expect(info).toEqual({
      id: 'custom:abc1234567890xyz',
      name: '自定义头像',
      imagePath: '/api/avatars/custom:abc1234567890xyz/image',
      isActive: true,
    });
  });

  it('makes the first custom avatar upload free and subsequent changes cost 1000 relics', () => {
    expect(CUSTOM_AVATAR_CHANGE_RELIC_COST).toBe(1000);
    expect(computeCustomAvatarUploadCost(0)).toBe(0);
    expect(computeCustomAvatarUploadCost(-1)).toBe(0);
    expect(computeCustomAvatarUploadCost(1)).toBe(1000);
    expect(computeCustomAvatarUploadCost(5)).toBe(1000);
    // Must fit within global_settings.key varchar(64) for any UUID
    expect(customAvatarUploadCountKey('123e4567-e89b-12d3-a456-426614174000').length).toBeLessThanOrEqual(64);
  });
});
