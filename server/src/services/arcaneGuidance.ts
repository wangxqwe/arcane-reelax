import { eq } from 'drizzle-orm';
import { db } from '../db/client.js';
import * as schema from '../db/schema.js';

export const ARCANE_GUIDANCE_ITEM_ID = 'arcane_guidance';
export const ARCANE_GUIDANCE_NOTIFICATION_KIND = 'arcane_surge_guidance';
export const ARCANE_GUIDANCE_DROP_CHANCE = 1 / 60_000;

export const ARCANE_GUIDANCE_ITEM_META = {
  itemId: ARCANE_GUIDANCE_ITEM_ID,
  name: '奥秘指引',
  description: '使用后获得 1 层「奥秘指引」，使下一杆必定钓得当前地图的奥秘鱼 1 条（可叠加层数，不重置原有奥秘保底；奥秘涌流期间抛竿有概率掉落，可在道具市场交易）。',
  definitionVersion: 'v1',
  imagePath: '/items/arcane-guidance.webp',
  category: 'consumable',
  marketSellerFeeBasisPoints: 1800,
  openReward: { relics: 0, fragments: 0, guidanceCharges: 1 },
} as const;

export function arcaneGuidanceSettingKey(playerId: string): string {
  return `player-arcane-guidance:${playerId}`;
}

export function shouldDropArcaneGuidance(weatherId: string, rng: () => number = Math.random): boolean {
  return weatherId === 'arcane_surge' && rng() < ARCANE_GUIDANCE_DROP_CHANCE;
}

/**
 * Pure helper for consuming 1 stacked Arcane Guidance charge on a cast.
 * Only consumes a charge when the current biome actually has at least 1 arcane fish.
 */
export function consumeArcaneGuidanceCharge(
  currentCharges: number,
  biomeHasArcaneFish: boolean,
): { triggered: boolean; remainingCharges: number } {
  const safeCharges = Math.max(0, Math.floor(Number(currentCharges) || 0));
  if (safeCharges <= 0 || !biomeHasArcaneFish) {
    return { triggered: false, remainingCharges: safeCharges };
  }
  return { triggered: true, remainingCharges: safeCharges - 1 };
}

export async function loadArcaneGuidanceCharges(playerId: string, conn: any = db): Promise<number> {
  const row = (await conn
    .select({ value: schema.globalSettings.value })
    .from(schema.globalSettings)
    .where(eq(schema.globalSettings.key, arcaneGuidanceSettingKey(playerId)))
    .limit(1))[0];
  const raw = row?.value && typeof row.value === 'object' ? (row.value as Record<string, unknown>) : null;
  return Math.max(0, Math.floor(Number(raw?.charges ?? 0)));
}

export async function saveArcaneGuidanceCharges(
  playerId: string,
  charges: number,
  conn: any = db,
): Promise<number> {
  const safe = Math.max(0, Math.floor(Number(charges) || 0));
  const key = arcaneGuidanceSettingKey(playerId);
  const value = { charges: safe, updatedAt: new Date().toISOString() };
  await conn.insert(schema.globalSettings)
    .values({ key, value, updatedAt: new Date() })
    .onConflictDoUpdate({
      target: schema.globalSettings.key,
      set: { value, updatedAt: new Date() },
    });
  return safe;
}

export async function addArcaneGuidanceCharges(
  playerId: string,
  delta: number,
  conn: any = db,
): Promise<number> {
  const current = await loadArcaneGuidanceCharges(playerId, conn);
  const next = Math.max(0, current + Math.max(0, Math.floor(Number(delta) || 0)));
  return saveArcaneGuidanceCharges(playerId, next, conn);
}
