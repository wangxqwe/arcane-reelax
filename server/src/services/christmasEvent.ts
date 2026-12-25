import {
  CONTRIBUTIONS, KINGS, KING_CHANCE, KING_PITY, SUPER_POOL, WISH_COST, WISH_MILESTONES,
  drawFestivalRewards, newFestivalRecord, rollKings, wishPool, type FestivalRecord,
} from './christmasFestival.js';
import { and, eq, sql } from 'drizzle-orm';
import { db } from '../db/client.js';
import * as schema from '../db/schema.js';
import { AppError } from '../util/errors.js';
import { withPlayerLock } from './playerLock.js';
import { ARCANE_GUIDANCE_ITEM_ID } from './arcaneGuidance.js';
import { addPlayerLighthouseFreeDrawsTx } from '../routes/lighthouse.js';
import { loadPlayerSpecialBaitState, savePlayerSpecialBaitState } from './specialBait.js';
import {
  type AvatarFrameId,
  ensureVoidRiftTables,
  normalizeUnlockedAvatarFrames,
  unlockPlayerAvatarFrameTx,
} from './avatarFrames.js';
import {
  ensureCanonicalTitles,
  grantPlayerSpecialTitleTx,
  loadOwnedLighthouseAndShopTitleIds,
} from './titles.js';

export const CHRISTMAS_EVENT_KEY = 'christmas_2026';
export const CHRISTMAS_CONFIG_KEY = 'christmas-2026:config';

// Beijing time (UTC+8):
// Preview: 2026-12-19 00:00:00 ~ 2026-12-22 23:59:59
// Active:  2026-12-23 00:00:00 ~ 2027-01-03 23:59:59 (12 days)
// Grace:   2027-01-04 00:00:00 ~ 2027-01-05 23:59:59 (2 days redeem/open grace)
export const DEFAULT_CHRISTMAS_CONFIG = {
  enabled: true,
  previewAt: '2026-12-19T00:00:00+08:00',
  startsAt: '2026-12-23T00:00:00+08:00',
  endsAt: '2027-01-03T23:59:59+08:00',
  redeemEndsAt: '2027-01-05T23:59:59+08:00',
};

export interface ChristmasEventConfig {
  enabled: boolean;
  previewAt: string;
  startsAt: string;
  endsAt: string;
  redeemEndsAt: string;
}

export type ChristmasPhase = 'hidden' | 'preview' | 'active' | 'grace' | 'ended';

export const DAILY_BELL_DROP_CAP = 600;
export const DAILY_STOCKING_DROP_CAP = 12;
const GOLDEN_STOCKING_DROP_CAP = 18;
const STOCKING_DROP_BP = 80;
const STOCKING_EXOTIC_BP = 100;
const STOCKING_GUIDANCE_BP = 30;
// Keep the random chance and the hard guarantee in balance across cast batches.
const CHRISTMAS_FISH_DROP_BP = 18;
export const CHRISTMAS_FISH_PITY_CASTS = 600;
export const TREE_REPEAT_BLESSING_STEP = 30_000;

export interface ChristmasRewardBundle {
  gold?: number;
  relics?: number;
  fragments?: number;
  furnaceCarbon?: number;
  legendaryCrystal?: number;
  mythicCrystal?: number;
  exoticCrystal?: number;
  giftBoxes?: number;
  arcaneGuidance?: number;
  lighthouseDraws?: number;
  fishEssence?: number;
  bells?: number;
  stockings?: number;
  avatarFrameId?: Exclude<AvatarFrameId, 'rift_sovereign'>;
  titleId?: string;
}

export interface ChristmasTreeStageDef {
  stage: number;
  name: string;
  requiredBells: number;
  blessingName: string;
  blessingDurationHours: number;
  xpBonusBp: number;
  goldBonusBp: number;
  trophyRateBp: number;
  highRarityWeightBp: number;
  extraFishChanceBp: number;
  blessingDesc: string;
  stageRewards: ChristmasRewardBundle;
}

export const CHRISTMAS_TREE_STAGES: readonly ChristmasTreeStageDef[] = [
  {
    stage: 1,
    name: '霜松初醒',
    requiredBells: 3_000,
    blessingName: '冬夜暖流',
    blessingDurationHours: 4,
    xpBonusBp: 1000,
    goldBonusBp: 0,
    trophyRateBp: 0,
    highRarityWeightBp: 0,
    extraFishChanceBp: 0,
    blessingDesc: '全服经验 +10%（持续 4 小时）',
    stageRewards: { furnaceCarbon: 15, giftBoxes: 2, lighthouseDraws: 2 },
  },
  {
    stage: 2,
    name: '铃声渐起',
    requiredBells: 10_000,
    blessingName: '铃音丰潮',
    blessingDurationHours: 6,
    xpBonusBp: 1200,
    goldBonusBp: 1500,
    trophyRateBp: 0,
    highRarityWeightBp: 0,
    extraFishChanceBp: 0,
    blessingDesc: '全服经验 +12%、直接金币 +15%（持续 6 小时）',
    stageRewards: { legendaryCrystal: 5, furnaceCarbon: 25, lighthouseDraws: 3 },
  },
  {
    stage: 3,
    name: '星灯长明',
    requiredBells: 25_000,
    blessingName: '星灯映水',
    blessingDurationHours: 6,
    xpBonusBp: 1500,
    goldBonusBp: 1500,
    trophyRateBp: 2000,
    highRarityWeightBp: 0,
    extraFishChanceBp: 0,
    blessingDesc: '全服经验 +15%、直接金币 +15%、巨物概率 +20%（持续 6 小时）',
    stageRewards: { mythicCrystal: 2, giftBoxes: 4, stockings: 3 },
  },
  {
    stage: 4,
    name: '极光降临',
    requiredBells: 50_000,
    blessingName: '圣诞极光',
    blessingDurationHours: 8,
    xpBonusBp: 2000,
    goldBonusBp: 1500,
    trophyRateBp: 2000,
    highRarityWeightBp: 1000,
    extraFishChanceBp: 0,
    blessingDesc: '全服经验 +20%、直接金币 +15%、巨物概率 +20%、传说~奥秘权重 +10%（持续 8 小时）',
    stageRewards: { mythicCrystal: 3, furnaceCarbon: 35, lighthouseDraws: 4, arcaneGuidance: 1 },
  },
  {
    stage: 5,
    name: '圣诞奇迹树',
    requiredBells: 90_000,
    blessingName: '冬潮圣夜',
    blessingDurationHours: 12,
    xpBonusBp: 2500,
    goldBonusBp: 2000,
    trophyRateBp: 2500,
    highRarityWeightBp: 1500,
    extraFishChanceBp: 500,
    blessingDesc: '全服经验 +25%、直接金币 +20%、巨物概率 +25%、传说~奥秘权重 +15%、额外 +1 条鱼概率 +5%（持续 12 小时）',
    stageRewards: {
      exoticCrystal: 1,
      mythicCrystal: 2,
      avatarFrameId: 'snow_wreath',
      titleId: 'winter_giftbearer',
    },
  },
];

export interface ChristmasFishDef {
  id: string;
  name: string;
  rarity: 'fine' | 'rare' | 'epic' | 'legendary' | 'mythic' | 'exotic';
  rarityLabel: string;
  icon: string;
  accentColor: string;
  description: string;
  weight: number;
  exchangeBells: number;
  exchangeEssence: number;
}

export const CHRISTMAS_FISH_DEFS: readonly ChristmasFishDef[] = [
  {
    id: 'xmas_candy_clownfish',
    name: '拐杖糖小丑鱼',
    rarity: 'fine',
    rarityLabel: '精良',
    icon: '🍬',
    accentColor: '#f43f5e',
    description: '红白条纹在冬潮中闪烁微甜气息，是圣诞海岸最先游来的小精灵。',
    weight: 34,
    exchangeBells: 20,
    exchangeEssence: 35,
  },
  {
    id: 'xmas_snowman_puffer',
    name: '雪人圆河豚',
    rarity: 'rare',
    rarityLabel: '稀有',
    icon: '⛄',
    accentColor: '#38bdf8',
    description: '受惊时会鼓成一颗戴着红围巾的圆滚雪球，随浪轻轻漂浮。',
    weight: 26,
    exchangeBells: 30,
    exchangeEssence: 50,
  },
  {
    id: 'xmas_bell_koi',
    name: '金铃锦鲤',
    rarity: 'epic',
    rarityLabel: '史诗',
    icon: '🔔',
    accentColor: '#f59e0b',
    description: '尾鳍摆动时仿佛能听见遥远雪夜传来的清脆铃音。',
    weight: 18,
    exchangeBells: 45,
    exchangeEssence: 80,
  },
  {
    id: 'xmas_mistletoe_jelly',
    name: '槲寄生星水母',
    rarity: 'legendary',
    rarityLabel: '传说',
    icon: '🌿',
    accentColor: '#10b981',
    description: '半透明伞盖如冬青星灯般微亮，据说在其下相遇的钓手会迎来好运。',
    weight: 12,
    exchangeBells: 70,
    exchangeEssence: 120,
  },
  {
    id: 'xmas_aurora_reindeer_whale',
    name: '极光驯鹿鲸',
    rarity: 'mythic',
    rarityLabel: '神话',
    icon: '🦌',
    accentColor: '#a855f7',
    description: '头顶晶莹鹿角般的冰棱珊瑚，破水时会拖曳出一缕翡翠极光。',
    weight: 7,
    exchangeBells: 120,
    exchangeEssence: 200,
  },
  {
    id: 'xmas_starlight_dragon',
    name: '圣诞星辉圣龙',
    rarity: 'exotic',
    rarityLabel: '奇异',
    icon: '🐉',
    accentColor: '#facc15',
    description: '唯有在岁末星雪交汇之夜才会现身的祥瑞海龙，鳞片映照着整片圣夜星河。',
    weight: 3,
    exchangeBells: 220,
    exchangeEssence: 360,
  },
];

export const CHRISTMAS_FISH_MAP = new Map(CHRISTMAS_FISH_DEFS.map((f) => [f.id, f]));

export interface ChristmasCollectionMilestoneDef {
  requiredCount: number;
  title: string;
  rewards: ChristmasRewardBundle;
}

export const CHRISTMAS_COLLECTION_MILESTONES: readonly ChristmasCollectionMilestoneDef[] = [
  {
    requiredCount: 3,
    title: '冬潮初遇（集齐 3/6 种圣诞鱼）',
    rewards: { lighthouseDraws: 3, furnaceCarbon: 35, mythicCrystal: 1 },
  },
  {
    requiredCount: 6,
    title: '星雪全录（集齐 6/6 种圣诞鱼）',
    rewards: {
      exoticCrystal: 1,
      mythicCrystal: 2,
      avatarFrameId: 'aurora_antler',
      titleId: 'aurora_christmas_star',
    },
  },
];

export interface ChristmasCalendarDayDef {
  date: string;
  label: string;
  specialLabel: string | null;
  isGolden: boolean;
  rewards: ChristmasRewardBundle;
}

export const CHRISTMAS_CALENDAR_DAYS: readonly ChristmasCalendarDayDef[] = [
  { date: '2026-12-23', label: '12/23', specialLabel: '开幕日', isGolden: false, rewards: { relics: 500, furnaceCarbon: 8, stockings: 1, bells: 80 } },
  { date: '2026-12-24', label: '12/24', specialLabel: '平安夜', isGolden: true, rewards: { lighthouseDraws: 5, furnaceCarbon: 30, giftBoxes: 5, stockings: 3 } },
  { date: '2026-12-25', label: '12/25', specialLabel: '圣诞节', isGolden: true, rewards: { exoticCrystal: 1, mythicCrystal: 3, arcaneGuidance: 1, lighthouseDraws: 5, stockings: 5 } },
  { date: '2026-12-26', label: '12/26', specialLabel: null, isGolden: false, rewards: { relics: 500, furnaceCarbon: 8, stockings: 1, bells: 80 } },
  { date: '2026-12-27', label: '12/27', specialLabel: null, isGolden: false, rewards: { relics: 500, furnaceCarbon: 8, stockings: 1, bells: 80 } },
  { date: '2026-12-28', label: '12/28', specialLabel: null, isGolden: false, rewards: { relics: 500, furnaceCarbon: 8, stockings: 1, bells: 80 } },
  { date: '2026-12-29', label: '12/29', specialLabel: null, isGolden: false, rewards: { relics: 500, furnaceCarbon: 8, stockings: 1, bells: 80 } },
  { date: '2026-12-30', label: '12/30', specialLabel: null, isGolden: false, rewards: { relics: 500, furnaceCarbon: 8, stockings: 1, bells: 80 } },
  { date: '2026-12-31', label: '12/31', specialLabel: '跨年夜', isGolden: false, rewards: { relics: 800, furnaceCarbon: 12, stockings: 2, bells: 120 } },
  { date: '2027-01-01', label: '01/01', specialLabel: '元旦日', isGolden: true, rewards: { mythicCrystal: 3, legendaryCrystal: 6, giftBoxes: 8, lighthouseDraws: 5, stockings: 3 } },
  { date: '2027-01-02', label: '01/02', specialLabel: null, isGolden: false, rewards: { relics: 500, furnaceCarbon: 8, stockings: 1, bells: 80 } },
  { date: '2027-01-03', label: '01/03', specialLabel: '收官日', isGolden: false, rewards: { relics: 800, furnaceCarbon: 12, stockings: 2, bells: 120 } },
];

export const CHRISTMAS_CALENDAR_DAY_MAP = new Map(CHRISTMAS_CALENDAR_DAYS.map((d) => [d.date, d]));

export function dailyStockingCap(chinaDay: string) {
  return CHRISTMAS_CALENDAR_DAY_MAP.get(chinaDay)?.isGolden ? GOLDEN_STOCKING_DROP_CAP : DAILY_STOCKING_DROP_CAP;
}

export interface ChristmasCalendarMilestoneDef {
  requiredDays: number;
  title: string;
  rewards: ChristmasRewardBundle;
}

export const CHRISTMAS_CALENDAR_MILESTONES: readonly ChristmasCalendarMilestoneDef[] = [
  { requiredDays: 3, title: '累计拆袜 3 天', rewards: { giftBoxes: 4, furnaceCarbon: 20, lighthouseDraws: 2 } },
  { requiredDays: 5, title: '累计拆袜 5 天', rewards: { mythicCrystal: 2, legendaryCrystal: 4, fishEssence: 300 } },
  { requiredDays: 7, title: '累计拆袜 7 天', rewards: { exoticCrystal: 2, lighthouseDraws: 4 } },
];

export interface ChristmasShopItemDef {
  id: string;
  name: string;
  category: 'cosmetic' | 'supply';
  description: string;
  cost: number;
  limit: number;
  rewards: ChristmasRewardBundle;
}

export const CHRISTMAS_SHOP_ITEMS: readonly ChristmasShopItemDef[] = [
  {
    id: 'xmas_frame_snow_wreath',
    name: '光环边框 · 星雪花环',
    category: 'cosmetic',
    description: '永久解锁「星雪花环」动态头像光环（也可通过圣诞树 5 阶免费解锁）。',
    cost: 1200,
    limit: 1,
    rewards: { avatarFrameId: 'snow_wreath' },
  },
  {
    id: 'xmas_frame_aurora_antler',
    name: '光环边框 · 极光驯鹿冠',
    category: 'cosmetic',
    description: '永久解锁「极光驯鹿冠」动态头像光环（也可通过集齐 6/6 圣诞鱼免费解锁）。',
    cost: 1600,
    limit: 1,
    rewards: { avatarFrameId: 'aurora_antler' },
  },
  {
    id: 'xmas_title_winter_giftbearer',
    name: '限定称号 · 冬夜赠礼人',
    category: 'cosmetic',
    description: '永久解锁动态特效称号「冬夜赠礼人」（也可通过圣诞树 5 阶免费解锁）。',
    cost: 1000,
    limit: 1,
    rewards: { titleId: 'winter_giftbearer' },
  },
  {
    id: 'xmas_title_aurora_star',
    name: '限定称号 · 极光圣诞之星',
    category: 'cosmetic',
    description: '永久解锁极光流彩称号「极光圣诞之星」（也可通过集齐 6/6 圣诞鱼免费解锁）。',
    cost: 1500,
    limit: 1,
    rewards: { titleId: 'aurora_christmas_star' },
  },
  {
    id: 'xmas_shop_exotic_crystal',
    name: '奇异结晶 ×1',
    category: 'supply',
    description: '用于魔法石开词条槽与结晶兑换，可在道具市场交易。',
    cost: 900,
    limit: 2,
    rewards: { exoticCrystal: 1 },
  },
  {
    id: 'xmas_shop_mythic_crystal',
    name: '神话结晶 ×1',
    category: 'supply',
    description: '用于装备破限、魔法石重随与结晶兑换，可在道具市场交易。',
    cost: 260,
    limit: 6,
    rewards: { mythicCrystal: 1 },
  },
  {
    id: 'xmas_shop_legendary_crystal',
    name: '传说结晶 ×2',
    category: 'supply',
    description: '用于结晶兑换或装备培养，可在道具市场交易。',
    cost: 120,
    limit: 10,
    rewards: { legendaryCrystal: 2 },
  },
  {
    id: 'xmas_shop_furnace_carbon',
    name: '炉岩碳 ×10',
    category: 'supply',
    description: '用于魔法石升阶与词条洗练，可在道具市场交易。',
    cost: 100,
    limit: 12,
    rewards: { furnaceCarbon: 10 },
  },
  {
    id: 'xmas_shop_gift_box',
    name: '遗物碎片礼盒 ×2',
    category: 'supply',
    description: '开启后每盒获得 800 遗物与 80 奥秘碎片，可在道具市场交易。',
    cost: 140,
    limit: 10,
    rewards: { giftBoxes: 2 },
  },
  {
    id: 'xmas_shop_lighthouse',
    name: '灯塔免费抽奖 ×2',
    category: 'supply',
    description: '增加 2 次灯塔免金币抽奖机会。',
    cost: 160,
    limit: 8,
    rewards: { lighthouseDraws: 2 },
  },
  {
    id: 'xmas_shop_arcane_guidance',
    name: '奥秘指引 ×1',
    category: 'supply',
    description: '使用后下一杆必定钓得当前地图奥秘鱼 1 条，可在道具市场交易。',
    cost: 480,
    limit: 1,
    rewards: { arcaneGuidance: 1 },
  },
  {
    id: 'xmas_shop_fish_essence',
    name: '鱼肉精粹 ×120',
    category: 'supply',
    description: '可在商店「鱼饵工坊」合成 4 种特制鱼饵。',
    cost: 90,
    limit: 10,
    rewards: { fishEssence: 120 },
  },
  {
    id: 'xmas_shop_stocking',
    name: '圣诞礼袜 ×1',
    category: 'supply',
    description: '打开随机获得遗物、炉岩碳、结晶、灯塔免费抽奖、奥秘指引等惊喜好礼。',
    cost: 120,
    limit: 15,
    rewards: { stockings: 1 },
  },
];

export const CHRISTMAS_SHOP_MAP = new Map(CHRISTMAS_SHOP_ITEMS.map((item) => [item.id, item]));

export function chinaDateKey(now: Date = new Date()): string {
  const china = new Date(now.getTime() + 8 * 3600_000);
  const y = china.getUTCFullYear();
  const m = String(china.getUTCMonth() + 1).padStart(2, '0');
  const d = String(china.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function resolveChristmasPhase(config: ChristmasEventConfig, now: Date = new Date()): ChristmasPhase {
  if (!config.enabled) return 'hidden';
  const nowMs = now.getTime();
  const previewMs = Date.parse(config.previewAt);
  const startsMs = Date.parse(config.startsAt);
  const endsMs = Date.parse(config.endsAt);
  const redeemEndsMs = Date.parse(config.redeemEndsAt);
  if (Number.isFinite(previewMs) && nowMs < previewMs) return 'hidden';
  if (Number.isFinite(startsMs) && nowMs < startsMs) return 'preview';
  if (Number.isFinite(endsMs) && nowMs <= endsMs) return 'active';
  if (Number.isFinite(redeemEndsMs) && nowMs <= redeemEndsMs) return 'grace';
  return 'ended';
}

export function formatChristmasRewardText(b: ChristmasRewardBundle): string {
  const parts: string[] = [];
  if (b.exoticCrystal) parts.push(`奇异结晶 ×${b.exoticCrystal}`);
  if (b.mythicCrystal) parts.push(`神话结晶 ×${b.mythicCrystal}`);
  if (b.legendaryCrystal) parts.push(`传说结晶 ×${b.legendaryCrystal}`);
  if (b.arcaneGuidance) parts.push(`奥秘指引 ×${b.arcaneGuidance}`);
  if (b.lighthouseDraws) parts.push(`灯塔免费抽奖 ×${b.lighthouseDraws}`);
  if (b.giftBoxes) parts.push(`遗物碎片礼盒 ×${b.giftBoxes}`);
  if (b.furnaceCarbon) parts.push(`炉岩碳 ×${b.furnaceCarbon}`);
  if (b.fishEssence) parts.push(`鱼肉精粹 ×${b.fishEssence}`);
  if (b.relics) parts.push(`遗物 ×${b.relics.toLocaleString('zh-CN')}`);
  if (b.fragments) parts.push(`奥秘碎片 ×${b.fragments}`);
  if (b.gold) parts.push(`金币 ×${b.gold.toLocaleString('zh-CN')}`);
  if (b.stockings) parts.push(`圣诞礼袜 ×${b.stockings}`);
  if (b.bells) parts.push(`圣诞铃铛 ×${b.bells}`);
  if (b.avatarFrameId === 'snow_wreath') parts.push('光环边框「星雪花环」');
  if (b.avatarFrameId === 'aurora_antler') parts.push('光环边框「极光驯鹿冠」');
  if (b.titleId === 'winter_giftbearer') parts.push('限定称号「冬夜赠礼人」');
  if (b.titleId === 'aurora_christmas_star') parts.push('限定称号「极光圣诞之星」');
  if (b.avatarFrameId === 'eternal_night') parts.push('永久头像框「永恒圣夜」');
  if (b.avatarFrameId === 'starlit_tree') parts.push('永久头像框「星耀圣诞树」');
  if (b.titleId === 'polar_wisher') parts.push('限定称号「极夜许愿者」');
  if (b.titleId === 'winter_guardian') parts.push('限定称号「圣诞守护者」');
  return parts.join('、');
}

export function computeTreeStageForBells(totalBells: number): number {
  let stage = 0;
  for (const def of CHRISTMAS_TREE_STAGES) {
    if (totalBells >= def.requiredBells) stage = def.stage;
  }
  return stage;
}

export function rollSingleStockingReward(rng: () => number = Math.random): {
  bundle: ChristmasRewardBundle;
  isJackpot: boolean;
  label: string;
} {
  const r = rng() * 100;
  if (r < STOCKING_EXOTIC_BP / 100) {
    return { bundle: { exoticCrystal: 1 }, isJackpot: true, label: '奇异结晶 ×1' };
  }
  if (r < (STOCKING_EXOTIC_BP + STOCKING_GUIDANCE_BP) / 100) {
    return { bundle: { arcaneGuidance: 1 }, isJackpot: true, label: '奥秘指引 ×1' };
  }
  if (r < 8) {
    return { bundle: { mythicCrystal: 1 }, isJackpot: false, label: '神话结晶 ×1' };
  }
  if (r < 16) {
    const qty = rng() < 0.35 ? 2 : 1;
    return { bundle: { lighthouseDraws: qty }, isJackpot: false, label: `灯塔免费抽奖 ×${qty}` };
  }
  if (r < 26) {
    const qty = rng() < 0.4 ? 2 : 1;
    return { bundle: { legendaryCrystal: qty }, isJackpot: false, label: `传说结晶 ×${qty}` };
  }
  if (r < 38) {
    const qty = rng() < 0.35 ? 2 : 1;
    return { bundle: { giftBoxes: qty }, isJackpot: false, label: `遗物碎片礼盒 ×${qty}` };
  }
  if (r < 54) {
    const qty = 80 + Math.floor(rng() * 101);
    return { bundle: { fishEssence: qty }, isJackpot: false, label: `鱼肉精粹 ×${qty}` };
  }
  if (r < 74) {
    const qty = 4 + Math.floor(rng() * 7);
    return { bundle: { furnaceCarbon: qty }, isJackpot: false, label: `炉岩碳 ×${qty}` };
  }
  const qty = 400 + Math.floor(rng() * 501);
  return { bundle: { relics: qty }, isJackpot: false, label: `遗物 ×${qty}` };
}

export function pickChristmasFish(
  discovered: Record<string, number>,
  rng: () => number = Math.random,
): ChristmasFishDef {
  const weighted = CHRISTMAS_FISH_DEFS.map((f) => {
    const isNew = !(Number(discovered[f.id] ?? 0) > 0);
    return { fish: f, weight: isNew ? f.weight * 3.5 : f.weight };
  });
  const total = weighted.reduce((sum, x) => sum + x.weight, 0);
  let roll = rng() * total;
  for (const item of weighted) {
    roll -= item.weight;
    if (roll < 0) return item.fish;
  }
  return CHRISTMAS_FISH_DEFS[0]!;
}

export function rollChristmasCastDrops(params: {
  castCount: number;
  chinaDay?: string;
  dailyBellsDropped: number;
  dailyStockingsDropped: number;
  fishPityCasts: number;
  fishDiscovered: Record<string, number>;
  blessingActive: boolean;
  rng?: () => number;
}): {
  bellsGained: number;
  stockingsGained: number;
  caughtFishIds: string[];
  nextFishPityCasts: number;
} {
  const rng = params.rng ?? Math.random;
  const casts = Math.max(0, Math.floor(params.castCount));
  let bellsRemaining = Math.max(0, DAILY_BELL_DROP_CAP - params.dailyBellsDropped);
  const cap = dailyStockingCap(params.chinaDay ?? '');
  let stockingsRemaining = Math.max(0, cap - params.dailyStockingsDropped);
  let bellsGained = 0;
  let stockingsGained = 0;
  let pity = Math.max(0, Math.floor(params.fishPityCasts));
  const fishChance = CHRISTMAS_FISH_DROP_BP * (params.blessingActive ? 2 : 1) / 10_000;
  const discoveredCopy: Record<string, number> = { ...params.fishDiscovered };
  const caughtFishIds: string[] = [];

  for (let i = 0; i < casts; i += 1) {
    if (bellsRemaining > 0 && rng() < 0.22) {
      const gain = Math.min(bellsRemaining, rng() < 0.5 ? 2 : 1);
      bellsGained += gain;
      bellsRemaining -= gain;
    }
    if (stockingsRemaining > 0 && rng() < STOCKING_DROP_BP / 10_000) {
      stockingsGained += 1;
      stockingsRemaining -= 1;
    }
    pity += 1;
    if (pity >= CHRISTMAS_FISH_PITY_CASTS || rng() < fishChance) {
      const picked = pickChristmasFish(discoveredCopy, rng);
      caughtFishIds.push(picked.id);
      discoveredCopy[picked.id] = Number(discoveredCopy[picked.id] ?? 0) + 1;
      pity = 0;
    }
  }

  return {
    bellsGained,
    stockingsGained,
    caughtFishIds,
    nextFishPityCasts: pity,
  };
}

// ============ DB Table Ensure & Caches ============

let christmasTablesEnsuredPromise: Promise<void> | null = null;

export async function ensureChristmasTables(): Promise<void> {
  if (!christmasTablesEnsuredPromise) {
    christmasTablesEnsuredPromise = (async () => {
      const check = await db.execute(sql`
        SELECT
          to_regclass('public.christmas_tree_state') AS t,
          to_regclass('public.player_christmas_state') AS p
      `);
      const row = (check as any)?.rows?.[0] ?? {};
      if (!row.t) {
        await db.execute(sql`
          CREATE TABLE IF NOT EXISTS "christmas_tree_state" (
            "event_key" varchar(32) PRIMARY KEY NOT NULL,
            "total_bells" bigint DEFAULT 0 NOT NULL,
            "current_stage" integer DEFAULT 0 NOT NULL,
            "stage_unlocked_at" jsonb DEFAULT '{}'::jsonb NOT NULL,
            "blessing_stage" integer DEFAULT 0 NOT NULL,
            "blessing_ends_at" timestamp,
            "updated_at" timestamp DEFAULT now() NOT NULL
          );
        `);
      }
      if (!row.p) {
        await db.execute(sql`
          CREATE TABLE IF NOT EXISTS "player_christmas_state" (
            "event_key" varchar(32) NOT NULL,
            "player_id" uuid NOT NULL REFERENCES "players"("id") ON DELETE cascade,
            "bells" bigint DEFAULT 0 NOT NULL,
            "snow_points" bigint DEFAULT 0 NOT NULL,
            "bells_donated" bigint DEFAULT 0 NOT NULL,
            "stockings" integer DEFAULT 0 NOT NULL,
            "daily_drop_date" varchar(10),
            "daily_bells_dropped" integer DEFAULT 0 NOT NULL,
            "daily_stockings_dropped" integer DEFAULT 0 NOT NULL,
            "fish_pity_casts" integer DEFAULT 0 NOT NULL,
            "fish_counts" jsonb DEFAULT '{}'::jsonb NOT NULL,
            "fish_discovered" jsonb DEFAULT '{}'::jsonb NOT NULL,
            "claimed_tree_stages" jsonb DEFAULT '[]'::jsonb NOT NULL,
            "claimed_calendar_days" jsonb DEFAULT '[]'::jsonb NOT NULL,
            "claimed_calendar_milestones" jsonb DEFAULT '[]'::jsonb NOT NULL,
            "claimed_collection_milestones" jsonb DEFAULT '[]'::jsonb NOT NULL,
            "shop_purchases" jsonb DEFAULT '{}'::jsonb NOT NULL,
            "updated_at" timestamp DEFAULT now() NOT NULL,
            CONSTRAINT "player_christmas_state_pk" PRIMARY KEY ("event_key", "player_id")
          );
        `);
        await db.execute(sql`
          CREATE INDEX IF NOT EXISTS "player_christmas_state_player_idx"
            ON "player_christmas_state" ("player_id");
        `);
      }
    })().catch((err) => {
      christmasTablesEnsuredPromise = null;
      throw err;
    });
  }
  return christmasTablesEnsuredPromise;
}

let cachedConfig: { expiresAt: number; value: ChristmasEventConfig } | null = null;

export async function loadChristmasConfig(conn: any = db): Promise<ChristmasEventConfig> {
  const now = Date.now();
  if (conn === db && cachedConfig && cachedConfig.expiresAt > now) {
    return cachedConfig.value;
  }
  try {
    const row = (await conn
      .select({ value: schema.globalSettings.value })
      .from(schema.globalSettings)
      .where(eq(schema.globalSettings.key, CHRISTMAS_CONFIG_KEY))
      .limit(1))[0];
    const raw = (row?.value && typeof row.value === 'object' ? row.value : {}) as Partial<ChristmasEventConfig>;
    const cfg: ChristmasEventConfig = {
      enabled: typeof raw.enabled === 'boolean' ? raw.enabled : DEFAULT_CHRISTMAS_CONFIG.enabled,
      previewAt: typeof raw.previewAt === 'string' && raw.previewAt ? raw.previewAt : DEFAULT_CHRISTMAS_CONFIG.previewAt,
      startsAt: typeof raw.startsAt === 'string' && raw.startsAt ? raw.startsAt : DEFAULT_CHRISTMAS_CONFIG.startsAt,
      endsAt: typeof raw.endsAt === 'string' && raw.endsAt ? raw.endsAt : DEFAULT_CHRISTMAS_CONFIG.endsAt,
      redeemEndsAt: typeof raw.redeemEndsAt === 'string' && raw.redeemEndsAt ? raw.redeemEndsAt : DEFAULT_CHRISTMAS_CONFIG.redeemEndsAt,
    };
    if (conn === db) cachedConfig = { expiresAt: now + 15_000, value: cfg };
    return cfg;
  } catch {
    return DEFAULT_CHRISTMAS_CONFIG;
  }
}

export interface ActiveChristmasBlessing {
  stage: number;
  stageName: string;
  blessingName: string;
  blessingDesc: string;
  endsAt: string;
  xpBonusBp: number;
  goldBonusBp: number;
  trophyRateBp: number;
  highRarityWeightBp: number;
  extraFishChanceBp: number;
}

let cachedBlessing: { expiresAt: number; value: ActiveChristmasBlessing | null } | null = null;

export function invalidateChristmasBlessingCache() {
  cachedBlessing = null;
}

export async function loadActiveChristmasBlessing(now: Date = new Date(), conn: any = db): Promise<ActiveChristmasBlessing | null> {
  const nowMs = now.getTime();
  if (conn === db && cachedBlessing && cachedBlessing.expiresAt > nowMs) {
    if (cachedBlessing.value && Date.parse(cachedBlessing.value.endsAt) <= nowMs) {
      return null;
    }
    return cachedBlessing.value;
  }
  await ensureChristmasTables();
  const cfg = await loadChristmasConfig(conn);
  const phase = resolveChristmasPhase(cfg, now);
  if (phase !== 'active' && phase !== 'grace') {
    if (conn === db) cachedBlessing = { expiresAt: nowMs + 10_000, value: null };
    return null;
  }
  const row = (await conn
    .select()
    .from(schema.christmasTreeState)
    .where(eq(schema.christmasTreeState.eventKey, CHRISTMAS_EVENT_KEY))
    .limit(1))[0];
  let active: ActiveChristmasBlessing | null = null;
  if (row && row.blessingStage > 0 && row.blessingEndsAt && row.blessingEndsAt.getTime() > nowMs) {
    const def = CHRISTMAS_TREE_STAGES.find((s) => s.stage === row.blessingStage);
    if (def) {
      active = {
        stage: def.stage,
        stageName: def.name,
        blessingName: def.blessingName,
        blessingDesc: def.blessingDesc,
        endsAt: row.blessingEndsAt.toISOString(),
        xpBonusBp: def.xpBonusBp,
        goldBonusBp: def.goldBonusBp,
        trophyRateBp: def.trophyRateBp,
        highRarityWeightBp: def.highRarityWeightBp,
        extraFishChanceBp: def.extraFishChanceBp,
      };
    }
  }
  if (conn === db) cachedBlessing = { expiresAt: nowMs + 5_000, value: active };
  return active;
}

async function ensureTreeRowTx(tx: any) {
  await tx.insert(schema.christmasTreeState)
    .values({ eventKey: CHRISTMAS_EVENT_KEY })
    .onConflictDoNothing();
  return (await tx
    .select()
    .from(schema.christmasTreeState)
    .where(eq(schema.christmasTreeState.eventKey, CHRISTMAS_EVENT_KEY)))[0]!;
}

async function ensurePlayerChristmasRowTx(tx: any, playerId: string) {
  await tx.insert(schema.playerChristmasState)
    .values({ eventKey: CHRISTMAS_EVENT_KEY, playerId })
    .onConflictDoNothing();
  return (await tx
    .select()
    .from(schema.playerChristmasState)
    .where(and(
      eq(schema.playerChristmasState.eventKey, CHRISTMAS_EVENT_KEY),
      eq(schema.playerChristmasState.playerId, playerId),
    )))[0]!;
}

async function grantChristmasBundleTx(
  tx: any,
  playerId: string,
  b: ChristmasRewardBundle,
  playerRow?: typeof schema.playerChristmasState.$inferSelect,
) {
  const gold = Math.max(0, Math.floor(b.gold ?? 0));
  const relics = Math.max(0, Math.floor(b.relics ?? 0));
  const fragments = Math.max(0, Math.floor(b.fragments ?? 0));
  if (gold > 0 || relics > 0 || fragments > 0) {
    await tx.update(schema.players).set({
      ...(gold > 0 ? { gold: sql`${schema.players.gold} + ${gold}` } : {}),
      ...(relics > 0 ? { relics: sql`${schema.players.relics} + ${relics}` } : {}),
      ...(fragments > 0 ? { fragments: sql`${schema.players.fragments} + ${fragments}` } : {}),
    }).where(eq(schema.players.id, playerId));
  }

  const itemDeltas: Record<string, number> = {};
  if (b.furnaceCarbon && b.furnaceCarbon > 0) itemDeltas.furnace_carbon = Math.floor(b.furnaceCarbon);
  if (b.legendaryCrystal && b.legendaryCrystal > 0) itemDeltas.legendary_gear_crystal = Math.floor(b.legendaryCrystal);
  if (b.mythicCrystal && b.mythicCrystal > 0) itemDeltas.mythic_gear_crystal = Math.floor(b.mythicCrystal);
  if (b.exoticCrystal && b.exoticCrystal > 0) itemDeltas.exotic_gear_crystal = Math.floor(b.exoticCrystal);
  if (b.giftBoxes && b.giftBoxes > 0) itemDeltas.relic_fragment_gift_box = Math.floor(b.giftBoxes);
  if (b.arcaneGuidance && b.arcaneGuidance > 0) itemDeltas[ARCANE_GUIDANCE_ITEM_ID] = Math.floor(b.arcaneGuidance);

  if (Object.keys(itemDeltas).length > 0) {
    const itemKey = `player-items:${playerId}`;
    const itemRow = (await tx.select().from(schema.globalSettings).where(eq(schema.globalSettings.key, itemKey)))[0];
    const counts = itemRow?.value && typeof itemRow.value === 'object'
      ? { ...(itemRow.value as Record<string, number>) }
      : {};
    for (const [itemId, qty] of Object.entries(itemDeltas)) {
      counts[itemId] = Number(counts[itemId] ?? 0) + qty;
    }
    await tx.insert(schema.globalSettings)
      .values({ key: itemKey, value: counts })
      .onConflictDoUpdate({ target: schema.globalSettings.key, set: { value: counts, updatedAt: new Date() } });
  }

  if (b.lighthouseDraws && b.lighthouseDraws > 0) {
    await addPlayerLighthouseFreeDrawsTx(tx, playerId, Math.floor(b.lighthouseDraws));
  }

  if (b.fishEssence && b.fishEssence > 0) {
    const baitState = await loadPlayerSpecialBaitState(playerId, tx);
    baitState.essence = Math.max(0, Number(baitState.essence ?? 0)) + Math.floor(b.fishEssence);
    await savePlayerSpecialBaitState(playerId, baitState, tx);
  }

  if (b.avatarFrameId) {
    await ensureVoidRiftTables();
    await unlockPlayerAvatarFrameTx(tx, playerId, b.avatarFrameId);
  }

  if (b.titleId) {
    await grantPlayerSpecialTitleTx(tx, playerId, b.titleId);
  }

  const bells = Math.max(0, Math.floor(b.bells ?? 0));
  const stockings = Math.max(0, Math.floor(b.stockings ?? 0));
  if (bells > 0 || stockings > 0) {
    if (!playerRow) await ensurePlayerChristmasRowTx(tx, playerId);
    await tx.update(schema.playerChristmasState).set({
      ...(bells > 0 ? { bells: sql`${schema.playerChristmasState.bells} + ${bells}` } : {}),
      ...(stockings > 0 ? { stockings: sql`${schema.playerChristmasState.stockings} + ${stockings}` } : {}),
      updatedAt: new Date(),
    }).where(and(
      eq(schema.playerChristmasState.eventKey, CHRISTMAS_EVENT_KEY),
      eq(schema.playerChristmasState.playerId, playerId),
    ));
  }
}

// The existing player lock serializes fishing, spending and claims across API nodes.
const festivalKey = (playerId: string) => `christmas-2026:festival:${playerId}`;

async function readFestival(conn: typeof db | Pick<typeof db, 'select'>, playerId: string) {
  const [row] = await conn.select({ value: schema.globalSettings.value }).from(schema.globalSettings)
    .where(eq(schema.globalSettings.key, festivalKey(playerId)));
  return (row?.value as FestivalRecord | undefined) ?? newFestivalRecord();
}

async function saveFestival(tx: any, playerId: string, value: FestivalRecord) {
  await tx.insert(schema.globalSettings).values({ key: festivalKey(playerId), value })
    .onConflictDoUpdate({ target: schema.globalSettings.key, set: { value, updatedAt: new Date() } });
}

function festivalOverview(record: FestivalRecord, donated: number, stage: number, phase: ChristmasPhase, now: Date) {
  const redeemable = phase === 'active' || phase === 'grace';
  function reward(id: string, unlocked: boolean, rewards: ChristmasRewardBundle, superStockings = 0) {
    const claimed = record.claimed.includes(id);
    const rewardText = superStockings ? `圣诞超级礼袜 ×${superStockings}（领取即开）` : formatChristmasRewardText(rewards);
    return { id, rewards, superStockings, rewardText, claimed, canClaim: redeemable && unlocked && !claimed };
  }
  const odds = (pool: typeof SUPER_POOL) => pool.map(d => ({ bp: d.bp, label: formatChristmasRewardText(d.rewards) }));
  return {
    contribution: CONTRIBUTIONS.map(m => ({
      threshold: m.threshold, ...reward('bells-' + m.threshold, donated >= m.threshold, m.rewards),
    })),
    wishes: record.wishes, cost: WISH_COST, canWish: redeemable && stage >= 5,
    guideWon: record.guideWon, odds: odds(wishPool(record.guideWon)), superOdds: odds(SUPER_POOL),
    milestones: WISH_MILESTONES.map(m => ({
      threshold: m.threshold, ...reward('wish-' + m.threshold, record.wishes >= m.threshold, m.rewards, m.superStockings),
    })),
    kingPity: record.pity, kingTarget: KING_PITY, kingChance: KING_CHANCE,
    kings: KINGS.map(k => ({
      key: k.id, name: k.name, start: k.start, upcoming: !!k.start && now.getTime() < Date.parse(k.start),
      count: record.kings[k.id]?.count ?? 0, bestGrams: record.kings[k.id]?.bestGrams ?? 0,
      ...reward('king-' + k.id, !!record.kings[k.id]?.count, k.rewards),
    })),
  };
}

type FestivalAction = { kind: 'wish'; count: 1 | 10; expectedWishes: number } | { kind: 'claim'; id: string };

export async function performFestivalAction(playerId: string, action: FestivalAction) {
  await ensureChristmasTables();
  await ensureVoidRiftTables();
  await ensureCanonicalTitles();
  return withPlayerLock(playerId, async tx => {
    const config = await loadChristmasConfig(tx);
    const now = new Date();
    const phase = resolveChristmasPhase(config, now);
    if (phase !== 'active' && phase !== 'grace') throw new AppError('CHRISTMAS_CLOSED', '当前不在活动或兑换期内。', 409);
    const row = await ensurePlayerChristmasRowTx(tx, playerId);
    const tree = await ensureTreeRowTx(tx);
    const record = await readFestival(tx, playerId);
    const festival = festivalOverview(record, Number(row.bellsDonated), computeTreeStageForBells(Number(tree.totalBells)), phase, now);
    let bundle: ChristmasRewardBundle;
    if (action.kind === 'wish') {
      if (!festival.canWish) throw new AppError('TREE_LOCKED', '全服圣诞树点亮五阶后可许愿。', 409);
      if (action.count !== 1 && action.count !== 10) throw new AppError('INVALID_COUNT', '请选择许愿一次或十次。', 400);
      if (record.wishes !== action.expectedWishes) throw new AppError('STALE_WISH', '许愿次数已变动，请核对最新进度。', 409);
      const cost = WISH_COST * action.count;
      if (Number(row.snowPoints) < cost) throw new AppError('NO_POINTS', '雪屋积分不足，请先装点圣诞树。', 409);
      await tx.update(schema.playerChristmasState).set({
        snowPoints: sql`${schema.playerChristmasState.snowPoints} - ${cost}`, updatedAt: now,
      }).where(and(eq(schema.playerChristmasState.eventKey, CHRISTMAS_EVENT_KEY), eq(schema.playerChristmasState.playerId, playerId)));
      bundle = drawFestivalRewards(record, action.count);
    } else {
      const target = [...festival.contribution, ...festival.milestones, ...festival.kings].find(m => m.id === action.id);
      if (!target?.canClaim) throw new AppError('NOT_CLAIMABLE', target?.claimed ? '已领取过该奖励。' : '尚未达成领取条件。', 409);
      record.claimed.push(target.id);
      bundle = target.superStockings ? drawFestivalRewards(record, target.superStockings, true) : target.rewards;
    }
    await grantChristmasBundleTx(tx, playerId, bundle, row);
    await saveFestival(tx, playerId, record);
    if (action.kind === 'wish') {
      if ((bundle.arcaneGuidance ?? 0) > 0) {
        await tx.insert(schema.globalNotifications).values({
          kind: 'christmas_wish_jackpot',
          playerId,
          fishId: 'arcane_guidance',
          quantity: bundle.arcaneGuidance ?? 1,
          startsAt: now,
          endsAt: new Date(now.getTime() + 5 * 60_000),
        });
      }
      if ((bundle.exoticCrystal ?? 0) > 0) {
        await tx.insert(schema.globalNotifications).values({
          kind: 'christmas_wish_jackpot',
          playerId,
          fishId: 'exotic_gear_crystal',
          quantity: bundle.exoticCrystal ?? 1,
          startsAt: now,
          endsAt: new Date(now.getTime() + 5 * 60_000),
        });
      }
    }
    return { rewardText: formatChristmasRewardText(bundle) };
  });
}

// ============ Fishing Integration ============

export async function tryDropChristmasEventRewardsTx(
  tx: any,
  params: { playerId: string; castCount: number; now?: Date },
): Promise<{ bellsGained: number; stockingsGained: number; caughtFishNames: string[] }> {
  const now = params.now ?? new Date();
  const cfg = await loadChristmasConfig(tx);
  if (resolveChristmasPhase(cfg, now) !== 'active') {
    return { bellsGained: 0, stockingsGained: 0, caughtFishNames: [] };
  }
  await ensureChristmasTables();
  const blessing = await loadActiveChristmasBlessing(now, tx);
  const row = await ensurePlayerChristmasRowTx(tx, params.playerId);
  const today = chinaDateKey(now);
  const dailyBells = row.dailyDropDate === today ? Number(row.dailyBellsDropped ?? 0) : 0;
  const dailyStockings = row.dailyDropDate === today ? Number(row.dailyStockingsDropped ?? 0) : 0;
  const fishCounts: Record<string, number> = row.fishCounts && typeof row.fishCounts === 'object' ? { ...(row.fishCounts as Record<string, number>) } : {};
  const fishDiscovered: Record<string, number> = row.fishDiscovered && typeof row.fishDiscovered === 'object' ? { ...(row.fishDiscovered as Record<string, number>) } : {};

  const rolled = rollChristmasCastDrops({
    castCount: params.castCount,
    chinaDay: today,
    dailyBellsDropped: dailyBells,
    dailyStockingsDropped: dailyStockings,
    fishPityCasts: Number(row.fishPityCasts ?? 0),
    fishDiscovered,
    blessingActive: Boolean(blessing),
  });

  if (rolled.bellsGained === 0 && rolled.stockingsGained === 0 && rolled.caughtFishIds.length === 0 && rolled.nextFishPityCasts === Number(row.fishPityCasts ?? 0) && row.dailyDropDate === today) {
    return { bellsGained: 0, stockingsGained: 0, caughtFishNames: [] };
  }

  const caughtFishNames: string[] = [];
  for (const fid of rolled.caughtFishIds) {
    fishCounts[fid] = Number(fishCounts[fid] ?? 0) + 1;
    fishDiscovered[fid] = Number(fishDiscovered[fid] ?? 0) + 1;
    const def = CHRISTMAS_FISH_MAP.get(fid);
    if (def) caughtFishNames.push(def.name);
  }

  await tx.update(schema.playerChristmasState).set({
    bells: sql`${schema.playerChristmasState.bells} + ${rolled.bellsGained}`,
    stockings: sql`${schema.playerChristmasState.stockings} + ${rolled.stockingsGained}`,
    dailyDropDate: today,
    dailyBellsDropped: dailyBells + rolled.bellsGained,
    dailyStockingsDropped: dailyStockings + rolled.stockingsGained,
    fishPityCasts: rolled.nextFishPityCasts,
    fishCounts,
    fishDiscovered,
    updatedAt: now,
  }).where(and(
    eq(schema.playerChristmasState.eventKey, CHRISTMAS_EVENT_KEY),
    eq(schema.playerChristmasState.playerId, params.playerId),
  ));

  if (rolled.caughtFishIds.length) {
    const record = await readFestival(tx, params.playerId);
    const kingsCaught = rollKings(record, rolled.caughtFishIds.length, now);
    caughtFishNames.push(...kingsCaught);
    await saveFestival(tx, params.playerId, record);
    for (const kName of kingsCaught) {
      const kDef = KINGS.find((k) => k.name === kName);
      if (kDef) {
        await tx.insert(schema.globalNotifications).values({
          kind: 'christmas_fish_king',
          playerId: params.playerId,
          fishId: kDef.id,
          quantity: record.kings[kDef.id]?.bestGrams ?? 1,
          startsAt: now,
          endsAt: new Date(now.getTime() + 3 * 60_000),
        });
      }
    }
  }

  return {
    bellsGained: rolled.bellsGained,
    stockingsGained: rolled.stockingsGained,
    caughtFishNames,
  };
}

// ============ Overview & Player Actions ============

export async function getChristmasEventOverview(playerId: string, now: Date = new Date()) {
  await ensureChristmasTables();
  await ensureVoidRiftTables();
  await ensureCanonicalTitles();

  const cfg = await loadChristmasConfig();
  const phase = resolveChristmasPhase(cfg, now);
  const today = chinaDateKey(now);

  const [treeRows, playerRows, riftStateRows, ownedTitles, record] = await Promise.all([
    db.select().from(schema.christmasTreeState).where(eq(schema.christmasTreeState.eventKey, CHRISTMAS_EVENT_KEY)),
    db.select().from(schema.playerChristmasState).where(and(
      eq(schema.playerChristmasState.eventKey, CHRISTMAS_EVENT_KEY),
      eq(schema.playerChristmasState.playerId, playerId),
    )),
    db.select({ unlockedAvatarFrames: schema.playerRiftState.unlockedAvatarFrames })
      .from(schema.playerRiftState)
      .where(eq(schema.playerRiftState.playerId, playerId)),
    loadOwnedLighthouseAndShopTitleIds(playerId),
    readFestival(db, playerId),
  ]);

  const tree = treeRows[0];
  const p = playerRows[0];
  const ownedFrameSet = new Set(normalizeUnlockedAvatarFrames(riftStateRows[0]?.unlockedAvatarFrames));
  const ownedTitleSet = new Set(ownedTitles);

  const totalBells = Number(tree?.totalBells ?? 0);
  const currentStage = computeTreeStageForBells(totalBells);
  const blessing = await loadActiveChristmasBlessing(now);

  const bells = Number(p?.bells ?? 0);
  const snowPoints = Number(p?.snowPoints ?? 0);
  const bellsDonated = Number(p?.bellsDonated ?? 0);
  const stockings = Number(p?.stockings ?? 0);
  const dailyBellsDropped = p?.dailyDropDate === today ? Number(p.dailyBellsDropped ?? 0) : 0;
  const dailyStockingsDropped = p?.dailyDropDate === today ? Number(p.dailyStockingsDropped ?? 0) : 0;
  const fishPityCasts = Number(p?.fishPityCasts ?? 0);
  const fishCounts = (p?.fishCounts && typeof p.fishCounts === 'object' ? p.fishCounts : {}) as Record<string, number>;
  const fishDiscovered = (p?.fishDiscovered && typeof p.fishDiscovered === 'object' ? p.fishDiscovered : {}) as Record<string, number>;
  const claimedTreeStages = new Set<number>(Array.isArray(p?.claimedTreeStages) ? (p!.claimedTreeStages as number[]) : []);
  const claimedCalendarDays = new Set<string>(Array.isArray(p?.claimedCalendarDays) ? (p!.claimedCalendarDays as string[]) : []);
  const claimedCalendarMilestones = new Set<number>(Array.isArray(p?.claimedCalendarMilestones) ? (p!.claimedCalendarMilestones as number[]) : []);
  const claimedCollectionMilestones = new Set<number>(Array.isArray(p?.claimedCollectionMilestones) ? (p!.claimedCollectionMilestones as number[]) : []);
  const shopPurchases = (p?.shopPurchases && typeof p.shopPurchases === 'object' ? p.shopPurchases : {}) as Record<string, number>;

  const treeStages = CHRISTMAS_TREE_STAGES.map((st) => {
    const unlocked = currentStage >= st.stage;
    const claimed = claimedTreeStages.has(st.stage);
    const canClaim = (phase === 'active' || phase === 'grace') && unlocked && !claimed && bellsDonated > 0;
    return {
      ...st,
      rewardText: formatChristmasRewardText(st.stageRewards),
      unlocked,
      claimed,
      canClaim,
    };
  });

  const calendarDays = CHRISTMAS_CALENDAR_DAYS.map((day) => {
    const claimed = claimedCalendarDays.has(day.date);
    const isToday = day.date === today;
    const isPast = day.date < today;
    const canClaim = phase === 'active' && isToday && !claimed;
    return {
      ...day,
      rewardText: formatChristmasRewardText(day.rewards),
      claimed,
      isToday,
      isPast,
      canClaim,
    };
  });

  const calendarClaimedCount = claimedCalendarDays.size;
  const calendarMilestones = CHRISTMAS_CALENDAR_MILESTONES.map((m) => {
    const claimed = claimedCalendarMilestones.has(m.requiredDays);
    const unlocked = calendarClaimedCount >= m.requiredDays;
    return {
      ...m,
      rewardText: formatChristmasRewardText(m.rewards),
      claimed,
      unlocked,
      canClaim: (phase === 'active' || phase === 'grace') && unlocked && !claimed,
    };
  });

  const fishCollection = CHRISTMAS_FISH_DEFS.map((f) => ({
    ...f,
    ownedCount: Math.max(0, Number(fishCounts[f.id] ?? 0)),
    totalCaught: Math.max(0, Number(fishDiscovered[f.id] ?? 0)),
    discovered: Number(fishDiscovered[f.id] ?? 0) > 0,
  }));
  const discoveredFishCount = fishCollection.filter((f) => f.discovered).length;
  const totalOwnedFishCount = fishCollection.reduce((sum, f) => sum + f.ownedCount, 0);

  const collectionMilestones = CHRISTMAS_COLLECTION_MILESTONES.map((m) => {
    const claimed = claimedCollectionMilestones.has(m.requiredCount);
    const unlocked = discoveredFishCount >= m.requiredCount;
    return {
      ...m,
      rewardText: formatChristmasRewardText(m.rewards),
      claimed,
      unlocked,
      canClaim: (phase === 'active' || phase === 'grace') && unlocked && !claimed,
    };
  });

  const totalSpendable = snowPoints + bells;
  const shopItems = CHRISTMAS_SHOP_ITEMS.map((item) => {
    const purchased = Math.max(0, Number(shopPurchases[item.id] ?? 0));
    const alreadyOwnedCosmetic =
      (item.rewards.avatarFrameId ? ownedFrameSet.has(item.rewards.avatarFrameId) : false) ||
      (item.rewards.titleId ? ownedTitleSet.has(item.rewards.titleId) : false);
    const remaining = alreadyOwnedCosmetic ? 0 : Math.max(0, item.limit - purchased);
    return {
      ...item,
      rewardText: formatChristmasRewardText(item.rewards),
      purchased,
      remaining,
      alreadyOwnedCosmetic,
      canBuy: (phase === 'active' || phase === 'grace') && remaining > 0 && totalSpendable >= item.cost,
    };
  });

  const festival = festivalOverview(record, bellsDonated, currentStage, phase, now);
  const hasRedDot =
    [...festival.contribution, ...festival.milestones, ...festival.kings].some(m => m.canClaim) ||
    calendarDays.some((d) => d.canClaim) ||
    calendarMilestones.some((m) => m.canClaim) ||
    treeStages.some((s) => s.canClaim) ||
    collectionMilestones.some((m) => m.canClaim) ||
    ((phase === 'active' || phase === 'grace') && stockings > 0);

  const maxTreeTarget = CHRISTMAS_TREE_STAGES[CHRISTMAS_TREE_STAGES.length - 1]!.requiredBells;
  const nextRepeatBlessingAt = currentStage >= 5
    ? maxTreeTarget + (Math.floor((totalBells - maxTreeTarget) / TREE_REPEAT_BLESSING_STEP) + 1) * TREE_REPEAT_BLESSING_STEP
    : null;

  return {
    eventKey: CHRISTMAS_EVENT_KEY,
    phase,
    config: cfg,
    today,
    hasRedDot,
    festival,
    player: {
      bells,
      snowPoints,
      totalSpendable,
      bellsDonated,
      stockings,
      dailyBellsDropped,
      dailyBellCap: DAILY_BELL_DROP_CAP,
      dailyStockingsDropped,
      dailyStockingCap: dailyStockingCap(today),
      stockingDropBp: STOCKING_DROP_BP,
      stockingExoticBp: STOCKING_EXOTIC_BP,
      stockingGuidanceBp: STOCKING_GUIDANCE_BP,
      fishDropBp: CHRISTMAS_FISH_DROP_BP,
      fishPityCasts,
      fishPityTarget: CHRISTMAS_FISH_PITY_CASTS,
    },
    tree: {
      totalBells,
      currentStage,
      maxStage: CHRISTMAS_TREE_STAGES.length,
      maxTargetBells: maxTreeTarget,
      nextRepeatBlessingAt,
      blessing,
      stages: treeStages,
    },
    calendar: {
      claimedCount: calendarClaimedCount,
      days: calendarDays,
      milestones: calendarMilestones,
    },
    collection: {
      discoveredCount: discoveredFishCount,
      totalCount: CHRISTMAS_FISH_DEFS.length,
      totalOwnedCount: totalOwnedFishCount,
      fish: fishCollection,
      milestones: collectionMilestones,
    },
    shop: {
      items: shopItems,
    },
    serverTime: now.toISOString(),
  };
}

export async function decorateChristmasTree(playerId: string, amountRaw: number) {
  await ensureChristmasTables();
  const now = new Date();
  const cfg = await loadChristmasConfig();
  if (resolveChristmasPhase(cfg, now) !== 'active') {
    throw new AppError('CHRISTMAS_NOT_ACTIVE', '圣诞冬潮祭当前未在装点开放期内。', 409);
  }
  const amount = Math.floor(Number(amountRaw));
  if (!Number.isFinite(amount) || amount < 10 || amount > 100_000) {
    throw new AppError('INVALID_AMOUNT', '每次装点需投入 10 ~ 100,000 枚圣诞铃铛。', 400);
  }

  return withPlayerLock(playerId, async (tx) => {
    await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtext(${'christmas-tree:' + CHRISTMAS_EVENT_KEY})::bigint)`);
    const pRow = await ensurePlayerChristmasRowTx(tx, playerId);
    const currentBells = Number(pRow.bells ?? 0);
    if (currentBells < amount) {
      throw new AppError('INSUFFICIENT_BELLS', `圣诞铃铛不足（当前仅 ${currentBells} 枚）。`, 409);
    }

    const treeRow = await ensureTreeRowTx(tx);
    const prevTotal = Number(treeRow.totalBells ?? 0);
    const prevStage = computeTreeStageForBells(prevTotal);
    const nextTotal = prevTotal + amount;
    const nextStage = computeTreeStageForBells(nextTotal);

    const maxTarget = CHRISTMAS_TREE_STAGES[CHRISTMAS_TREE_STAGES.length - 1]!.requiredBells;
    const prevRepeatCount = prevTotal >= maxTarget ? Math.floor((prevTotal - maxTarget) / TREE_REPEAT_BLESSING_STEP) : 0;
    const nextRepeatCount = nextTotal >= maxTarget ? Math.floor((nextTotal - maxTarget) / TREE_REPEAT_BLESSING_STEP) : 0;
    const triggeredRepeatBlessing = nextStage >= 5 && nextRepeatCount > prevRepeatCount;

    const stageUnlockedAt = (treeRow.stageUnlockedAt && typeof treeRow.stageUnlockedAt === 'object'
      ? { ...(treeRow.stageUnlockedAt as Record<string, string>) }
      : {});
    let newBlessingStage = Number(treeRow.blessingStage ?? 0);
    let newBlessingEndsAt: Date | null = treeRow.blessingEndsAt ?? null;
    let triggeredStageName: string | null = null;

    if (nextStage > prevStage) {
      for (let st = prevStage + 1; st <= nextStage; st += 1) {
        if (!stageUnlockedAt[String(st)]) stageUnlockedAt[String(st)] = now.toISOString();
      }
      const def = CHRISTMAS_TREE_STAGES.find((s) => s.stage === nextStage)!;
      newBlessingStage = def.stage;
      const baseMs = newBlessingEndsAt && newBlessingEndsAt.getTime() > now.getTime()
        ? Math.max(now.getTime(), newBlessingEndsAt.getTime())
        : now.getTime();
      newBlessingEndsAt = new Date(baseMs + def.blessingDurationHours * 3600_000);
      triggeredStageName = `${def.name}（${def.blessingName}）`;
    } else if (triggeredRepeatBlessing) {
      newBlessingStage = 5;
      const baseMs = newBlessingEndsAt && newBlessingEndsAt.getTime() > now.getTime()
        ? newBlessingEndsAt.getTime()
        : now.getTime();
      newBlessingEndsAt = new Date(baseMs + 6 * 3600_000);
      triggeredStageName = '奇迹回响（冬潮圣夜 +6 小时）';
    }

    await tx.update(schema.christmasTreeState).set({
      totalBells: nextTotal,
      currentStage: nextStage,
      stageUnlockedAt,
      blessingStage: newBlessingStage,
      blessingEndsAt: newBlessingEndsAt,
      updatedAt: now,
    }).where(eq(schema.christmasTreeState.eventKey, CHRISTMAS_EVENT_KEY));

    await tx.update(schema.playerChristmasState).set({
      bells: sql`${schema.playerChristmasState.bells} - ${amount}`,
      snowPoints: sql`${schema.playerChristmasState.snowPoints} + ${amount}`,
      bellsDonated: sql`${schema.playerChristmasState.bellsDonated} + ${amount}`,
      updatedAt: now,
    }).where(and(
      eq(schema.playerChristmasState.eventKey, CHRISTMAS_EVENT_KEY),
      eq(schema.playerChristmasState.playerId, playerId),
    ));

    // Immediate warm feedback: every 10 bells -> 25 relics + 35% chance of 1 furnace carbon
    const packs = Math.floor(amount / 10);
    const feedbackRelics = packs * 25;
    let feedbackCarbon = 0;
    for (let i = 0; i < packs; i += 1) {
      if (Math.random() < 0.35) feedbackCarbon += 1;
    }
    const feedbackBundle: ChristmasRewardBundle = {
      relics: feedbackRelics,
      ...(feedbackCarbon > 0 ? { furnaceCarbon: feedbackCarbon } : {}),
    };
    await grantChristmasBundleTx(tx, playerId, feedbackBundle, pRow);

    if (triggeredStageName) {
      invalidateChristmasBlessingCache();
      await tx.insert(schema.globalNotifications).values({
        kind: 'christmas_tree_stage',
        playerId,
        fishId: `stage_${newBlessingStage}`,
        quantity: nextStage,
        startsAt: now,
        endsAt: new Date(now.getTime() + 10 * 60_000),
      });
    }

    return {
      donatedBells: amount,
      snowPointsGained: amount,
      feedbackRewardText: formatChristmasRewardText(feedbackBundle),
      triggeredStageName,
      totalBells: nextTotal,
      currentStage: nextStage,
    };
  });
}

export async function claimChristmasTreeStage(playerId: string, stage: number) {
  await ensureChristmasTables();
  const now = new Date();
  const cfg = await loadChristmasConfig();
  const phase = resolveChristmasPhase(cfg, now);
  if (phase !== 'active' && phase !== 'grace') {
    throw new AppError('CHRISTMAS_NOT_ACTIVE', '当前不在领奖开放期内。', 409);
  }
  const def = CHRISTMAS_TREE_STAGES.find((s) => s.stage === stage);
  if (!def) throw new AppError('INVALID_STAGE', '圣诞树阶段不存在。', 404);

  return withPlayerLock(playerId, async (tx) => {
    const [treeRow, pRow] = await Promise.all([
      ensureTreeRowTx(tx),
      ensurePlayerChristmasRowTx(tx, playerId),
    ]);
    const currentStage = computeTreeStageForBells(Number(treeRow.totalBells ?? 0));
    if (currentStage < stage) {
      throw new AppError('STAGE_NOT_REACHED', '全服圣诞树尚未点亮该阶段。', 409);
    }
    if (Number(pRow.bellsDonated ?? 0) <= 0) {
      throw new AppError('DONATION_REQUIRED', '请先至少装点 1 次圣诞树后再领取阶段共建宝箱。', 409);
    }
    const claimed = Array.isArray(pRow.claimedTreeStages) ? [...(pRow.claimedTreeStages as number[])] : [];
    if (claimed.includes(stage)) {
      throw new AppError('ALREADY_CLAIMED', '已领取该阶段宝箱。', 409);
    }
    claimed.push(stage);
    await tx.update(schema.playerChristmasState).set({
      claimedTreeStages: claimed,
      updatedAt: now,
    }).where(and(
      eq(schema.playerChristmasState.eventKey, CHRISTMAS_EVENT_KEY),
      eq(schema.playerChristmasState.playerId, playerId),
    ));
    await grantChristmasBundleTx(tx, playerId, def.stageRewards, pRow);
    return {
      stage,
      stageName: def.name,
      rewardText: formatChristmasRewardText(def.stageRewards),
    };
  });
}

export async function claimChristmasCalendarDay(playerId: string, dateKey?: string) {
  await ensureChristmasTables();
  const now = new Date();
  const cfg = await loadChristmasConfig();
  if (resolveChristmasPhase(cfg, now) !== 'active') {
    throw new AppError('CHRISTMAS_NOT_ACTIVE', '圣诞日历仅在正式活动期间开放拆袜。', 409);
  }
  const today = chinaDateKey(now);
  const targetDate = dateKey || today;
  if (targetDate !== today) {
    throw new AppError('CALENDAR_NOT_TODAY', '只能拆开当日的圣诞袜。', 409);
  }
  const dayDef = CHRISTMAS_CALENDAR_DAY_MAP.get(targetDate);
  if (!dayDef) throw new AppError('CALENDAR_DAY_INVALID', '今日不在圣诞日历周期内。', 404);

  return withPlayerLock(playerId, async (tx) => {
    const pRow = await ensurePlayerChristmasRowTx(tx, playerId);
    const claimed = Array.isArray(pRow.claimedCalendarDays) ? [...(pRow.claimedCalendarDays as string[])] : [];
    if (claimed.includes(targetDate)) {
      throw new AppError('ALREADY_CLAIMED', '今日圣诞袜已经拆开过了。', 409);
    }
    claimed.push(targetDate);
    await tx.update(schema.playerChristmasState).set({
      claimedCalendarDays: claimed,
      updatedAt: now,
    }).where(and(
      eq(schema.playerChristmasState.eventKey, CHRISTMAS_EVENT_KEY),
      eq(schema.playerChristmasState.playerId, playerId),
    ));
    await grantChristmasBundleTx(tx, playerId, dayDef.rewards, pRow);
    return {
      date: targetDate,
      label: dayDef.specialLabel ? `${dayDef.label} ${dayDef.specialLabel}` : dayDef.label,
      isGolden: dayDef.isGolden,
      rewardText: formatChristmasRewardText(dayDef.rewards),
    };
  });
}

export async function claimChristmasCalendarMilestone(playerId: string, requiredDays: number) {
  await ensureChristmasTables();
  const now = new Date();
  const cfg = await loadChristmasConfig();
  const phase = resolveChristmasPhase(cfg, now);
  if (phase !== 'active' && phase !== 'grace') {
    throw new AppError('CHRISTMAS_NOT_ACTIVE', '当前不在领奖开放期内。', 409);
  }
  const def = CHRISTMAS_CALENDAR_MILESTONES.find((m) => m.requiredDays === requiredDays);
  if (!def) throw new AppError('MILESTONE_NOT_FOUND', '里程碑不存在。', 404);

  return withPlayerLock(playerId, async (tx) => {
    const pRow = await ensurePlayerChristmasRowTx(tx, playerId);
    const daysCount = Array.isArray(pRow.claimedCalendarDays) ? pRow.claimedCalendarDays.length : 0;
    if (daysCount < requiredDays) {
      throw new AppError('MILESTONE_NOT_REACHED', `累计拆袜天数不足（当前 ${daysCount}/${requiredDays} 天）。`, 409);
    }
    const claimed = Array.isArray(pRow.claimedCalendarMilestones) ? [...(pRow.claimedCalendarMilestones as number[])] : [];
    if (claimed.includes(requiredDays)) {
      throw new AppError('ALREADY_CLAIMED', '已领取该累计拆袜宝箱。', 409);
    }
    claimed.push(requiredDays);
    await tx.update(schema.playerChristmasState).set({
      claimedCalendarMilestones: claimed,
      updatedAt: now,
    }).where(and(
      eq(schema.playerChristmasState.eventKey, CHRISTMAS_EVENT_KEY),
      eq(schema.playerChristmasState.playerId, playerId),
    ));
    await grantChristmasBundleTx(tx, playerId, def.rewards, pRow);
    return {
      requiredDays,
      title: def.title,
      rewardText: formatChristmasRewardText(def.rewards),
    };
  });
}

export async function openChristmasStockings(playerId: string, countRaw: number) {
  await ensureChristmasTables();
  const now = new Date();
  const cfg = await loadChristmasConfig();
  const phase = resolveChristmasPhase(cfg, now);
  if (phase !== 'active' && phase !== 'grace') {
    throw new AppError('CHRISTMAS_NOT_ACTIVE', '当前不在活动开放期内。', 409);
  }
  const reqCount = Math.floor(Number(countRaw));
  if (!Number.isFinite(reqCount) || reqCount < 1 || reqCount > 100) {
    throw new AppError('INVALID_COUNT', '单次可开启 1 ~ 100 只圣诞礼袜。', 400);
  }

  return withPlayerLock(playerId, async (tx) => {
    const pRow = await ensurePlayerChristmasRowTx(tx, playerId);
    const owned = Number(pRow.stockings ?? 0);
    if (owned < 1) throw new AppError('NO_STOCKINGS', '当前没有可开启的圣诞礼袜。', 409);
    const toOpen = Math.min(owned, reqCount);

    const agg: ChristmasRewardBundle = {};
    const drops: Array<{ label: string; isJackpot: boolean }> = [];
    let exoticCount = 0;

    for (let i = 0; i < toOpen; i += 1) {
      const rolled = rollSingleStockingReward();
      drops.push({ label: rolled.label, isJackpot: rolled.isJackpot });
      const b = rolled.bundle;
      if (b.exoticCrystal) {
        agg.exoticCrystal = (agg.exoticCrystal ?? 0) + b.exoticCrystal;
        exoticCount += b.exoticCrystal;
      }
      if (b.mythicCrystal) agg.mythicCrystal = (agg.mythicCrystal ?? 0) + b.mythicCrystal;
      if (b.legendaryCrystal) agg.legendaryCrystal = (agg.legendaryCrystal ?? 0) + b.legendaryCrystal;
      if (b.arcaneGuidance) agg.arcaneGuidance = (agg.arcaneGuidance ?? 0) + b.arcaneGuidance;
      if (b.lighthouseDraws) agg.lighthouseDraws = (agg.lighthouseDraws ?? 0) + b.lighthouseDraws;
      if (b.giftBoxes) agg.giftBoxes = (agg.giftBoxes ?? 0) + b.giftBoxes;
      if (b.furnaceCarbon) agg.furnaceCarbon = (agg.furnaceCarbon ?? 0) + b.furnaceCarbon;
      if (b.fishEssence) agg.fishEssence = (agg.fishEssence ?? 0) + b.fishEssence;
      if (b.relics) agg.relics = (agg.relics ?? 0) + b.relics;
    }

    await tx.update(schema.playerChristmasState).set({
      stockings: sql`${schema.playerChristmasState.stockings} - ${toOpen}`,
      updatedAt: now,
    }).where(and(
      eq(schema.playerChristmasState.eventKey, CHRISTMAS_EVENT_KEY),
      eq(schema.playerChristmasState.playerId, playerId),
    ));

    await grantChristmasBundleTx(tx, playerId, agg, pRow);

    if (exoticCount > 0) {
      await tx.insert(schema.globalNotifications).values({
        kind: 'christmas_jackpot',
        playerId,
        fishId: 'exotic_gear_crystal',
        quantity: exoticCount,
        startsAt: now,
        endsAt: new Date(now.getTime() + 5 * 60_000),
      });
    }
    if ((agg.arcaneGuidance ?? 0) > 0) {
      await tx.insert(schema.globalNotifications).values({
        kind: 'christmas_jackpot',
        playerId,
        fishId: 'arcane_guidance',
        quantity: agg.arcaneGuidance ?? 1,
        startsAt: now,
        endsAt: new Date(now.getTime() + 5 * 60_000),
      });
    }

    return {
      openedCount: toOpen,
      summaryText: formatChristmasRewardText(agg),
      drops,
    };
  });
}

export async function claimChristmasCollectionMilestone(playerId: string, requiredCount: number) {
  await ensureChristmasTables();
  const now = new Date();
  const cfg = await loadChristmasConfig();
  const phase = resolveChristmasPhase(cfg, now);
  if (phase !== 'active' && phase !== 'grace') {
    throw new AppError('CHRISTMAS_NOT_ACTIVE', '当前不在领奖开放期内。', 409);
  }
  const def = CHRISTMAS_COLLECTION_MILESTONES.find((m) => m.requiredCount === requiredCount);
  if (!def) throw new AppError('MILESTONE_NOT_FOUND', '收集里程碑不存在。', 404);

  return withPlayerLock(playerId, async (tx) => {
    const pRow = await ensurePlayerChristmasRowTx(tx, playerId);
    const discovered = (pRow.fishDiscovered && typeof pRow.fishDiscovered === 'object' ? pRow.fishDiscovered : {}) as Record<string, number>;
    const count = CHRISTMAS_FISH_DEFS.filter((f) => Number(discovered[f.id] ?? 0) > 0).length;
    if (count < requiredCount) {
      throw new AppError('COLLECTION_NOT_REACHED', `圣诞限定鱼收集种类不足（当前 ${count}/${requiredCount}）。`, 409);
    }
    const claimed = Array.isArray(pRow.claimedCollectionMilestones) ? [...(pRow.claimedCollectionMilestones as number[])] : [];
    if (claimed.includes(requiredCount)) {
      throw new AppError('ALREADY_CLAIMED', '已领取该收集里程碑。', 409);
    }
    claimed.push(requiredCount);
    await tx.update(schema.playerChristmasState).set({
      claimedCollectionMilestones: claimed,
      updatedAt: now,
    }).where(and(
      eq(schema.playerChristmasState.eventKey, CHRISTMAS_EVENT_KEY),
      eq(schema.playerChristmasState.playerId, playerId),
    ));
    await grantChristmasBundleTx(tx, playerId, def.rewards, pRow);
    return {
      requiredCount,
      title: def.title,
      rewardText: formatChristmasRewardText(def.rewards),
    };
  });
}

export async function exchangeChristmasFish(
  playerId: string,
  target: 'bells' | 'essence',
  keepOne: boolean,
) {
  await ensureChristmasTables();
  const now = new Date();
  const cfg = await loadChristmasConfig();
  const phase = resolveChristmasPhase(cfg, now);
  if (phase !== 'active' && phase !== 'grace') {
    throw new AppError('CHRISTMAS_NOT_ACTIVE', '当前不在活动开放期内。', 409);
  }

  return withPlayerLock(playerId, async (tx) => {
    const pRow = await ensurePlayerChristmasRowTx(tx, playerId);
    const counts = (pRow.fishCounts && typeof pRow.fishCounts === 'object'
      ? { ...(pRow.fishCounts as Record<string, number>) }
      : {});
    let totalExchangedFish = 0;
    let totalGain = 0;
    for (const def of CHRISTMAS_FISH_DEFS) {
      const owned = Math.max(0, Number(counts[def.id] ?? 0));
      const convertible = keepOne ? Math.max(0, owned - 1) : owned;
      if (convertible <= 0) continue;
      counts[def.id] = owned - convertible;
      totalExchangedFish += convertible;
      totalGain += convertible * (target === 'bells' ? def.exchangeBells : def.exchangeEssence);
    }
    if (totalExchangedFish <= 0) {
      throw new AppError('NO_EXCHANGEABLE_FISH', keepOne ? '没有多余（超过 1 条）的圣诞限定鱼可兑换。' : '当前没有可兑换的圣诞限定鱼。', 409);
    }

    await tx.update(schema.playerChristmasState).set({
      fishCounts: counts,
      updatedAt: now,
    }).where(and(
      eq(schema.playerChristmasState.eventKey, CHRISTMAS_EVENT_KEY),
      eq(schema.playerChristmasState.playerId, playerId),
    ));

    const bundle: ChristmasRewardBundle = target === 'bells'
      ? { bells: totalGain }
      : { fishEssence: totalGain };
    await grantChristmasBundleTx(tx, playerId, bundle, pRow);

    return {
      exchangedFish: totalExchangedFish,
      target,
      gained: totalGain,
      rewardText: formatChristmasRewardText(bundle),
    };
  });
}

export async function redeemChristmasShopItem(playerId: string, itemId: string) {
  await ensureChristmasTables();
  const now = new Date();
  const cfg = await loadChristmasConfig();
  const phase = resolveChristmasPhase(cfg, now);
  if (phase !== 'active' && phase !== 'grace') {
    throw new AppError('CHRISTMAS_NOT_ACTIVE', '当前不在雪屋商店开放期内。', 409);
  }
  const item = CHRISTMAS_SHOP_MAP.get(itemId);
  if (!item) throw new AppError('SHOP_ITEM_NOT_FOUND', '雪屋商店商品不存在。', 404);

  return withPlayerLock(playerId, async (tx) => {
    const pRow = await ensurePlayerChristmasRowTx(tx, playerId);
    const purchases = (pRow.shopPurchases && typeof pRow.shopPurchases === 'object'
      ? { ...(pRow.shopPurchases as Record<string, number>) }
      : {});
    const bought = Math.max(0, Number(purchases[item.id] ?? 0));
    if (bought >= item.limit) {
      throw new AppError('SHOP_LIMIT_REACHED', '该商品已达活动限购次数。', 409);
    }

    if (item.rewards.avatarFrameId) {
      await ensureVoidRiftTables();
      const rs = (await tx.select({ unlockedAvatarFrames: schema.playerRiftState.unlockedAvatarFrames })
        .from(schema.playerRiftState)
        .where(eq(schema.playerRiftState.playerId, playerId)))[0];
      if (normalizeUnlockedAvatarFrames(rs?.unlockedAvatarFrames).includes(item.rewards.avatarFrameId)) {
        throw new AppError('ALREADY_OWNED', '你已拥有该头像光环边框，无需重复兑换。', 409);
      }
    }
    if (item.rewards.titleId) {
      const ownedTitles = await loadOwnedLighthouseAndShopTitleIds(playerId, tx);
      if (ownedTitles.includes(item.rewards.titleId)) {
        throw new AppError('ALREADY_OWNED', '你已拥有该限定称号，无需重复兑换。', 409);
      }
    }

    const snowPoints = Math.max(0, Number(pRow.snowPoints ?? 0));
    const bells = Math.max(0, Number(pRow.bells ?? 0));
    if (snowPoints + bells < item.cost) {
      throw new AppError('INSUFFICIENT_CURRENCY', `雪屋积分与圣诞铃铛合计不足（需要 ${item.cost}，当前 ${snowPoints + bells}）。`, 409);
    }

    const deductSnow = Math.min(snowPoints, item.cost);
    const deductBells = item.cost - deductSnow;
    purchases[item.id] = bought + 1;

    await tx.update(schema.playerChristmasState).set({
      snowPoints: sql`${schema.playerChristmasState.snowPoints} - ${deductSnow}`,
      bells: sql`${schema.playerChristmasState.bells} - ${deductBells}`,
      shopPurchases: purchases,
      updatedAt: now,
    }).where(and(
      eq(schema.playerChristmasState.eventKey, CHRISTMAS_EVENT_KEY),
      eq(schema.playerChristmasState.playerId, playerId),
    ));

    await grantChristmasBundleTx(tx, playerId, item.rewards, pRow);

    return {
      itemId: item.id,
      itemName: item.name,
      deductSnow,
      deductBells,
      rewardText: formatChristmasRewardText(item.rewards),
    };
  });
}
