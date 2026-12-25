import { describe, expect, it } from 'vitest';
import {
  ALL_SUPPORTED_NOTIFICATION_KINDS,
  formatGlobalNotificationRow,
  isBroadcastableNotificationRow,
  type NotificationCatalogFish,
  type NotificationPlayerMeta,
} from './globalNotifications.js';
import { VOID_TRUE_GOD_FISH } from './voidRift.js';

const sampleFishMap = new Map<string, NotificationCatalogFish>([
  ['f_arcane', { id: 'f_arcane', name: '星渊奥秘鲸', biomeId: 'b_015', rarity: 'arcane', imagePath: '/fish/f_arcane.webp' }],
  ['f_exotic', { id: 'f_exotic', name: '赤焰奇异鲨', biomeId: 'b_016', rarity: 'exotic', imagePath: '/fish/f_exotic.webp' }],
  ['f_legend', { id: 'f_legend', name: '古潮传说鳗', biomeId: 'b_012', rarity: 'legendary', imagePath: '/fish/f_legend.webp' }],
  ['f_common', { id: 'f_common', name: '浅滩小鱼', biomeId: 'b_001', rarity: 'common', imagePath: '/fish/f_common.webp' }],
]);

const sampleBiomeMap = new Map<string, string>([
  ['b_001', '晨风浅湾'],
  ['b_012', '熔潮环礁'],
  ['b_015', '圣辉天海'],
  ['b_016', '永烬熔海'],
]);

const samplePlayer: NotificationPlayerMeta = {
  id: '00000000-0000-0000-0000-000000000001',
  publicId: 10001,
  nickname: '测试钓友',
  level: 5000,
  avatarId: 'moonfall-scout',
  nameStyleMode: 'default',
  nameStyleColors: [],
  nameStyleAngle: null,
};

const now = new Date('2026-12-24T07:00:00Z');
const endsAt = new Date('2026-12-24T07:01:00Z');

function fmt(kind: string, fishId: string | null, quantity = 1) {
  return formatGlobalNotificationRow(
    { id: `id-${kind}`, kind, playerId: samplePlayer.id, fishId, quantity, startsAt: now, endsAt },
    {
      fishMap: sampleFishMap,
      biomeMap: sampleBiomeMap,
      player: samplePlayer,
      reincarnationRound: 5,
      avatarFrameId: 'aquarium_glass',
      equippedTitle: null,
    },
  );
}

describe('globalNotifications unified formatter', () => {
  it('supports all 16 distinct notification kinds without overlapping source labels or broken imagery', () => {
    expect(ALL_SUPPORTED_NOTIFICATION_KINDS).toHaveLength(16);

    // 1. Regular rare catches
    const arcaneCatch = fmt('rare_catch', 'f_arcane', 1);
    expect(arcaneCatch?.kind).toBe('rare_catch');
    expect(arcaneCatch?.category).toBe('arcane');
    expect(arcaneCatch?.sourceLabel).toBe('圣辉天海');
    expect(arcaneCatch?.actionLabel).toBe('捕获了');
    expect(arcaneCatch?.identity?.reincarnationRound).toBe(5);
    expect(arcaneCatch?.identity?.avatar.frameId).toBe('aquarium_glass');

    // Non-exotic/arcane rare_catch is filtered out
    expect(isBroadcastableNotificationRow({ kind: 'rare_catch', fishId: 'f_common' }, sampleFishMap)).toBe(false);
    expect(fmt('rare_catch', 'f_common')).toBeNull();

    // 2. Arcane surge items vs Golden Tide vs Red Packet (distinct sources, never mislabeled as 奥秘涌流)
    const surgeBox = fmt('arcane_surge_gift_box', null, 2);
    expect(surgeBox?.sourceLabel).toBe('奥秘涌流');
    expect(surgeBox?.displayName).toBe('遗物碎片礼盒');
    expect(surgeBox?.quantity).toBe(2);

    const surgeGuide = fmt('arcane_surge_guidance', null, 1);
    expect(surgeGuide?.sourceLabel).toBe('奥秘涌流');
    expect(surgeGuide?.displayName).toBe('奥秘指引');
    expect(surgeGuide?.displayImagePath).toBe('/items/arcane-guidance.webp');

    const gtFish = fmt('golden_tide_fish', 'f_exotic', 1);
    expect(gtFish?.category).toBe('exotic');
    expect(gtFish?.sourceLabel).toBe('千金引潮');
    expect(gtFish?.actionLabel).toBe('引潮斩获了');
    expect(gtFish?.detailText).toBe('永烬熔海');

    const gtChest = fmt('golden_tide_item', 'arcane_gear_chest', 1);
    expect(gtChest?.category).toBe('rare_items');
    expect(gtChest?.sourceLabel).toBe('千金引潮');
    expect(gtChest?.displayName).toBe('奥术宝箱');

    const rpFish = fmt('red_packet_fish', 'f_arcane', 1);
    expect(rpFish?.category).toBe('arcane');
    expect(rpFish?.sourceLabel).toBe('活动红包');
    expect(rpFish?.actionLabel).toBe('开出了');

    const rpGuide = fmt('red_packet_item', 'arcane_guidance', 1);
    expect(rpGuide?.category).toBe('rare_items');
    expect(rpGuide?.sourceLabel).toBe('活动红包');
    expect(rpGuide?.displayName).toBe('奥秘指引');

    // 3. Variant & Shiny Spirit
    const variantCatch = fmt('phantom_variant_catch', 'f_legend|starlight', 1);
    expect(variantCatch?.category).toBe('variant_spirit');
    expect(variantCatch?.displayName).toBe('【星辉异色】古潮传说鳗');
    expect(variantCatch?.sourceLabel).toBe('熔潮环礁');

    const shinySpirit = fmt('phantom_shiny_spirit', 'astral_whale', 1);
    expect(shinySpirit?.category).toBe('variant_spirit');
    expect(shinySpirit?.sourceLabel).toBe('幻潮灵蛋孵化');
    expect(shinySpirit?.actionLabel).toBe('孵化出了');
    expect(shinySpirit?.displayName).toContain('天穹幼鲸');
    expect(shinySpirit?.displayImagePath).toContain('/sea-spirits/');

    // 4. Void Rift True God & Trophy World Record / Legendary Giant
    const riftGod = fmt('void_rift_true_god', VOID_TRUE_GOD_FISH[0]!.id, 1);
    expect(riftGod?.category).toBe('trophy_rift');
    expect(riftGod?.sourceLabel).toBe('虚空潮汐裂隙 · Ⅲ 阶');
    expect(riftGod?.displayName).toContain('虚空真神');
    expect(riftGod?.displayImagePath).toContain('/fish/rift_');

    const worldRec = fmt('trophy_world_record', 'f_arcane', 245_600);
    expect(worldRec?.category).toBe('trophy_rift');
    expect(worldRec?.actionLabel).toBe('刷新了纪录');
    expect(worldRec?.detailText).toBe('245.60 kg');
    expect(worldRec?.quantity).toBe(1);

    const legGiant = fmt('trophy_legendary', 'f_legend', 120_500);
    expect(legGiant?.category).toBe('trophy_rift');
    expect(legGiant?.badgeLabel).toBe('传奇巨物');
    expect(legGiant?.detailText).toBe('120.50 kg');
    expect(legGiant?.quantity).toBe(1);

    // 5. Christmas events (stocking jackpot, wish jackpot, tree stage, fish king)
    const xmasSock = fmt('christmas_jackpot', 'exotic_gear_crystal', 1);
    expect(xmasSock?.category).toBe('events');
    expect(xmasSock?.sourceLabel).toBe('圣诞礼袜');
    expect(xmasSock?.actionLabel).toBe('拆出了');
    expect(xmasSock?.displayImagePath).toBe('/items/exotic-gear-crystal.webp');

    const xmasWish = fmt('christmas_wish_jackpot', 'arcane_guidance', 1);
    expect(xmasWish?.category).toBe('events');
    expect(xmasWish?.sourceLabel).toBe('圣诞极光许愿');
    expect(xmasWish?.actionLabel).toBe('许愿获得了');
    expect(xmasWish?.displayName).toBe('奥秘指引');

    const xmasTree = fmt('christmas_tree_stage', 'stage_5', 5);
    expect(xmasTree?.category).toBe('events');
    expect(xmasTree?.actionLabel).toBe('点亮了');
    expect(xmasTree?.quantity).toBe(1);

    const xmasKing = fmt('christmas_fish_king', 'dragon', 666_000);
    expect(xmasKing?.category).toBe('events');
    expect(xmasKing?.displayName).toBe('【圣诞鱼王】永夜圣辉龙');
    expect(xmasKing?.detailText).toBe('666.00 kg');
  });
});
