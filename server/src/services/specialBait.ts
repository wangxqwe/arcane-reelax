import { and, eq, inArray, sql } from 'drizzle-orm';
import { db } from '../db/client.js';
import * as schema from '../db/schema.js';
import { AppError } from '../util/errors.js';
import { withPlayerLock } from './playerLock.js';
import { loadFishMasteryProtection } from '../routes/inventory.js';

export type SpecialBaitId = 'giant_bait' | 'fortune_bait' | 'insight_bait' | 'arcane_bait';

export interface SpecialBaitRecipe {
  id: SpecialBaitId;
  name: string;
  tagline: string;
  effectText: string;
  batchQuantity: number;
  essenceCost: number;
  goldCost: number;
  legendaryCrystalCost: number;
}

export const SPECIAL_BAIT_RECIPES: readonly SpecialBaitRecipe[] = [
  {
    id: 'giant_bait',
    name: '巨物诱饵',
    tagline: '冲鱼王榜 / 每周巨物赛专用',
    effectText: '鱼体重 +12%，巨物 & 传奇巨物触发概率 ×2',
    batchQuantity: 50,
    essenceCost: 800,
    goldCost: 100_000,
    legendaryCrystalCost: 0,
  },
  {
    id: 'fortune_bait',
    name: '聚宝诱饵',
    tagline: '刷金币 / 攒宝箱与遗物专用',
    effectText: '直接金币 +20%，金币宝箱与遗物触发权重 +25%',
    batchQuantity: 50,
    essenceCost: 600,
    goldCost: 100_000,
    legendaryCrystalCost: 0,
  },
  {
    id: 'insight_bait',
    name: '顿悟诱饵',
    tagline: '冲等级 / 转生快速练级专用',
    effectText: '钓鱼经验 +20%',
    batchQuantity: 50,
    essenceCost: 600,
    goldCost: 120_000,
    legendaryCrystalCost: 0,
  },
  {
    id: 'arcane_bait',
    name: '寻秘诱饵',
    tagline: '高阶追梦 / 配合千金引潮专用',
    effectText: '传说 / 神话 / 奇异 / 奥秘鱼类权重 +20%',
    batchQuantity: 50,
    essenceCost: 1500,
    goldCost: 300_000,
    legendaryCrystalCost: 1,
  },
] as const;

export const BREAKDOWN_ESSENCE_BY_RARITY: Record<string, { label: string; essence: number }> = {
  common: { label: '普通', essence: 1 },
  uncommon: { label: '优秀', essence: 2 },
  fine: { label: '精良', essence: 3 },
  rare: { label: '稀有', essence: 6 },
  epic: { label: '史诗', essence: 12 },
  legendary: { label: '传说', essence: 30 },
};

export const BREAKDOWN_RARITY_ORDER = ['common', 'uncommon', 'fine', 'rare', 'epic', 'legendary'] as const;

export interface PlayerSpecialBaitState {
  essence: number;
  equippedBaitId: SpecialBaitId | null;
  inventory: Record<SpecialBaitId, number>;
}

const VALID_BAIT_IDS = new Set<string>(SPECIAL_BAIT_RECIPES.map((r) => r.id));

function specialBaitKey(playerId: string) {
  return `special-bait:${playerId}`;
}

export function normalizeSpecialBaitState(raw: any): PlayerSpecialBaitState {
  const obj = raw && typeof raw === 'object' ? raw : {};
  const invRaw = obj.inventory && typeof obj.inventory === 'object' ? obj.inventory : {};
  const inventory: Record<SpecialBaitId, number> = {
    giant_bait: Math.max(0, Math.floor(Number(invRaw.giant_bait ?? 0))),
    fortune_bait: Math.max(0, Math.floor(Number(invRaw.fortune_bait ?? 0))),
    insight_bait: Math.max(0, Math.floor(Number(invRaw.insight_bait ?? 0))),
    arcane_bait: Math.max(0, Math.floor(Number(invRaw.arcane_bait ?? 0))),
  };
  let equippedBaitId: SpecialBaitId | null =
    typeof obj.equippedBaitId === 'string' && VALID_BAIT_IDS.has(obj.equippedBaitId)
      ? (obj.equippedBaitId as SpecialBaitId)
      : null;
  if (equippedBaitId && inventory[equippedBaitId] <= 0) {
    equippedBaitId = null;
  }
  return {
    essence: Math.max(0, Math.floor(Number(obj.essence ?? 0))),
    equippedBaitId,
    inventory,
  };
}

export async function loadPlayerSpecialBaitState(playerId: string, conn: any = db): Promise<PlayerSpecialBaitState> {
  const row = (await conn.select().from(schema.globalSettings).where(eq(schema.globalSettings.key, specialBaitKey(playerId))))[0];
  return normalizeSpecialBaitState(row?.value);
}

export async function savePlayerSpecialBaitState(playerId: string, state: PlayerSpecialBaitState, conn: any = db) {
  const normalized = normalizeSpecialBaitState(state);
  const key = specialBaitKey(playerId);
  await conn.insert(schema.globalSettings).values({ key, value: normalized }).onConflictDoUpdate({
    target: schema.globalSettings.key,
    set: { value: normalized, updatedAt: new Date() },
  });
  return normalized;
}

export function getSpecialBaitRecipe(baitId: SpecialBaitId | null): SpecialBaitRecipe | null {
  if (!baitId) return null;
  return SPECIAL_BAIT_RECIPES.find((r) => r.id === baitId) ?? null;
}

async function loadPlayerItemsMap(playerId: string, conn: any = db): Promise<Record<string, number>> {
  const row = (await conn.select().from(schema.globalSettings).where(eq(schema.globalSettings.key, `player-items:${playerId}`)))[0];
  return row?.value && typeof row.value === 'object' ? { ...(row.value as Record<string, number>) } : {};
}

export async function getBaitWorkshopOverview(playerId: string) {
  const [playerRow, state, itemsMap, invRows, fishDefs, masteryProtection] = await Promise.all([
    db.select({ gold: schema.players.gold }).from(schema.players).where(eq(schema.players.id, playerId)),
    loadPlayerSpecialBaitState(playerId),
    loadPlayerItemsMap(playerId),
    db.select().from(schema.playerInventoryFish).where(eq(schema.playerInventoryFish.playerId, playerId)),
    db.select({ id: schema.fish.id, rarity: schema.fish.rarity }).from(schema.fish),
    loadFishMasteryProtection(playerId),
  ]);

  const fishRarityById = new Map(fishDefs.map((f) => [f.id, f.rarity]));
  const breakdownByRarity = BREAKDOWN_RARITY_ORDER.map((rarity) => ({
    rarity,
    label: BREAKDOWN_ESSENCE_BY_RARITY[rarity].label,
    essencePerFish: BREAKDOWN_ESSENCE_BY_RARITY[rarity].essence,
    eligibleQuantity: 0,
    totalEssence: 0,
    lockedSkipped: 0,
  }));
  const bucketMap = new Map<string, (typeof breakdownByRarity)[number]>(
    breakdownByRarity.map((b) => [b.rarity, b]),
  );

  for (const row of invRows) {
    const qty = Math.max(0, Math.floor(Number(row.quantity ?? 0)));
    if (qty <= 0) continue;
    const rarity = fishRarityById.get(row.fishId);
    if (!rarity) continue;
    const bucket = bucketMap.get(rarity);
    if (!bucket) continue;
    if (row.isLocked || masteryProtection.isMasteryLocked(row.fishId)) {
      bucket.lockedSkipped += qty;
      continue;
    }
    bucket.eligibleQuantity += qty;
    bucket.totalEssence += qty * bucket.essencePerFish;
  }

  const equippedRecipe = getSpecialBaitRecipe(state.equippedBaitId);

  return {
    essence: state.essence,
    equippedBaitId: state.equippedBaitId,
    equippedBait: equippedRecipe
      ? {
          id: equippedRecipe.id,
          name: equippedRecipe.name,
          effectText: equippedRecipe.effectText,
          remaining: state.inventory[equippedRecipe.id] ?? 0,
        }
      : null,
    balances: {
      gold: Math.max(0, Math.floor(Number(playerRow[0]?.gold ?? 0))),
      legendaryCrystal: Math.max(0, Math.floor(Number(itemsMap.legendary_gear_crystal ?? 0))),
    },
    breakdownByRarity,
    baits: SPECIAL_BAIT_RECIPES.map((r) => ({
      ...r,
      quantity: state.inventory[r.id] ?? 0,
      isEquipped: state.equippedBaitId === r.id,
    })),
    serverTime: new Date().toISOString(),
  };
}

export async function breakdownFishToEssence(playerId: string, rarities: string[]) {
  const allowedSet = new Set(
    rarities.filter((r) => Object.prototype.hasOwnProperty.call(BREAKDOWN_ESSENCE_BY_RARITY, r)),
  );
  if (allowedSet.size === 0) {
    throw new AppError('INVALID_RARITIES', '请至少选择一个可分解的鱼类稀有度。');
  }

  const result = await withPlayerLock(playerId, async (tx) => {
    const [invRows, fishDefs, masteryProtection, state] = await Promise.all([
      tx.select().from(schema.playerInventoryFish).where(eq(schema.playerInventoryFish.playerId, playerId)),
      tx.select({ id: schema.fish.id, rarity: schema.fish.rarity }).from(schema.fish),
      loadFishMasteryProtection(playerId, tx),
      loadPlayerSpecialBaitState(playerId, tx),
    ]);
    const fishRarityById = new Map<string, string>(
      (fishDefs as Array<{ id: string; rarity: string }>).map((f) => [String(f.id), String(f.rarity)]),
    );

    const toClearFishIds: string[] = [];
    let totalFishBroken = 0;
    let essenceGained = 0;

    for (const row of invRows) {
      const qty = Math.max(0, Math.floor(Number(row.quantity ?? 0)));
      if (qty <= 0) continue;
      const rarity = fishRarityById.get(row.fishId);
      if (!rarity || !allowedSet.has(rarity)) continue;
      if (row.isLocked || masteryProtection.isMasteryLocked(row.fishId)) continue;
      toClearFishIds.push(row.fishId);
      totalFishBroken += qty;
      essenceGained += qty * BREAKDOWN_ESSENCE_BY_RARITY[rarity].essence;
    }

    if (totalFishBroken <= 0) {
      throw new AppError('NO_ELIGIBLE_FISH', '所选稀有度中没有可分解的未锁定鱼获。');
    }

    for (let i = 0; i < toClearFishIds.length; i += 200) {
      const chunk = toClearFishIds.slice(i, i + 200);
      await tx.update(schema.playerInventoryFish)
        .set({ quantity: 0 })
        .where(and(
          eq(schema.playerInventoryFish.playerId, playerId),
          inArray(schema.playerInventoryFish.fishId, chunk),
        ));
    }

    state.essence += essenceGained;
    await savePlayerSpecialBaitState(playerId, state, tx);
    return { totalFishBroken, essenceGained };
  });

  const overview = await getBaitWorkshopOverview(playerId);
  return { ...result, overview };
}

export async function craftSpecialBait(playerId: string, baitId: SpecialBaitId, batches: number) {
  const recipe = getSpecialBaitRecipe(baitId);
  if (!recipe) throw new AppError('INVALID_BAIT', '未知的特制鱼饵配方。');
  const count = Math.floor(Number(batches));
  if (!Number.isSafeInteger(count) || count < 1 || count > 10_000) {
    throw new AppError('INVALID_BATCHES', '合成组数必须在 1 至 10,000 之间。');
  }

  const totalEssence = recipe.essenceCost * count;
  const totalGold = recipe.goldCost * count;
  const totalCrystals = recipe.legendaryCrystalCost * count;
  const craftedQuantity = recipe.batchQuantity * count;

  await withPlayerLock(playerId, async (tx) => {
    const [playerRow, state, itemsMap] = await Promise.all([
      tx.select({ gold: schema.players.gold }).from(schema.players).where(eq(schema.players.id, playerId)),
      loadPlayerSpecialBaitState(playerId, tx),
      totalCrystals > 0 ? loadPlayerItemsMap(playerId, tx) : Promise.resolve({} as Record<string, number>),
    ]);

    const currentGold = Math.max(0, Math.floor(Number(playerRow[0]?.gold ?? 0)));
    if (state.essence < totalEssence) {
      throw new AppError('INSUFFICIENT_ESSENCE', `鱼肉精粹不足，需要 ${totalEssence.toLocaleString('zh-CN')} 点。`);
    }
    if (currentGold < totalGold) {
      throw new AppError('INSUFFICIENT_GOLD', `金币不足，需要 ${totalGold.toLocaleString('zh-CN')} 金币。`);
    }
    if (totalCrystals > 0) {
      const currentCrystals = Math.max(0, Math.floor(Number(itemsMap.legendary_gear_crystal ?? 0)));
      if (currentCrystals < totalCrystals) {
        throw new AppError('INSUFFICIENT_CRYSTALS', `传说结晶不足，需要 ${totalCrystals} 颗。`);
      }
      itemsMap.legendary_gear_crystal = currentCrystals - totalCrystals;
      const itemKey = `player-items:${playerId}`;
      await tx.insert(schema.globalSettings).values({ key: itemKey, value: itemsMap }).onConflictDoUpdate({
        target: schema.globalSettings.key,
        set: { value: itemsMap, updatedAt: new Date() },
      });
    }

    if (totalGold > 0) {
      await tx.update(schema.players)
        .set({ gold: sql`${schema.players.gold} - ${totalGold}` })
        .where(eq(schema.players.id, playerId));
    }

    state.essence -= totalEssence;
    state.inventory[baitId] = (state.inventory[baitId] ?? 0) + craftedQuantity;
    await savePlayerSpecialBaitState(playerId, state, tx);
  });

  const overview = await getBaitWorkshopOverview(playerId);
  return {
    baitId,
    baitName: recipe.name,
    batches: count,
    craftedQuantity,
    essenceSpent: totalEssence,
    goldSpent: totalGold,
    crystalsSpent: totalCrystals,
    overview,
  };
}

export async function equipSpecialBait(playerId: string, baitId: SpecialBaitId | null) {
  await withPlayerLock(playerId, async (tx) => {
    const state = await loadPlayerSpecialBaitState(playerId, tx);
    if (baitId === null) {
      state.equippedBaitId = null;
    } else {
      const recipe = getSpecialBaitRecipe(baitId);
      if (!recipe) throw new AppError('INVALID_BAIT', '未知的特制鱼饵。');
      if ((state.inventory[baitId] ?? 0) <= 0) {
        throw new AppError('INSUFFICIENT_BAIT', `${recipe.name}库存不足，请先合成。`);
      }
      state.equippedBaitId = baitId;
    }
    await savePlayerSpecialBaitState(playerId, state, tx);
  });
  return getBaitWorkshopOverview(playerId);
}
