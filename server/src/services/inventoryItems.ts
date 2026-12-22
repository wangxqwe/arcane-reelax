import { eq } from 'drizzle-orm';
import { db } from '../db/client.js';
import * as schema from '../db/schema.js';
import { ARCANE_GUIDANCE_ITEM_META } from './arcaneGuidance.js';
import { EVENT_RED_PACKET_ITEM_META } from './redPacket.js';

export const INVENTORY_ITEMS = [
  { itemId: 'furnace_carbon', name: '炉岩碳', description: '用于魔法石升阶与单槽重随。永烬炉海与回环岁海的神器掉落事件分别产出 10 / 12 份，可在道具市场交易。', definitionVersion: 'v2', imagePath: '/items/furnace-carbon.webp', category: 'material', marketSellerFeeBasisPoints: 1500, openReward: null },
  { itemId: 'legendary_gear_crystal', name: '传说结晶', description: '分解同档装备获得，用于装备破限与魔法石培养，可在道具市场交易。', definitionVersion: 'v1', imagePath: '/items/legendary-gear-crystal.webp', category: 'material', marketSellerFeeBasisPoints: 1500, openReward: null },
  { itemId: 'mythic_gear_crystal', name: '神话结晶', description: '分解同档装备获得，用于装备破限与魔法石培养，可在道具市场交易。', definitionVersion: 'v1', imagePath: '/items/mythic-gear-crystal.webp', category: 'material', marketSellerFeeBasisPoints: 1500, openReward: null },
  { itemId: 'exotic_gear_crystal', name: '奇异结晶', description: '分解同档装备获得，用于装备破限与魔法石培养，可在道具市场交易。', definitionVersion: 'v1', imagePath: '/items/exotic-gear-crystal.webp', category: 'material', marketSellerFeeBasisPoints: 1500, openReward: null },
  { itemId: 'relic_fragment_gift_box', name: '遗物碎片礼盒', description: '开启后固定获得 800 遗物和 80 奥秘碎片。', definitionVersion: 'v2', imagePath: '/items/relic-fragment-gift-box.webp', category: 'consumable', marketSellerFeeBasisPoints: 1800, openReward: { relics: 800, fragments: 80 } },
  ARCANE_GUIDANCE_ITEM_META,
  EVENT_RED_PACKET_ITEM_META,
];

export async function loadItemCounts(playerId: string, conn: Pick<typeof db, 'select'> = db): Promise<Record<string, number>> {
  const row = (await conn.select().from(schema.globalSettings).where(eq(schema.globalSettings.key, `player-items:${playerId}`)))[0];
  return row?.value && typeof row.value === 'object' ? row.value as Record<string, number> : {};
}
