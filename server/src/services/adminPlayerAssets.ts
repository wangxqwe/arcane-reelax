import { and, asc, eq, gt } from 'drizzle-orm';
import { z } from 'zod';
import { db } from '../db/client.js';
import { players, chests, playerChests, baits, playerBaits, rods, playerRods, fish, playerInventoryFish, adminAuditLogs } from '../db/schema.js';
import { AppError } from '../util/errors.js';
import { loadArcaneGuidanceCharges } from './arcaneGuidance.js';
import { INVENTORY_ITEMS, loadItemCounts } from './inventoryItems.js';
import { lockPlayerTx } from './playerLock.js';
import { ensureCanonicalTitles, getPlayerTitlesState, GM_TITLE, grantPlayerSpecialTitleTx } from './titles.js';

async function requirePlayer(playerId: string, conn: Pick<typeof db, 'select'>) {
  const [player] = await conn.select({ id: players.id, publicId: players.publicId, nickname: players.nickname })
    .from(players).where(eq(players.id, playerId));
  if (!player) throw new AppError('PLAYER_NOT_FOUND', '玩家不存在。', 404);
  return player;
}

export async function getAdminBackpack(playerId: string) {
  return db.transaction(async tx => {
    await requirePlayer(playerId, tx);
    const counts = await loadItemCounts(playerId, tx);
    const charges = await loadArcaneGuidanceCharges(playerId, tx);
    const chestRows = await tx.select({ id: chests.id, name: chests.name, quantity: playerChests.quantity })
      .from(playerChests).innerJoin(chests, eq(playerChests.chestId, chests.id))
      .where(and(eq(playerChests.playerId, playerId), gt(playerChests.quantity, 0))).orderBy(asc(chests.orderIndex));
    const baitRows = await tx.select({ id: baits.id, name: baits.name, quantity: playerBaits.quantity })
      .from(playerBaits).innerJoin(baits, eq(playerBaits.baitId, baits.id))
      .where(and(eq(playerBaits.playerId, playerId), gt(playerBaits.quantity, 0))).orderBy(asc(baits.orderIndex));
    const rodRows = await tx.select({ id: rods.id, name: rods.name, level: playerRods.level })
      .from(playerRods).innerJoin(rods, eq(playerRods.rodId, rods.id))
      .where(and(eq(playerRods.playerId, playerId), eq(playerRods.isOwned, true))).orderBy(asc(rods.orderIndex));
    const fishRows = await tx.select({ id: fish.id, name: fish.name, quantity: playerInventoryFish.quantity, imagePath: fish.imagePath })
      .from(playerInventoryFish).innerJoin(fish, eq(playerInventoryFish.fishId, fish.id))
      .where(and(eq(playerInventoryFish.playerId, playerId), gt(playerInventoryFish.quantity, 0))).orderBy(asc(fish.id));
    return {
      charges,
      items: [
        ...Object.entries(counts).filter(([, n]) => Number.isSafeInteger(n) && n > 0).map(([id, quantity]) => {
          const meta = INVENTORY_ITEMS.find(item => item.itemId === id);
          return { id, name: meta?.name ?? id, quantity, imagePath: meta?.imagePath,
            category: meta ? (meta.category === 'material' ? '材料' : '消耗品') : '其他' };
        }),
        ...chestRows.map(row => ({ ...row, category: '宝箱' })),
        ...baitRows.map(row => ({ ...row, category: '鱼饵' })),
        ...rodRows.map(row => ({ ...row, category: '鱼竿', quantity: 1 })),
        ...fishRows.map(row => ({ ...row, category: '渔获' })),
      ],
    };
  }, { isolationLevel: 'repeatable read', accessMode: 'read only' });
}

export async function getAdminTitles(playerId: string) {
  await requirePlayer(playerId, db);
  return getPlayerTitlesState(playerId);
}

const titleInput = z.object({
  titleId: z.string().trim().min(1).max(64),
  reason: z.string().trim().min(1).max(120),
}).strict();

export async function grantAdminTitle(playerId: string, input: unknown, actor: string) {
  const { titleId, reason } = titleInput.parse(input);
  if (titleId === GM_TITLE.id) throw new AppError('TITLE_RESERVED', 'GM 专属称号不可发放。', 403);
  await ensureCanonicalTitles();
  return db.transaction(async tx => {
    await lockPlayerTx(tx, playerId);
    const player = await requirePlayer(playerId, tx);
    const state = await getPlayerTitlesState(playerId, tx);
    const title = state.titles.find(t => t.id === titleId);
    if (!title) throw new AppError('TITLE_NOT_FOUND', '称号不存在。', 404);
    if (title.isUnlocked) throw new AppError('TITLE_OWNED', '该玩家已经拥有此称号。', 409);
    await grantPlayerSpecialTitleTx(tx, playerId, titleId);
    await tx.insert(adminAuditLogs).values({
      actor, action: 'player.grant_title', targetType: 'player', targetId: playerId,
      details: { publicId: player.publicId, nickname: player.nickname, titleId, titleName: title.name, reason },
    });
    return { titleId, success: true };
  });
}
