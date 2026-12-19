import { and, desc, eq, inArray, sql } from 'drizzle-orm';
import { db } from '../db/client.js';
import * as schema from '../db/schema.js';
import { AppError } from '../util/errors.js';
import { withPlayerLock } from './playerLock.js';
import { ARCANE_GUIDANCE_ITEM_ID } from './arcaneGuidance.js';
import { addPlayerLighthouseFreeDrawsTx } from '../routes/lighthouse.js';
import { loadPlayerSpecialBaitState, savePlayerSpecialBaitState } from './specialBait.js';
import { loadReincarnationRoundMap } from './reincarnationDisplay.js';
import { resolveAvatarInfo } from './customAvatar.js';
import { loadEquippedTitleMap } from './titles.js';
import {
  type AvatarFrameId,
  ensureVoidRiftTables,
  grantSovereignFrameTx,
  loadEquippedAvatarFrameMap,
  normalizeUnlockedAvatarFrames,
  unlockPlayerAvatarFrameTx,
} from './avatarFrames.js';

export type RiftDepth = 0 | 1 | 2 | 3;
export type ActiveRiftDepth = 1 | 2 | 3;

export type VoidRiftThemeId =
  | 'abyssal_gravity'
  | 'astral_echo'
  | 'ember_forge'
  | 'chrono_surge'
  | 'mirror_twin'
  | 'draconic_astral';

export interface RiftDepthConfig {
  depth: ActiveRiftDepth;
  name: string;
  shortName: string;
  requirementText: string;
  minReincWithLv5000: number;
  minReincAnyLevel: number;
  affixScale: number;
  directGoldMult: number;
  carbonOnArtifact: number;
  stardustMult: number;
  scoreMult: number;
  mythicMutateChance: number;
  exoticMutateChance: number;
  arcaneMutateChance: number;
  trueGodUpgradeChance: number;
}

export const VOID_RIFT_DEPTHS: readonly RiftDepthConfig[] = [
  {
    depth: 1,
    name: 'Ⅰ 阶 · 浅层裂隙',
    shortName: 'Ⅰ 阶浅层',
    requirementText: '3转 Lv.5,000（或 4转 任意等级）',
    minReincWithLv5000: 3,
    minReincAnyLevel: 4,
    affixScale: 1.0,
    directGoldMult: 1.85,
    carbonOnArtifact: 14,
    stardustMult: 1.0,
    scoreMult: 1.0,
    mythicMutateChance: 0.25,
    exoticMutateChance: 0.25,
    arcaneMutateChance: 0.15,
    trueGodUpgradeChance: 0,
  },
  {
    depth: 2,
    name: 'Ⅱ 阶 · 深层裂隙',
    shortName: 'Ⅱ 阶深层',
    requirementText: '5转 Lv.5,000（或 6转 任意等级）',
    minReincWithLv5000: 5,
    minReincAnyLevel: 6,
    affixScale: 1.25,
    directGoldMult: 1.9,
    carbonOnArtifact: 16,
    stardustMult: 1.25,
    scoreMult: 1.2,
    mythicMutateChance: 0.4,
    exoticMutateChance: 0.4,
    arcaneMutateChance: 0.3,
    trueGodUpgradeChance: 0,
  },
  {
    depth: 3,
    name: 'Ⅲ 阶 · 虚空裂隙',
    shortName: 'Ⅲ 阶虚空',
    requirementText: '8转 Lv.5,000（或 9转 任意等级）',
    minReincWithLv5000: 8,
    minReincAnyLevel: 9,
    affixScale: 1.5,
    directGoldMult: 2.05,
    carbonOnArtifact: 20,
    stardustMult: 1.5,
    scoreMult: 1.45,
    mythicMutateChance: 0.55,
    exoticMutateChance: 0.55,
    arcaneMutateChance: 0.45,
    trueGodUpgradeChance: 0.2,
  },
] as const;

export const VOID_RIFT_DEPTH_MAP = new Map<ActiveRiftDepth, RiftDepthConfig>(
  VOID_RIFT_DEPTHS.map((d) => [d.depth, d]),
);

export interface VoidRiftThemeDefinition {
  id: VoidRiftThemeId;
  name: string;
  subtitle: string;
  accentColor: string;
  sourceBiomeIds: readonly string[];
  affixSummary: string;
  weightBonusBp: number;
  trophyRateMultBonus: number;
  pityExtraAdvanceChance: number;
  highRarityWeightBp: number;
  carbonDropChance: number;
  treasureWeightBp: number;
  xpBonusBp: number;
  epicXpBurstBp: number;
  extraFishChance: number;
  iconicSpeciesBias: boolean;
}

export const VOID_RIFT_THEMES: readonly VoidRiftThemeDefinition[] = [
  {
    id: 'abyssal_gravity',
    name: '极重深渊',
    subtitle: '超重巨物狂潮 · 冲破体格极限',
    accentColor: '#38bdf8',
    sourceBiomeIds: ['b_015', 'b_016', 'b_017'],
    affixSummary: '鱼体重 +18%（随深度放大），巨物与传奇巨物概率 +80%（随深度放大）',
    weightBonusBp: 1800,
    trophyRateMultBonus: 0.8,
    pityExtraAdvanceChance: 0,
    highRarityWeightBp: 0,
    carbonDropChance: 0,
    treasureWeightBp: 0,
    xpBonusBp: 0,
    epicXpBurstBp: 0,
    extraFishChance: 0,
    iconicSpeciesBias: false,
  },
  {
    id: 'astral_echo',
    name: '星流回响',
    subtitle: '高阶稀有回响 · 追梦奥秘加速',
    accentColor: '#a855f7',
    sourceBiomeIds: ['b_013', 'b_014', 'b_015'],
    affixSummary: '传说~奥秘鱼权重 +15%（随深度放大），30% 概率令裂隙变异保底额外 +1',
    weightBonusBp: 0,
    trophyRateMultBonus: 0,
    pityExtraAdvanceChance: 0.3,
    highRarityWeightBp: 1500,
    carbonDropChance: 0,
    treasureWeightBp: 0,
    xpBonusBp: 0,
    epicXpBurstBp: 0,
    extraFishChance: 0,
    iconicSpeciesBias: false,
  },
  {
    id: 'ember_forge',
    name: '永烬熔炉',
    subtitle: '熔火炉岩碳涌出 · 宝箱遗物丰收',
    accentColor: '#f97316',
    sourceBiomeIds: ['b_012', 'b_016', 'b_017'],
    affixSummary: '每杆 8% 概率额外凝结 1~2 份炉岩碳（随深度放大），宝箱/遗物/装备权重 +20%',
    weightBonusBp: 0,
    trophyRateMultBonus: 0,
    pityExtraAdvanceChance: 0,
    highRarityWeightBp: 0,
    carbonDropChance: 0.08,
    treasureWeightBp: 2000,
    xpBonusBp: 0,
    epicXpBurstBp: 0,
    extraFishChance: 0,
    iconicSpeciesBias: false,
  },
  {
    id: 'chrono_surge',
    name: '岁海狂潮',
    subtitle: '时光潮汐奔涌 · 极速转生冲级',
    accentColor: '#22d3ee',
    sourceBiomeIds: ['b_014', 'b_016', 'b_017'],
    affixSummary: '独立裂隙经验分区 +18%（随深度放大），钓获史诗及以上鱼类额外迸发经验',
    weightBonusBp: 0,
    trophyRateMultBonus: 0,
    pityExtraAdvanceChance: 0,
    highRarityWeightBp: 0,
    carbonDropChance: 0,
    treasureWeightBp: 0,
    xpBonusBp: 1800,
    epicXpBurstBp: 3500,
    extraFishChance: 0,
    iconicSpeciesBias: false,
  },
  {
    id: 'mirror_twin',
    name: '双生镜像',
    subtitle: '镜界幻影叠生 · 双倍渔获连击',
    accentColor: '#ec4899',
    sourceBiomeIds: ['b_013', 'b_015', 'b_017'],
    affixSummary: '25% 概率在镜界折射出额外 1 条同稀有度渔获（随深度最高 50%）',
    weightBonusBp: 0,
    trophyRateMultBonus: 0,
    pityExtraAdvanceChance: 0,
    highRarityWeightBp: 0,
    carbonDropChance: 0,
    treasureWeightBp: 0,
    xpBonusBp: 0,
    epicXpBurstBp: 0,
    extraFishChance: 0.25,
    iconicSpeciesBias: false,
  },
  {
    id: 'draconic_astral',
    name: '万龙星界',
    subtitle: '十七海域巨兽汇流 · 祖龙血脉苏醒',
    accentColor: '#eab308',
    sourceBiomeIds: ['b_013', 'b_014', 'b_015', 'b_016', 'b_017'],
    affixSummary: '鱼池偏向全 17 海域龙/鲸/龟/鳗/章鱼等标志性巨兽，传说~奥秘鱼权重 +10%',
    weightBonusBp: 0,
    trophyRateMultBonus: 0,
    pityExtraAdvanceChance: 0,
    highRarityWeightBp: 1000,
    carbonDropChance: 0,
    treasureWeightBp: 0,
    xpBonusBp: 0,
    epicXpBurstBp: 0,
    extraFishChance: 0,
    iconicSpeciesBias: true,
  },
] as const;

export const VOID_RIFT_THEME_MAP = new Map<VoidRiftThemeId, VoidRiftThemeDefinition>(
  VOID_RIFT_THEMES.map((t) => [t.id, t]),
);

export type VoidRiftFishRarity = 'mythic' | 'exotic' | 'arcane';

export interface VoidRiftFishDefinition {
  id: string;
  name: string;
  rarity: VoidRiftFishRarity;
  themeId: VoidRiftThemeId | null; // null = Depth III exclusive Void True God
  isTrueGod: boolean;
  description: string;
  imagePath: string;
  voidFilter: 'gravity' | 'astral' | 'ember' | 'chrono' | 'mirror' | 'draconic' | 'truegod';
  weightMultiplier: number;
  sellPrice: number;
  decomposeStardust: number;
  decomposeEssence: number;
  firstDiscoveryStardust: number;
  firstDiscoveryCarbon: number;
  firstDiscoveryMythicCrystal: number;
  firstDiscoveryExoticCrystal: number;
}

export const VOID_RIFT_FISH: readonly VoidRiftFishDefinition[] = [
  // ① 极重深渊
  {
    id: 'rift_001',
    name: '重力沉渊鲟',
    rarity: 'mythic',
    themeId: 'abyssal_gravity',
    isTrueGod: false,
    description: '鳞甲在超重深渊压铸成玄黑金属，游过之处水流皆为之弯折。',
    imagePath: '/fish/b_001_legendary_02.6a1467730063788f.webp',
    voidFilter: 'gravity',
    weightMultiplier: 1.35,
    sellPrice: 420_000,
    decomposeStardust: 25,
    decomposeEssence: 80,
    firstDiscoveryStardust: 80,
    firstDiscoveryCarbon: 10,
    firstDiscoveryMythicCrystal: 0,
    firstDiscoveryExoticCrystal: 0,
  },
  {
    id: 'rift_002',
    name: '坍缩巨喉鲸',
    rarity: 'exotic',
    themeId: 'abyssal_gravity',
    isTrueGod: false,
    description: '巨口吞吐引力漩涡，传闻每次呼吸都能吸干整片海底礁谷。',
    imagePath: '/fish/b_001_arcane_05.04bb9e1b0fdbe986.webp',
    voidFilter: 'gravity',
    weightMultiplier: 1.5,
    sellPrice: 1_050_000,
    decomposeStardust: 60,
    decomposeEssence: 200,
    firstDiscoveryStardust: 160,
    firstDiscoveryCarbon: 20,
    firstDiscoveryMythicCrystal: 0,
    firstDiscoveryExoticCrystal: 0,
  },
  {
    id: 'rift_003',
    name: '万钧星核巨鲲',
    rarity: 'arcane',
    themeId: 'abyssal_gravity',
    isTrueGod: false,
    description: '体内悬浮一颗微型中子星核，振鳍之时足以令深渊海床震颤。',
    imagePath: '/fish/b_007_arcane_03.5e48f7ce66706036.webp',
    voidFilter: 'gravity',
    weightMultiplier: 1.7,
    sellPrice: 2_800_000,
    decomposeStardust: 150,
    decomposeEssence: 500,
    firstDiscoveryStardust: 320,
    firstDiscoveryCarbon: 0,
    firstDiscoveryMythicCrystal: 1,
    firstDiscoveryExoticCrystal: 0,
  },
  // ② 星流回响
  {
    id: 'rift_004',
    name: '残星折跃鳗',
    rarity: 'mythic',
    themeId: 'astral_echo',
    isTrueGod: false,
    description: '身躯如一条流淌碎星的紫蓝电弧，总在钓线触水前折跃现身。',
    imagePath: '/fish/b_001_mythic_01.9bff82a46716ed40.webp',
    voidFilter: 'astral',
    weightMultiplier: 1.2,
    sellPrice: 420_000,
    decomposeStardust: 25,
    decomposeEssence: 80,
    firstDiscoveryStardust: 80,
    firstDiscoveryCarbon: 10,
    firstDiscoveryMythicCrystal: 0,
    firstDiscoveryExoticCrystal: 0,
  },
  {
    id: 'rift_005',
    name: '星轨双瞳鳐',
    rarity: 'exotic',
    themeId: 'astral_echo',
    isTrueGod: false,
    description: '双翼铭刻着古星图轨迹，双瞳映出远古潮汐的每一次回响。',
    imagePath: '/fish/b_001_legendary_01.42f8d2886c4b38a6.webp',
    voidFilter: 'astral',
    weightMultiplier: 1.3,
    sellPrice: 1_050_000,
    decomposeStardust: 60,
    decomposeEssence: 200,
    firstDiscoveryStardust: 160,
    firstDiscoveryCarbon: 20,
    firstDiscoveryMythicCrystal: 0,
    firstDiscoveryExoticCrystal: 0,
  },
  {
    id: 'rift_006',
    name: '穹宇回响龙姬',
    rarity: 'arcane',
    themeId: 'astral_echo',
    isTrueGod: false,
    description: '星流汇集所化的海龙圣影，吟唱之声可引动万千奥秘鱼群共鸣。',
    imagePath: '/fish/b_001_mythic_02.bc9cbb05a9c5f092.webp',
    voidFilter: 'astral',
    weightMultiplier: 1.45,
    sellPrice: 2_800_000,
    decomposeStardust: 150,
    decomposeEssence: 500,
    firstDiscoveryStardust: 320,
    firstDiscoveryCarbon: 0,
    firstDiscoveryMythicCrystal: 1,
    firstDiscoveryExoticCrystal: 0,
  },
  // ③ 永烬熔炉
  {
    id: 'rift_007',
    name: '灰烬铸甲蟹',
    rarity: 'mythic',
    themeId: 'ember_forge',
    isTrueGod: false,
    description: '背壳由海底熔炉余烬锻成，螯钳开合间迸溅炽热金星。',
    imagePath: '/fish/b_001_exotic_05.2f0e8af8f36ee6e9.webp',
    voidFilter: 'ember',
    weightMultiplier: 1.25,
    sellPrice: 420_000,
    decomposeStardust: 25,
    decomposeEssence: 80,
    firstDiscoveryStardust: 80,
    firstDiscoveryCarbon: 10,
    firstDiscoveryMythicCrystal: 0,
    firstDiscoveryExoticCrystal: 0,
  },
  {
    id: 'rift_008',
    name: '熔金宝匣章鱼',
    rarity: 'exotic',
    themeId: 'ember_forge',
    isTrueGod: false,
    description: '八腕常年缠抱熔金遗物匣，唯有技艺超凡的钓手方能令其松爪。',
    imagePath: '/fish/b_003_epic_08.b2f65a0c9e806f23.webp',
    voidFilter: 'ember',
    weightMultiplier: 1.35,
    sellPrice: 1_050_000,
    decomposeStardust: 60,
    decomposeEssence: 200,
    firstDiscoveryStardust: 160,
    firstDiscoveryCarbon: 20,
    firstDiscoveryMythicCrystal: 0,
    firstDiscoveryExoticCrystal: 0,
  },
  {
    id: 'rift_009',
    name: '初火不灭凰鲤',
    rarity: 'arcane',
    themeId: 'ember_forge',
    isTrueGod: false,
    description: '身披永不熄灭的熔金羽鳞，一跃出水便在裂隙上空燃起赤金火环。',
    imagePath: '/fish/b_001_legendary_03.f6498b79ca40a2bb.webp',
    voidFilter: 'ember',
    weightMultiplier: 1.4,
    sellPrice: 2_800_000,
    decomposeStardust: 150,
    decomposeEssence: 500,
    firstDiscoveryStardust: 320,
    firstDiscoveryCarbon: 0,
    firstDiscoveryMythicCrystal: 1,
    firstDiscoveryExoticCrystal: 0,
  },
  // ④ 岁海狂潮
  {
    id: 'rift_010',
    name: '逆时沙漏鳟',
    rarity: 'mythic',
    themeId: 'chrono_surge',
    isTrueGod: false,
    description: '腹中嵌着一枚逆向流淌的金色沙漏，能将瞬息化为漫长沉淀。',
    imagePath: '/fish/b_006_legendary_02.6a213d292bee3636.webp',
    voidFilter: 'chrono',
    weightMultiplier: 1.2,
    sellPrice: 420_000,
    decomposeStardust: 25,
    decomposeEssence: 80,
    firstDiscoveryStardust: 80,
    firstDiscoveryCarbon: 10,
    firstDiscoveryMythicCrystal: 0,
    firstDiscoveryExoticCrystal: 0,
  },
  {
    id: 'rift_011',
    name: '双纪年轮鲑',
    rarity: 'exotic',
    themeId: 'chrono_surge',
    isTrueGod: false,
    description: '鳞片交错铭刻两个纪元的潮汐年轮，洄游所至经验如潮奔涌。',
    imagePath: '/fish/b_001_mythic_05.33547e68b85523a4.webp',
    voidFilter: 'chrono',
    weightMultiplier: 1.3,
    sellPrice: 1_050_000,
    decomposeStardust: 60,
    decomposeEssence: 200,
    firstDiscoveryStardust: 160,
    firstDiscoveryCarbon: 20,
    firstDiscoveryMythicCrystal: 0,
    firstDiscoveryExoticCrystal: 0,
  },
  {
    id: 'rift_012',
    name: '无尽岁轮神龟',
    rarity: 'arcane',
    themeId: 'chrono_surge',
    isTrueGod: false,
    description: '龟甲承载旋转不息的时空星盘，曾见证十七片海域的兴衰轮回。',
    imagePath: '/fish/b_003_exotic_05.00a36d19d7f59b4c.webp',
    voidFilter: 'chrono',
    weightMultiplier: 1.6,
    sellPrice: 2_800_000,
    decomposeStardust: 150,
    decomposeEssence: 500,
    firstDiscoveryStardust: 320,
    firstDiscoveryCarbon: 0,
    firstDiscoveryMythicCrystal: 1,
    firstDiscoveryExoticCrystal: 0,
  },
  // ⑤ 双生镜像
  {
    id: 'rift_013',
    name: '影潮双生水母',
    rarity: 'mythic',
    themeId: 'mirror_twin',
    isTrueGod: false,
    description: '一明一暗两具伞盖如影随形，触须折射出迷离的霓虹幻光。',
    imagePath: '/fish/b_002_arcane_03.ed060c9f9f8d7bee.webp',
    voidFilter: 'mirror',
    weightMultiplier: 1.15,
    sellPrice: 420_000,
    decomposeStardust: 25,
    decomposeEssence: 80,
    firstDiscoveryStardust: 80,
    firstDiscoveryCarbon: 10,
    firstDiscoveryMythicCrystal: 0,
    firstDiscoveryExoticCrystal: 0,
  },
  {
    id: 'rift_014',
    name: '镜界千面鲈',
    rarity: 'exotic',
    themeId: 'mirror_twin',
    isTrueGod: false,
    description: '每片鱼鳞都是一面微缩海镜，每次翻身都会幻化出千重倒影。',
    imagePath: '/fish/b_005_legendary_01.8528636ee759f204.webp',
    voidFilter: 'mirror',
    weightMultiplier: 1.3,
    sellPrice: 1_050_000,
    decomposeStardust: 60,
    decomposeEssence: 200,
    firstDiscoveryStardust: 160,
    firstDiscoveryCarbon: 20,
    firstDiscoveryMythicCrystal: 0,
    firstDiscoveryExoticCrystal: 0,
  },
  {
    id: 'rift_015',
    name: '万象幻镜海龙',
    rarity: 'arcane',
    themeId: 'mirror_twin',
    isTrueGod: false,
    description: '栖于镜面虚实交界处的圣龙，所到之处渔获与星影皆成双映现。',
    imagePath: '/fish/b_001_mythic_02.bc9cbb05a9c5f092.webp',
    voidFilter: 'mirror',
    weightMultiplier: 1.5,
    sellPrice: 2_800_000,
    decomposeStardust: 150,
    decomposeEssence: 500,
    firstDiscoveryStardust: 320,
    firstDiscoveryCarbon: 0,
    firstDiscoveryMythicCrystal: 1,
    firstDiscoveryExoticCrystal: 0,
  },
  // ⑥ 万龙星界
  {
    id: 'rift_016',
    name: '古鳞汇潮鲷',
    rarity: 'mythic',
    themeId: 'draconic_astral',
    isTrueGod: false,
    description: '额角初生龙纹，鳞片凝聚了多片古海潮汐的璀璨星辉。',
    imagePath: '/fish/b_003_legendary_03.9657ed8188748390.webp',
    voidFilter: 'draconic',
    weightMultiplier: 1.25,
    sellPrice: 420_000,
    decomposeStardust: 25,
    decomposeEssence: 80,
    firstDiscoveryStardust: 80,
    firstDiscoveryCarbon: 10,
    firstDiscoveryMythicCrystal: 0,
    firstDiscoveryExoticCrystal: 0,
  },
  {
    id: 'rift_017',
    name: '百海织纹螺王',
    rarity: 'exotic',
    themeId: 'draconic_astral',
    isTrueGod: false,
    description: '螺旋巨壳刻满十七海域古徽，轻轻摇晃便可听见百海潮声。',
    imagePath: '/fish/b_007_epic_07.b6423fcecc30f223.webp',
    voidFilter: 'draconic',
    weightMultiplier: 1.35,
    sellPrice: 1_050_000,
    decomposeStardust: 60,
    decomposeEssence: 200,
    firstDiscoveryStardust: 160,
    firstDiscoveryCarbon: 20,
    firstDiscoveryMythicCrystal: 0,
    firstDiscoveryExoticCrystal: 0,
  },
  {
    id: 'rift_018',
    name: '诸海同源祖龙',
    rarity: 'arcane',
    themeId: 'draconic_astral',
    isTrueGod: false,
    description: '万海龙脉的源头化身，金紫龙须拂过星海即可令众兽俯首。',
    imagePath: '/fish/b_001_mythic_02.bc9cbb05a9c5f092.webp',
    voidFilter: 'draconic',
    weightMultiplier: 1.65,
    sellPrice: 2_800_000,
    decomposeStardust: 150,
    decomposeEssence: 500,
    firstDiscoveryStardust: 320,
    firstDiscoveryCarbon: 0,
    firstDiscoveryMythicCrystal: 1,
    firstDiscoveryExoticCrystal: 0,
  },
  // Ⅲ 阶（8转）专属 · 虚空真神（3条）
  {
    id: 'rift_019',
    name: '虚空织潮者',
    rarity: 'arcane',
    themeId: null,
    isTrueGod: true,
    description: '【Ⅲ 阶虚空真神】编织世界裂隙与星海潮汐的古老神祇，现世之时全服星辉共鸣。',
    imagePath: '/fish/b_002_arcane_03.ed060c9f9f8d7bee.webp',
    voidFilter: 'truegod',
    weightMultiplier: 1.85,
    sellPrice: 5_600_000,
    decomposeStardust: 300,
    decomposeEssence: 1000,
    firstDiscoveryStardust: 600,
    firstDiscoveryCarbon: 0,
    firstDiscoveryMythicCrystal: 0,
    firstDiscoveryExoticCrystal: 1,
  },
  {
    id: 'rift_020',
    name: '深渊终焉巨鲸',
    rarity: 'arcane',
    themeId: null,
    isTrueGod: true,
    description: '【Ⅲ 阶虚空真神】游弋于深渊尽头的灭世巨鲸，天生拥有双倍体重倍率。',
    imagePath: '/fish/b_003_arcane_05.fae395e142696622.webp',
    voidFilter: 'truegod',
    weightMultiplier: 2.0,
    sellPrice: 5_600_000,
    decomposeStardust: 300,
    decomposeEssence: 1000,
    firstDiscoveryStardust: 600,
    firstDiscoveryCarbon: 0,
    firstDiscoveryMythicCrystal: 0,
    firstDiscoveryExoticCrystal: 1,
  },
  {
    id: 'rift_021',
    name: '星渊轮回之主',
    rarity: 'arcane',
    themeId: null,
    isTrueGod: true,
    description: '【Ⅲ 阶虚空真神】执掌转生与星渊轮回的至高圣影，仅回应 8 转以上绝巅钓手的垂钓。',
    imagePath: '/fish/b_007_arcane_03.5e48f7ce66706036.webp',
    voidFilter: 'truegod',
    weightMultiplier: 1.9,
    sellPrice: 5_600_000,
    decomposeStardust: 300,
    decomposeEssence: 1000,
    firstDiscoveryStardust: 600,
    firstDiscoveryCarbon: 0,
    firstDiscoveryMythicCrystal: 0,
    firstDiscoveryExoticCrystal: 1,
  },
] as const;

export const VOID_RIFT_FISH_MAP = new Map<string, VoidRiftFishDefinition>(
  VOID_RIFT_FISH.map((f) => [f.id, f]),
);

export const VOID_TRUE_GOD_FISH = VOID_RIFT_FISH.filter((f) => f.isTrueGod);

export interface VoidFishpediaResonance {
  discoveredCount: number;
  totalCount: number;
  riftScoreBonusBp: number;
  riftStardustBonusBp: number;
  globalXpBonusBp: number;
  globalWeightBonusBp: number;
  globalHighRarityWeightBp: number;
  tiers: Array<{
    threshold: number;
    unlocked: boolean;
    label: string;
    detail: string;
  }>;
}

export function computeVoidFishpediaResonance(discoveredCount: number): VoidFishpediaResonance {
  const count = Math.max(0, Math.min(VOID_RIFT_FISH.length, Math.floor(discoveredCount)));
  return {
    discoveredCount: count,
    totalCount: VOID_RIFT_FISH.length,
    riftScoreBonusBp: count >= 6 ? 1000 : 0,
    riftStardustBonusBp: count >= 12 ? 1000 : 0,
    globalXpBonusBp: count >= 18 ? 300 : 0,
    globalWeightBonusBp: count >= 18 ? 300 : 0,
    globalHighRarityWeightBp: count >= 21 ? 300 : 0,
    tiers: [
      { threshold: 6, unlocked: count >= 6, label: '6 / 21', detail: '裂隙探索积分 +10%' },
      { threshold: 12, unlocked: count >= 12, label: '12 / 21', detail: '裂隙星尘 +10% · 解锁称号「裂隙巡行者」' },
      { threshold: 18, unlocked: count >= 18, label: '18 / 21', detail: '全海图经验 +3%、鱼体重 +3% · 解锁头像光环「虚空星环」' },
      { threshold: 21, unlocked: count >= 21, label: '21 / 21', detail: '全海图传说~奥秘权重 +3% · 解锁称号「虚空潮汐主宰」与光环「万界归一环」' },
    ],
  };
}

export interface VoidRiftMilestoneDef {
  id: string;
  requiredScore: number;
  title: string;
  rewardText: string;
  stardust: number;
  furnaceCarbon: number;
  giftBox: number;
  mythicCrystal: number;
  exoticCrystal: number;
  arcaneGuidance: number;
  lighthouseFreeDraws: number;
}

export const VOID_RIFT_MILESTONES: readonly VoidRiftMilestoneDef[] = [
  {
    id: 'm_500',
    requiredScore: 500,
    title: '裂隙初探',
    rewardText: '裂隙星尘 ×60 + 炉岩碳 ×15',
    stardust: 60,
    furnaceCarbon: 15,
    giftBox: 0,
    mythicCrystal: 0,
    exoticCrystal: 0,
    arcaneGuidance: 0,
    lighthouseFreeDraws: 0,
  },
  {
    id: 'm_1500',
    requiredScore: 1500,
    title: '潮汐踏勘',
    rewardText: '裂隙星尘 ×100 + 遗物碎片礼盒 ×1',
    stardust: 100,
    furnaceCarbon: 0,
    giftBox: 1,
    mythicCrystal: 0,
    exoticCrystal: 0,
    arcaneGuidance: 0,
    lighthouseFreeDraws: 0,
  },
  {
    id: 'm_3500',
    requiredScore: 3500,
    title: '深渊破浪',
    rewardText: '裂隙星尘 ×150 + 神话结晶 ×1 + 炉岩碳 ×25',
    stardust: 150,
    furnaceCarbon: 25,
    giftBox: 0,
    mythicCrystal: 1,
    exoticCrystal: 0,
    arcaneGuidance: 0,
    lighthouseFreeDraws: 0,
  },
  {
    id: 'm_7000',
    requiredScore: 7000,
    title: '星流猎手',
    rewardText: '裂隙星尘 ×200 + 奥秘指引 ×1 + 灯塔免费抽奖 ×1',
    stardust: 200,
    furnaceCarbon: 0,
    giftBox: 0,
    mythicCrystal: 0,
    exoticCrystal: 0,
    arcaneGuidance: 1,
    lighthouseFreeDraws: 1,
  },
  {
    id: 'm_12000',
    requiredScore: 12000,
    title: '虚空潜渊',
    rewardText: '裂隙星尘 ×260 + 奇异结晶 ×1 + 遗物碎片礼盒 ×2',
    stardust: 260,
    furnaceCarbon: 0,
    giftBox: 2,
    mythicCrystal: 0,
    exoticCrystal: 1,
    arcaneGuidance: 0,
    lighthouseFreeDraws: 0,
  },
  {
    id: 'm_20000',
    requiredScore: 20000,
    title: '异界征服者',
    rewardText: '裂隙星尘 ×350 + 奇异结晶 ×1 + 奥秘指引 ×1 + 灯塔免费抽奖 ×2',
    stardust: 350,
    furnaceCarbon: 0,
    giftBox: 0,
    mythicCrystal: 0,
    exoticCrystal: 1,
    arcaneGuidance: 1,
    lighthouseFreeDraws: 2,
  },
] as const;

export interface VoidRiftShopItemDef {
  id: string;
  name: string;
  description: string;
  costStardust: number;
  weeklyLimit: number | null; // null = permanent one-time for avatar frames
  rewardType: 'item' | 'lighthouse_draws' | 'avatar_frame';
  rewardId: string;
  quantity: number;
}

export const VOID_RIFT_SHOP_ITEMS: readonly VoidRiftShopItemDef[] = [
  {
    id: 'rift_shop_carbon',
    name: '炉岩碳 ×20',
    description: '用于魔法石升阶与单槽重随，可在道具市场交易。',
    costStardust: 60,
    weeklyLimit: 10,
    rewardType: 'item',
    rewardId: 'furnace_carbon',
    quantity: 20,
  },
  {
    id: 'rift_shop_gift_box',
    name: '遗物碎片礼盒 ×1',
    description: '开启后固定获得 800 遗物和 80 奥秘碎片，可在道具市场交易。',
    costStardust: 100,
    weeklyLimit: 5,
    rewardType: 'item',
    rewardId: 'relic_fragment_gift_box',
    quantity: 1,
  },
  {
    id: 'rift_shop_mythic_crystal',
    name: '神话结晶 ×1',
    description: '用于装备破限、魔法石重随与结晶兑换，可在道具市场交易。',
    costStardust: 180,
    weeklyLimit: 3,
    rewardType: 'item',
    rewardId: 'mythic_gear_crystal',
    quantity: 1,
  },
  {
    id: 'rift_shop_exotic_crystal',
    name: '奇异结晶 ×1',
    description: '用于魔法石开词条槽与结晶兑换，可在道具市场交易。',
    costStardust: 360,
    weeklyLimit: 2,
    rewardType: 'item',
    rewardId: 'exotic_gear_crystal',
    quantity: 1,
  },
  {
    id: 'rift_shop_arcane_guidance',
    name: '奥秘指引 ×1',
    description: '使用后下一杆必定钓得当前地图奥秘鱼 1 条，可在道具市场交易。',
    costStardust: 240,
    weeklyLimit: 2,
    rewardType: 'item',
    rewardId: ARCANE_GUIDANCE_ITEM_ID,
    quantity: 1,
  },
  {
    id: 'rift_shop_lighthouse',
    name: '灯塔免费抽奖 ×1',
    description: '增加 1 次灯塔免金币抽奖机会（可累计）。',
    costStardust: 140,
    weeklyLimit: 3,
    rewardType: 'lighthouse_draws',
    rewardId: 'lighthouse_draws',
    quantity: 1,
  },
  {
    id: 'rift_frame_tide_mist',
    name: '头像光环 · 潮汐微光环',
    description: '永久解锁「潮汐微光环」头像动态光环边框，全服可见。',
    costStardust: 400,
    weeklyLimit: null,
    rewardType: 'avatar_frame',
    rewardId: 'tide_mist',
    quantity: 1,
  },
  {
    id: 'rift_frame_ember_flame',
    name: '头像光环 · 永烬烈焰环',
    description: '永久解锁「永烬烈焰环」头像动态光环边框，全服可见。',
    costStardust: 800,
    weeklyLimit: null,
    rewardType: 'avatar_frame',
    rewardId: 'ember_flame',
    quantity: 1,
  },
  {
    id: 'rift_frame_chrono_orbit',
    name: '头像光环 · 时镜流光环',
    description: '永久解锁「时镜流光环」头像动态光环边框，全服可见。',
    costStardust: 1200,
    weeklyLimit: null,
    rewardType: 'avatar_frame',
    rewardId: 'chrono_orbit',
    quantity: 1,
  },
] as const;

export const VOID_RIFT_SHOP_ITEM_MAP = new Map<string, VoidRiftShopItemDef>(
  VOID_RIFT_SHOP_ITEMS.map((i) => [i.id, i]),
);

const CHINA_TZ_OFFSET_MS = 8 * 3600_000;
const WEEK_MS = 7 * 24 * 3600_000;
// Monday 2026-01-05 00:00:00+08:00 (UTC 2026-01-04 16:00:00Z)
const RIFT_EPOCH_MONDAY_UTC_MS = Date.UTC(2026, 0, 4, 16, 0, 0);

export interface VoidRiftWeekWindow {
  weekKey: string;
  weekIndex: number;
  weekStartsAt: Date;
  weekEndsAt: Date;
  theme: VoidRiftThemeDefinition;
  nextTheme: VoidRiftThemeDefinition;
}

export function getVoidRiftWeekWindow(now: Date = new Date()): VoidRiftWeekWindow {
  const nowMs = now.getTime();
  const weekIndex = Math.floor((nowMs - RIFT_EPOCH_MONDAY_UTC_MS) / WEEK_MS);
  const startMs = RIFT_EPOCH_MONDAY_UTC_MS + weekIndex * WEEK_MS;
  const endMs = startMs + WEEK_MS;

  // Format YYYY-MM-DD of China Monday as stable human-readable weekKey (e.g. 2026-12-14)
  const chinaMonday = new Date(startMs + CHINA_TZ_OFFSET_MS);
  const p = (n: number) => String(n).padStart(2, '0');
  const weekKey = `${chinaMonday.getUTCFullYear()}-${p(chinaMonday.getUTCMonth() + 1)}-${p(chinaMonday.getUTCDate())}`;

  const len = VOID_RIFT_THEMES.length;
  const themeIdx = ((weekIndex % len) + len) % len;
  const nextIdx = (themeIdx + 1) % len;

  return {
    weekKey,
    weekIndex,
    weekStartsAt: new Date(startMs),
    weekEndsAt: new Date(endMs),
    theme: VOID_RIFT_THEMES[themeIdx]!,
    nextTheme: VOID_RIFT_THEMES[nextIdx]!,
  };
}

export function isRiftDepthUnlocked(
  depth: ActiveRiftDepth,
  reincarnationRound: number,
  level: number,
): boolean {
  const cfg = VOID_RIFT_DEPTH_MAP.get(depth);
  if (!cfg) return false;
  const r = Math.max(0, Math.floor(Number(reincarnationRound) || 0));
  const lv = Math.max(1, Math.floor(Number(level) || 1));
  return r >= cfg.minReincAnyLevel || (r >= cfg.minReincWithLv5000 && lv >= 5000);
}

export function maxUnlockedRiftDepth(reincarnationRound: number, level: number): RiftDepth {
  if (isRiftDepthUnlocked(3, reincarnationRound, level)) return 3;
  if (isRiftDepthUnlocked(2, reincarnationRound, level)) return 2;
  if (isRiftDepthUnlocked(1, reincarnationRound, level)) return 1;
  return 0;
}

export function getScaledThemeEffects(theme: VoidRiftThemeDefinition, depth: ActiveRiftDepth) {
  const cfg = VOID_RIFT_DEPTH_MAP.get(depth)!;
  const scale = cfg.affixScale;
  return {
    weightBonusBp: Math.round(theme.weightBonusBp * scale),
    trophyRateMultBonus: Number((theme.trophyRateMultBonus * scale).toFixed(2)),
    pityExtraAdvanceChance: Math.min(0.65, Number((theme.pityExtraAdvanceChance * scale).toFixed(3))),
    highRarityWeightBp: Math.round(theme.highRarityWeightBp * scale),
    carbonDropChance: Math.min(0.25, Number((theme.carbonDropChance * scale).toFixed(3))),
    treasureWeightBp: Math.round(theme.treasureWeightBp * scale),
    xpBonusBp: Math.round(theme.xpBonusBp * scale),
    epicXpBurstBp: Math.round(theme.epicXpBurstBp * scale),
    extraFishChance: Math.min(0.5, Number((theme.extraFishChance * scale).toFixed(3))),
    iconicSpeciesBias: theme.iconicSpeciesBias,
    directGoldMult: cfg.directGoldMult,
    carbonOnArtifact: cfg.carbonOnArtifact,
    stardustMult: cfg.stardustMult,
    scoreMult: cfg.scoreMult,
  };
}

export const RIFT_MUTATION_PITY_LIMITS: Record<VoidRiftFishRarity, number> = {
  mythic: 4, // 4 regular -> 5th guaranteed
  exotic: 3, // 3 regular -> 4th guaranteed
  arcane: 2, // 2 regular -> 3rd guaranteed
};

export interface RiftMutationRollInput {
  rarity: string;
  depth: ActiveRiftDepth;
  themeId: VoidRiftThemeId;
  pity: { mythic: number; exotic: number; arcane: number };
  discoveredFishIds: ReadonlySet<string>;
  pityExtraAdvanceChance?: number;
  rng?: () => number;
}

export interface RiftMutationRollResult {
  mutatedFish: VoidRiftFishDefinition | null;
  nextPity: { mythic: number; exotic: number; arcane: number };
  triggeredByPity: boolean;
}

export function rollRiftFishMutation(input: RiftMutationRollInput): RiftMutationRollResult {
  const rng = input.rng ?? Math.random;
  const nextPity = { ...input.pity };
  if (input.rarity !== 'mythic' && input.rarity !== 'exotic' && input.rarity !== 'arcane') {
    return { mutatedFish: null, nextPity, triggeredByPity: false };
  }
  const rarity: VoidRiftFishRarity = input.rarity;
  const cfg = VOID_RIFT_DEPTH_MAP.get(input.depth);
  if (!cfg) return { mutatedFish: null, nextPity, triggeredByPity: false };

  const currentPity = nextPity[rarity];
  const pityLimit = RIFT_MUTATION_PITY_LIMITS[rarity];
  const triggeredByPity = currentPity >= pityLimit;
  const baseChance =
    rarity === 'mythic'
      ? cfg.mythicMutateChance
      : rarity === 'exotic'
        ? cfg.exoticMutateChance
        : cfg.arcaneMutateChance;

  const didMutate = triggeredByPity || rng() < baseChance;
  if (!didMutate) {
    const extraStep = (input.pityExtraAdvanceChance ?? 0) > 0 && rng() < (input.pityExtraAdvanceChance ?? 0) ? 1 : 0;
    nextPity[rarity] = Math.min(pityLimit, currentPity + 1 + extraStep);
    return { mutatedFish: null, nextPity, triggeredByPity: false };
  }

  nextPity[rarity] = 0;

  const themeFish = VOID_RIFT_FISH.find((f) => f.themeId === input.themeId && f.rarity === rarity) ?? null;

  if (rarity === 'arcane' && cfg.trueGodUpgradeChance > 0) {
    const missingTrueGods = VOID_TRUE_GOD_FISH.filter((f) => !input.discoveredFishIds.has(f.id));
    const hasThemeArcane = themeFish ? input.discoveredFishIds.has(themeFish.id) : true;
    const effectiveTrueGodChance = hasThemeArcane && missingTrueGods.length > 0
      ? Math.max(cfg.trueGodUpgradeChance, 0.5)
      : cfg.trueGodUpgradeChance;
    if (rng() < effectiveTrueGodChance) {
      const pool = missingTrueGods.length > 0 ? missingTrueGods : VOID_TRUE_GOD_FISH;
      const picked = pool[Math.floor(rng() * pool.length)] ?? VOID_TRUE_GOD_FISH[0]!;
      return { mutatedFish: picked, nextPity, triggeredByPity };
    }
  }

  return { mutatedFish: themeFish, nextPity, triggeredByPity };
}

const SCORE_BY_RARITY: Record<string, number> = {
  common: 1,
  uncommon: 2,
  fine: 3,
  rare: 5,
  epic: 10,
  legendary: 25,
  mythic: 80,
  exotic: 200,
  arcane: 500,
};

const STARDUST_BY_RARITY: Record<string, number> = {
  epic: 1,
  legendary: 2,
  mythic: 8,
  exotic: 20,
  arcane: 50,
};

export function computeRiftCatchScore(
  rarity: string,
  depth: ActiveRiftDepth,
  resonance: VoidFishpediaResonance,
  riftFish?: VoidRiftFishDefinition | null,
): number {
  const cfg = VOID_RIFT_DEPTH_MAP.get(depth)!;
  let base = SCORE_BY_RARITY[rarity] ?? 1;
  if (riftFish) {
    base = riftFish.isTrueGod ? 1500 : base * 2;
  }
  const scaled = base * cfg.scoreMult * (1 + resonance.riftScoreBonusBp / 10_000);
  return Math.max(1, Math.round(scaled));
}

export function computeRiftCatchStardust(
  rarity: string,
  depth: ActiveRiftDepth,
  resonance: VoidFishpediaResonance,
  riftFish?: VoidRiftFishDefinition | null,
): number {
  const cfg = VOID_RIFT_DEPTH_MAP.get(depth)!;
  let base = STARDUST_BY_RARITY[rarity] ?? 0;
  if (riftFish) {
    if (riftFish.isTrueGod) base += 160;
    else if (riftFish.rarity === 'arcane') base += 80;
    else if (riftFish.rarity === 'exotic') base += 35;
    else base += 15;
  }
  if (base <= 0) return 0;
  const scaled = base * cfg.stardustMult * (1 + resonance.riftStardustBonusBp / 10_000);
  return Math.max(1, Math.round(scaled));
}

const ICONIC_SPECIES_KEYWORDS = ['龙', '鲸', '鲲', '龟', '鳗', '章鱼', '蛟', '鲨', '鳐'];

export function isIconicDraconicSpeciesName(fishName: string): boolean {
  return ICONIC_SPECIES_KEYWORDS.some((kw) => fishName.includes(kw));
}

export async function grantPlayerItemsTx(
  tx: any,
  playerId: string,
  itemDeltas: Record<string, number>,
  lighthouseFreeDraws = 0,
): Promise<void> {
  const filtered = Object.entries(itemDeltas).filter(([, delta]) => Number(delta) > 0);
  if (filtered.length > 0) {
    const key = `player-items:${playerId}`;
    const row = (await tx.select().from(schema.globalSettings).where(eq(schema.globalSettings.key, key)))[0];
    const counts: Record<string, number> =
      row?.value && typeof row.value === 'object' ? { ...(row.value as Record<string, number>) } : {};
    for (const [itemId, delta] of filtered) {
      counts[itemId] = Math.max(0, Math.floor(Number(counts[itemId] ?? 0))) + Math.floor(delta);
    }
    await tx.insert(schema.globalSettings).values({ key, value: counts }).onConflictDoUpdate({
      target: schema.globalSettings.key,
      set: { value: counts, updatedAt: new Date() },
    });
  }
  if (lighthouseFreeDraws > 0) {
    await addPlayerLighthouseFreeDrawsTx(tx, playerId, lighthouseFreeDraws);
  }
}

export interface PlayerRiftRuntimeContext {
  activeDepth: RiftDepth;
  stardust: number;
  pity: { mythic: number; exotic: number; arcane: number };
  discoveredFishIds: Set<string>;
  resonance: VoidFishpediaResonance;
  weekWindow: VoidRiftWeekWindow;
}

export async function loadPlayerRiftRuntimeContext(
  playerId: string,
  reincarnationRound: number,
  level: number,
  conn: any = db,
  now: Date = new Date(),
): Promise<PlayerRiftRuntimeContext> {
  await ensureVoidRiftTables();
  const [stateRows, fishRows] = await Promise.all([
    conn.select().from(schema.playerRiftState).where(eq(schema.playerRiftState.playerId, playerId)),
    conn
      .select({ fishId: schema.playerRiftFish.fishId, totalCaught: schema.playerRiftFish.totalCaught })
      .from(schema.playerRiftFish)
      .where(eq(schema.playerRiftFish.playerId, playerId)),
  ]);
  const state = stateRows[0];
  const discoveredFishIds = new Set<string>(
    fishRows.filter((r: any) => Number(r.totalCaught ?? 0) > 0).map((r: any) => String(r.fishId)),
  );
  let activeDepth: RiftDepth = 0;
  const rawDepth = Number(state?.activeDepth ?? 0);
  if (rawDepth === 1 || rawDepth === 2 || rawDepth === 3) {
    if (isRiftDepthUnlocked(rawDepth, reincarnationRound, level)) {
      activeDepth = rawDepth;
    }
  }
  return {
    activeDepth,
    stardust: Math.max(0, Number(state?.stardust ?? 0)),
    pity: {
      mythic: Math.max(0, Number(state?.mythicPity ?? 0)),
      exotic: Math.max(0, Number(state?.exoticPity ?? 0)),
      arcane: Math.max(0, Number(state?.arcanePity ?? 0)),
    },
    discoveredFishIds,
    resonance: computeVoidFishpediaResonance(discoveredFishIds.size),
    weekWindow: getVoidRiftWeekWindow(now),
  };
}

export interface RiftBatchPersistPayload {
  playerId: string;
  weekKey: string;
  castsDelta: number;
  scoreDelta: number;
  stardustDelta: number;
  nextPity: { mythic: number; exotic: number; arcane: number };
  caughtRiftFish: Array<{
    fish: VoidRiftFishDefinition;
    weightGrams: number;
    tier: string;
  }>;
  bonusCarbonDelta: number;
  now: Date;
}

export interface RiftBatchPersistSummary {
  newlyDiscoveredFishIds: string[];
  firstDiscoveryStardust: number;
  firstDiscoveryCarbon: number;
  firstDiscoveryMythicCrystals: number;
  firstDiscoveryExoticCrystals: number;
  unlockedFrames: AvatarFrameId[];
  caughtTrueGods: VoidRiftFishDefinition[];
}

export async function persistRiftBatchTx(
  tx: any,
  payload: RiftBatchPersistPayload,
): Promise<RiftBatchPersistSummary> {
  const { playerId, weekKey, castsDelta, scoreDelta, nextPity, caughtRiftFish, bonusCarbonDelta, now } = payload;

  const existingFishRows = await tx
    .select()
    .from(schema.playerRiftFish)
    .where(eq(schema.playerRiftFish.playerId, playerId));
  const fishMap = new Map<string, typeof schema.playerRiftFish.$inferSelect>(
    existingFishRows.map((r: any) => [r.fishId, r]),
  );

  const newlyDiscoveredFishIds: string[] = [];
  let firstDiscoveryStardust = 0;
  let firstDiscoveryCarbon = 0;
  let firstDiscoveryMythicCrystals = 0;
  let firstDiscoveryExoticCrystals = 0;
  const caughtTrueGods: VoidRiftFishDefinition[] = [];

  // Aggregate caught rift fish by fishId
  const agg = new Map<string, { fish: VoidRiftFishDefinition; qty: number; bestWeight: number; bestTier: string }>();
  for (const item of caughtRiftFish) {
    if (item.fish.isTrueGod) caughtTrueGods.push(item.fish);
    const cur = agg.get(item.fish.id);
    if (!cur) {
      agg.set(item.fish.id, { fish: item.fish, qty: 1, bestWeight: item.weightGrams, bestTier: item.tier });
    } else {
      cur.qty += 1;
      if (item.weightGrams > cur.bestWeight) {
        cur.bestWeight = item.weightGrams;
        cur.bestTier = item.tier;
      }
    }
  }

  for (const [fishId, entry] of agg.entries()) {
    const existing = fishMap.get(fishId);
    const wasDiscovered = Boolean(existing && Number(existing.totalCaught ?? 0) > 0);
    if (!wasDiscovered) {
      newlyDiscoveredFishIds.push(fishId);
      firstDiscoveryStardust += entry.fish.firstDiscoveryStardust;
      firstDiscoveryCarbon += entry.fish.firstDiscoveryCarbon;
      firstDiscoveryMythicCrystals += entry.fish.firstDiscoveryMythicCrystal;
      firstDiscoveryExoticCrystals += entry.fish.firstDiscoveryExoticCrystal;
    }

    if (existing) {
      const newBestWeight = Math.max(Number(existing.bestWeightGrams ?? 0), entry.bestWeight);
      const newBestTier = entry.bestWeight > Number(existing.bestWeightGrams ?? 0) ? entry.bestTier : existing.bestTier;
      await tx
        .update(schema.playerRiftFish)
        .set({
          quantity: sql`${schema.playerRiftFish.quantity} + ${entry.qty}`,
          totalCaught: sql`${schema.playerRiftFish.totalCaught} + ${entry.qty}`,
          bestWeightGrams: newBestWeight,
          bestTier: newBestTier,
          lastCaughtAt: now,
        })
        .where(and(eq(schema.playerRiftFish.playerId, playerId), eq(schema.playerRiftFish.fishId, fishId)));
    } else {
      await tx.insert(schema.playerRiftFish).values({
        playerId,
        fishId,
        quantity: entry.qty,
        totalCaught: entry.qty,
        bestWeightGrams: entry.bestWeight,
        bestTier: entry.bestTier,
        isLocked: false,
        firstCaughtAt: now,
        lastCaughtAt: now,
      });
    }
  }

  const totalStardustDelta = Math.max(0, Math.floor(payload.stardustDelta + firstDiscoveryStardust));

  // Upsert player_rift_state
  const stateRows = await tx
    .select()
    .from(schema.playerRiftState)
    .where(eq(schema.playerRiftState.playerId, playerId));
  if (stateRows.length > 0) {
    await tx
      .update(schema.playerRiftState)
      .set({
        stardust: sql`${schema.playerRiftState.stardust} + ${totalStardustDelta}`,
        mythicPity: nextPity.mythic,
        exoticPity: nextPity.exotic,
        arcanePity: nextPity.arcane,
        updatedAt: now,
      })
      .where(eq(schema.playerRiftState.playerId, playerId));
  } else {
    await tx.insert(schema.playerRiftState).values({
      playerId,
      activeDepth: 0,
      stardust: totalStardustDelta,
      mythicPity: nextPity.mythic,
      exoticPity: nextPity.exotic,
      arcanePity: nextPity.arcane,
      updatedAt: now,
    });
  }

  // Upsert player_rift_weekly
  if (castsDelta > 0 || scoreDelta > 0) {
    await tx
      .insert(schema.playerRiftWeekly)
      .values({
        weekKey,
        playerId,
        score: Math.max(0, Math.floor(scoreDelta)),
        casts: Math.max(0, Math.floor(castsDelta)),
        claimedMilestones: [],
        shopPurchases: {},
        rewardSettled: false,
        updatedAt: now,
      })
      .onConflictDoUpdate({
        target: [schema.playerRiftWeekly.weekKey, schema.playerRiftWeekly.playerId],
        set: {
          score: sql`${schema.playerRiftWeekly.score} + ${Math.max(0, Math.floor(scoreDelta))}`,
          casts: sql`${schema.playerRiftWeekly.casts} + ${Math.max(0, Math.floor(castsDelta))}`,
          updatedAt: now,
        },
      });
  }

  // Grant item rewards (furnace carbon + first discovery crystals)
  const itemDeltas: Record<string, number> = {};
  const totalCarbon = Math.max(0, Math.floor(bonusCarbonDelta + firstDiscoveryCarbon));
  if (totalCarbon > 0) itemDeltas.furnace_carbon = totalCarbon;
  if (firstDiscoveryMythicCrystals > 0) itemDeltas.mythic_gear_crystal = firstDiscoveryMythicCrystals;
  if (firstDiscoveryExoticCrystals > 0) itemDeltas.exotic_gear_crystal = firstDiscoveryExoticCrystals;
  if (Object.keys(itemDeltas).length > 0) {
    await grantPlayerItemsTx(tx, playerId, itemDeltas, 0);
  }

  // Check Void Fishpedia auto-unlock frames (18/21 -> void_star, 21/21 -> omniverse_crown)
  const unlockedFrames: AvatarFrameId[] = [];
  if (newlyDiscoveredFishIds.length > 0) {
    const newTotalDiscovered =
      existingFishRows.filter((r: any) => Number(r.totalCaught ?? 0) > 0).length + newlyDiscoveredFishIds.length;
    if (newTotalDiscovered >= 18) {
      if (await unlockPlayerAvatarFrameTx(tx, playerId, 'void_star')) unlockedFrames.push('void_star');
    }
    if (newTotalDiscovered >= 21) {
      if (await unlockPlayerAvatarFrameTx(tx, playerId, 'omniverse_crown')) unlockedFrames.push('omniverse_crown');
    }
  }

  return {
    newlyDiscoveredFishIds,
    firstDiscoveryStardust,
    firstDiscoveryCarbon,
    firstDiscoveryMythicCrystals,
    firstDiscoveryExoticCrystals,
    unlockedFrames,
    caughtTrueGods,
  };
}

export async function getVoidRiftOverview(playerId: string, now: Date = new Date()) {
  await ensureVoidRiftTables();
  const [playerRows, reincMap, stateRows, fishRows, biomeRows] = await Promise.all([
    db.select().from(schema.players).where(eq(schema.players.id, playerId)),
    loadReincarnationRoundMap([playerId]),
    db.select().from(schema.playerRiftState).where(eq(schema.playerRiftState.playerId, playerId)),
    db.select().from(schema.playerRiftFish).where(eq(schema.playerRiftFish.playerId, playerId)),
    db.select({ id: schema.biomes.id, name: schema.biomes.name }).from(schema.biomes),
  ]);
  const player = playerRows[0];
  if (!player) throw new AppError('PLAYER_NOT_FOUND', '玩家不存在。', 404);
  const reincarnationRound = reincMap.get(playerId) ?? 0;
  const level = player.level;
  const weekWindow = getVoidRiftWeekWindow(now);

  const weeklyRow = (await db
    .select()
    .from(schema.playerRiftWeekly)
    .where(and(eq(schema.playerRiftWeekly.weekKey, weekWindow.weekKey), eq(schema.playerRiftWeekly.playerId, playerId))))[0];

  const state = stateRows[0];
  const rawDepth = Number(state?.activeDepth ?? 0);
  const activeDepth: RiftDepth =
    (rawDepth === 1 || rawDepth === 2 || rawDepth === 3) && isRiftDepthUnlocked(rawDepth, reincarnationRound, level)
      ? rawDepth
      : 0;

  const discoveredCount = fishRows.filter((r) => Number(r.totalCaught ?? 0) > 0).length;
  const resonance = computeVoidFishpediaResonance(discoveredCount);
  const biomeNameMap = new Map(biomeRows.map((b) => [b.id, b.name]));

  const score = Math.max(0, Number(weeklyRow?.score ?? 0));
  const casts = Math.max(0, Number(weeklyRow?.casts ?? 0));
  const claimedSet = new Set(Array.isArray(weeklyRow?.claimedMilestones) ? weeklyRow!.claimedMilestones : []);
  const shopPurchases: Record<string, number> =
    weeklyRow?.shopPurchases && typeof weeklyRow.shopPurchases === 'object' ? weeklyRow.shopPurchases : {};
  const unlockedFrames = new Set(normalizeUnlockedAvatarFrames(state?.unlockedAvatarFrames));

  return {
    weekKey: weekWindow.weekKey,
    weekStartsAt: weekWindow.weekStartsAt.toISOString(),
    weekEndsAt: weekWindow.weekEndsAt.toISOString(),
    theme: {
      ...weekWindow.theme,
      sourceBiomeNames: weekWindow.theme.sourceBiomeIds.map((id) => biomeNameMap.get(id) ?? id),
    },
    nextTheme: {
      id: weekWindow.nextTheme.id,
      name: weekWindow.nextTheme.name,
      subtitle: weekWindow.nextTheme.subtitle,
      accentColor: weekWindow.nextTheme.accentColor,
      affixSummary: weekWindow.nextTheme.affixSummary,
    },
    player: {
      reincarnationRound,
      level,
      activeDepth,
      maxUnlockedDepth: maxUnlockedRiftDepth(reincarnationRound, level),
      stardust: Math.max(0, Number(state?.stardust ?? 0)),
      pity: {
        mythic: Math.max(0, Number(state?.mythicPity ?? 0)),
        mythicMax: RIFT_MUTATION_PITY_LIMITS.mythic,
        exotic: Math.max(0, Number(state?.exoticPity ?? 0)),
        exoticMax: RIFT_MUTATION_PITY_LIMITS.exotic,
        arcane: Math.max(0, Number(state?.arcanePity ?? 0)),
        arcaneMax: RIFT_MUTATION_PITY_LIMITS.arcane,
      },
      weeklyScore: score,
      weeklyCasts: casts,
    },
    depths: VOID_RIFT_DEPTHS.map((d) => ({
      ...d,
      unlocked: isRiftDepthUnlocked(d.depth, reincarnationRound, level),
      active: activeDepth === d.depth,
      scaledEffects: getScaledThemeEffects(weekWindow.theme, d.depth),
    })),
    resonance,
    milestones: VOID_RIFT_MILESTONES.map((m) => ({
      ...m,
      reached: score >= m.requiredScore,
      claimed: claimedSet.has(m.id),
      canClaim: score >= m.requiredScore && !claimedSet.has(m.id),
    })),
    shopItems: VOID_RIFT_SHOP_ITEMS.map((item) => {
      const purchasedThisWeek = Math.max(0, Math.floor(Number(shopPurchases[item.id] ?? 0)));
      const alreadyOwned =
        item.rewardType === 'avatar_frame' && unlockedFrames.has(item.rewardId as AvatarFrameId);
      const remaining =
        item.rewardType === 'avatar_frame'
          ? alreadyOwned
            ? 0
            : 1
          : item.weeklyLimit !== null
            ? Math.max(0, item.weeklyLimit - purchasedThisWeek)
            : null;
      return {
        ...item,
        purchasedThisWeek,
        alreadyOwned,
        remaining,
      };
    }),
    serverTime: now.toISOString(),
  };
}

export async function enterVoidRift(playerId: string, depth: number) {
  await ensureVoidRiftTables();
  if (depth !== 1 && depth !== 2 && depth !== 3) {
    throw new AppError('INVALID_RIFT_DEPTH', '无效的裂隙深度层阶。', 400);
  }
  await withPlayerLock(playerId, async (tx) => {
    const [playerRows, reincMap] = await Promise.all([
      tx.select().from(schema.players).where(eq(schema.players.id, playerId)),
      loadReincarnationRoundMap([playerId], tx),
    ]);
    const player = playerRows[0];
    if (!player) throw new AppError('PLAYER_NOT_FOUND', '玩家不存在。', 404);
    const round = reincMap.get(playerId) ?? 0;
    if (!isRiftDepthUnlocked(depth, round, player.level)) {
      const cfg = VOID_RIFT_DEPTH_MAP.get(depth)!;
      throw new AppError('RIFT_DEPTH_LOCKED', `进入「${cfg.name}」需要达到 ${cfg.requirementText}。`, 403);
    }
    const now = new Date();
    const existing = await tx
      .select()
      .from(schema.playerRiftState)
      .where(eq(schema.playerRiftState.playerId, playerId));
    if (existing.length > 0) {
      await tx
        .update(schema.playerRiftState)
        .set({ activeDepth: depth, updatedAt: now })
        .where(eq(schema.playerRiftState.playerId, playerId));
    } else {
      await tx.insert(schema.playerRiftState).values({
        playerId,
        activeDepth: depth,
        updatedAt: now,
      });
    }
  });
  return getVoidRiftOverview(playerId);
}

export async function leaveVoidRift(playerId: string) {
  await ensureVoidRiftTables();
  await withPlayerLock(playerId, async (tx) => {
    const now = new Date();
    await tx
      .update(schema.playerRiftState)
      .set({ activeDepth: 0, updatedAt: now })
      .where(eq(schema.playerRiftState.playerId, playerId));
  });
  return getVoidRiftOverview(playerId);
}

export async function claimVoidRiftMilestone(playerId: string, milestoneId: string) {
  await ensureVoidRiftTables();
  const milestone = VOID_RIFT_MILESTONES.find((m) => m.id === milestoneId);
  if (!milestone) throw new AppError('MILESTONE_NOT_FOUND', '未找到该裂隙里程碑。', 404);

  const now = new Date();
  const weekWindow = getVoidRiftWeekWindow(now);

  await withPlayerLock(playerId, async (tx) => {
    const weekly = (await tx
      .select()
      .from(schema.playerRiftWeekly)
      .where(and(eq(schema.playerRiftWeekly.weekKey, weekWindow.weekKey), eq(schema.playerRiftWeekly.playerId, playerId))))[0];
    const score = Math.max(0, Number(weekly?.score ?? 0));
    if (score < milestone.requiredScore) {
      throw new AppError('MILESTONE_NOT_REACHED', `本周裂隙探索积分不足 ${milestone.requiredScore.toLocaleString()}。`, 400);
    }
    const claimed = Array.isArray(weekly?.claimedMilestones) ? [...weekly!.claimedMilestones] : [];
    if (claimed.includes(milestone.id)) {
      throw new AppError('MILESTONE_ALREADY_CLAIMED', '该里程碑奖励已领取。', 400);
    }
    claimed.push(milestone.id);

    await tx
      .update(schema.playerRiftWeekly)
      .set({ claimedMilestones: claimed, updatedAt: now })
      .where(and(eq(schema.playerRiftWeekly.weekKey, weekWindow.weekKey), eq(schema.playerRiftWeekly.playerId, playerId)));

    // Grant stardust
    if (milestone.stardust > 0) {
      await tx
        .insert(schema.playerRiftState)
        .values({ playerId, stardust: milestone.stardust, updatedAt: now })
        .onConflictDoUpdate({
          target: schema.playerRiftState.playerId,
          set: { stardust: sql`${schema.playerRiftState.stardust} + ${milestone.stardust}`, updatedAt: now },
        });
    }

    const itemDeltas: Record<string, number> = {};
    if (milestone.furnaceCarbon > 0) itemDeltas.furnace_carbon = milestone.furnaceCarbon;
    if (milestone.giftBox > 0) itemDeltas.relic_fragment_gift_box = milestone.giftBox;
    if (milestone.mythicCrystal > 0) itemDeltas.mythic_gear_crystal = milestone.mythicCrystal;
    if (milestone.exoticCrystal > 0) itemDeltas.exotic_gear_crystal = milestone.exoticCrystal;
    if (milestone.arcaneGuidance > 0) itemDeltas[ARCANE_GUIDANCE_ITEM_ID] = milestone.arcaneGuidance;
    await grantPlayerItemsTx(tx, playerId, itemDeltas, milestone.lighthouseFreeDraws);
  });

  return {
    claimedMilestone: milestone,
    overview: await getVoidRiftOverview(playerId),
  };
}

export async function redeemVoidRiftShopItem(playerId: string, itemId: string) {
  await ensureVoidRiftTables();
  const item = VOID_RIFT_SHOP_ITEM_MAP.get(itemId);
  if (!item) throw new AppError('SHOP_ITEM_NOT_FOUND', '未找到该星尘兑换商品。', 404);

  const now = new Date();
  const weekWindow = getVoidRiftWeekWindow(now);

  await withPlayerLock(playerId, async (tx) => {
    const state = (await tx
      .select()
      .from(schema.playerRiftState)
      .where(eq(schema.playerRiftState.playerId, playerId)))[0];
    const currentStardust = Math.max(0, Number(state?.stardust ?? 0));
    if (currentStardust < item.costStardust) {
      throw new AppError('INSUFFICIENT_STARDUST', `裂隙星尘不足（需要 ${item.costStardust}，当前 ${currentStardust}）。`, 400);
    }

    if (item.rewardType === 'avatar_frame') {
      const unlocked = normalizeUnlockedAvatarFrames(state?.unlockedAvatarFrames);
      if (unlocked.includes(item.rewardId as AvatarFrameId)) {
        throw new AppError('FRAME_ALREADY_OWNED', '你已拥有该头像光环边框，无需重复兑换。', 400);
      }
      await tx
        .update(schema.playerRiftState)
        .set({
          stardust: sql`${schema.playerRiftState.stardust} - ${item.costStardust}`,
          updatedAt: now,
        })
        .where(eq(schema.playerRiftState.playerId, playerId));
      await unlockPlayerAvatarFrameTx(tx, playerId, item.rewardId as Exclude<AvatarFrameId, 'rift_sovereign'>);
      return;
    }

    const weekly = (await tx
      .select()
      .from(schema.playerRiftWeekly)
      .where(and(eq(schema.playerRiftWeekly.weekKey, weekWindow.weekKey), eq(schema.playerRiftWeekly.playerId, playerId))))[0];
    const purchases: Record<string, number> =
      weekly?.shopPurchases && typeof weekly.shopPurchases === 'object' ? { ...weekly.shopPurchases } : {};
    const used = Math.max(0, Math.floor(Number(purchases[item.id] ?? 0)));
    if (item.weeklyLimit !== null && used >= item.weeklyLimit) {
      throw new AppError('WEEKLY_LIMIT_REACHED', '该商品本周兑换次数已用尽。', 400);
    }
    purchases[item.id] = used + 1;

    await tx
      .update(schema.playerRiftState)
      .set({
        stardust: sql`${schema.playerRiftState.stardust} - ${item.costStardust}`,
        updatedAt: now,
      })
      .where(eq(schema.playerRiftState.playerId, playerId));

    await tx
      .insert(schema.playerRiftWeekly)
      .values({
        weekKey: weekWindow.weekKey,
        playerId,
        score: 0,
        casts: 0,
        claimedMilestones: [],
        shopPurchases: purchases,
        rewardSettled: false,
        updatedAt: now,
      })
      .onConflictDoUpdate({
        target: [schema.playerRiftWeekly.weekKey, schema.playerRiftWeekly.playerId],
        set: { shopPurchases: purchases, updatedAt: now },
      });

    if (item.rewardType === 'item') {
      await grantPlayerItemsTx(tx, playerId, { [item.rewardId]: item.quantity }, 0);
    } else if (item.rewardType === 'lighthouse_draws') {
      await grantPlayerItemsTx(tx, playerId, {}, item.quantity);
    }
  });

  return {
    redeemedItem: item,
    overview: await getVoidRiftOverview(playerId),
  };
}

export async function getVoidRiftFishpedia(playerId: string, now: Date = new Date()) {
  await ensureVoidRiftTables();
  const [fishRows, stateRows] = await Promise.all([
    db.select().from(schema.playerRiftFish).where(eq(schema.playerRiftFish.playerId, playerId)),
    db.select().from(schema.playerRiftState).where(eq(schema.playerRiftState.playerId, playerId)),
  ]);
  const ownedMap = new Map(fishRows.map((r) => [r.fishId, r]));
  const weekWindow = getVoidRiftWeekWindow(now);
  const discoveredCount = fishRows.filter((r) => Number(r.totalCaught ?? 0) > 0).length;

  return {
    currentThemeId: weekWindow.theme.id,
    stardust: Math.max(0, Number(stateRows[0]?.stardust ?? 0)),
    resonance: computeVoidFishpediaResonance(discoveredCount),
    fish: VOID_RIFT_FISH.map((def) => {
      const rec = ownedMap.get(def.id);
      const theme = def.themeId ? VOID_RIFT_THEME_MAP.get(def.themeId) : null;
      return {
        ...def,
        themeName: theme ? theme.name : 'Ⅲ 阶 · 虚空真神',
        isCurrentTheme: def.themeId === weekWindow.theme.id || def.isTrueGod,
        discovered: Boolean(rec && Number(rec.totalCaught ?? 0) > 0),
        quantity: Math.max(0, Number(rec?.quantity ?? 0)),
        totalCaught: Math.max(0, Number(rec?.totalCaught ?? 0)),
        bestWeightGrams: Math.max(0, Number(rec?.bestWeightGrams ?? 0)),
        bestTier: rec?.bestTier ?? 'normal',
        isLocked: Boolean(rec?.isLocked),
        firstCaughtAt: rec?.firstCaughtAt ? rec.firstCaughtAt.toISOString() : null,
      };
    }),
    serverTime: now.toISOString(),
  };
}

export async function toggleVoidRiftFishLock(playerId: string, fishId: string, isLocked: boolean) {
  await ensureVoidRiftTables();
  if (!VOID_RIFT_FISH_MAP.has(fishId)) {
    throw new AppError('RIFT_FISH_NOT_FOUND', '未找到该裂隙特殊鱼。', 404);
  }
  await withPlayerLock(playerId, async (tx) => {
    const existing = (await tx
      .select()
      .from(schema.playerRiftFish)
      .where(and(eq(schema.playerRiftFish.playerId, playerId), eq(schema.playerRiftFish.fishId, fishId))))[0];
    if (!existing) {
      throw new AppError('RIFT_FISH_NOT_OWNED', '尚未收集该裂隙特殊鱼。', 400);
    }
    await tx
      .update(schema.playerRiftFish)
      .set({ isLocked: Boolean(isLocked) })
      .where(and(eq(schema.playerRiftFish.playerId, playerId), eq(schema.playerRiftFish.fishId, fishId)));
  });
  return getVoidRiftFishpedia(playerId);
}

export async function sellVoidRiftFish(playerId: string, fishId?: string | null, quantity?: number) {
  await ensureVoidRiftTables();
  const result = await withPlayerLock(playerId, async (tx) => {
    const rows = fishId
      ? await tx
          .select()
          .from(schema.playerRiftFish)
          .where(and(eq(schema.playerRiftFish.playerId, playerId), eq(schema.playerRiftFish.fishId, fishId)))
      : await tx.select().from(schema.playerRiftFish).where(eq(schema.playerRiftFish.playerId, playerId));

    let soldCount = 0;
    let totalGold = 0;
    for (const row of rows) {
      if (row.isLocked) continue;
      const available = Math.max(0, Number(row.quantity ?? 0));
      if (available <= 0) continue;
      const def = VOID_RIFT_FISH_MAP.get(row.fishId);
      if (!def) continue;
      const sellQty = fishId && quantity && quantity > 0 ? Math.min(available, Math.floor(quantity)) : available;
      if (sellQty <= 0) continue;
      await tx
        .update(schema.playerRiftFish)
        .set({ quantity: sql`${schema.playerRiftFish.quantity} - ${sellQty}` })
        .where(and(eq(schema.playerRiftFish.playerId, playerId), eq(schema.playerRiftFish.fishId, row.fishId)));
      soldCount += sellQty;
      totalGold += sellQty * def.sellPrice;
    }

    if (soldCount <= 0) {
      throw new AppError('NO_SELLABLE_RIFT_FISH', '没有可出售的未锁定裂隙特殊鱼。', 400);
    }

    await tx
      .update(schema.players)
      .set({
        gold: sql`${schema.players.gold} + ${totalGold}`,
        npcFishSoldQuantity: sql`${schema.players.npcFishSoldQuantity} + ${soldCount}`,
        npcFishSoldGold: sql`${schema.players.npcFishSoldGold} + ${totalGold}`,
      })
      .where(eq(schema.players.id, playerId));

    return { soldCount, totalGold };
  });

  return {
    ...result,
    fishpedia: await getVoidRiftFishpedia(playerId),
  };
}

export async function decomposeVoidRiftFish(playerId: string, fishId?: string | null, quantity?: number) {
  await ensureVoidRiftTables();
  const result = await withPlayerLock(playerId, async (tx) => {
    const rows = fishId
      ? await tx
          .select()
          .from(schema.playerRiftFish)
          .where(and(eq(schema.playerRiftFish.playerId, playerId), eq(schema.playerRiftFish.fishId, fishId)))
      : await tx.select().from(schema.playerRiftFish).where(eq(schema.playerRiftFish.playerId, playerId));

    let decomposedCount = 0;
    let totalStardust = 0;
    let totalEssence = 0;
    for (const row of rows) {
      if (row.isLocked) continue;
      const available = Math.max(0, Number(row.quantity ?? 0));
      if (available <= 0) continue;
      const def = VOID_RIFT_FISH_MAP.get(row.fishId);
      if (!def) continue;
      const qty = fishId && quantity && quantity > 0 ? Math.min(available, Math.floor(quantity)) : available;
      if (qty <= 0) continue;
      await tx
        .update(schema.playerRiftFish)
        .set({ quantity: sql`${schema.playerRiftFish.quantity} - ${qty}` })
        .where(and(eq(schema.playerRiftFish.playerId, playerId), eq(schema.playerRiftFish.fishId, row.fishId)));
      decomposedCount += qty;
      totalStardust += qty * def.decomposeStardust;
      totalEssence += qty * def.decomposeEssence;
    }

    if (decomposedCount <= 0) {
      throw new AppError('NO_DECOMPOSABLE_RIFT_FISH', '没有可分解的未锁定裂隙特殊鱼。', 400);
    }

    const now = new Date();
    await tx
      .insert(schema.playerRiftState)
      .values({ playerId, stardust: totalStardust, updatedAt: now })
      .onConflictDoUpdate({
        target: schema.playerRiftState.playerId,
        set: { stardust: sql`${schema.playerRiftState.stardust} + ${totalStardust}`, updatedAt: now },
      });

    if (totalEssence > 0) {
      const baitState = await loadPlayerSpecialBaitState(playerId, tx);
      baitState.essence += totalEssence;
      await savePlayerSpecialBaitState(playerId, baitState, tx);
    }

    return { decomposedCount, totalStardust, totalEssence };
  });

  return {
    ...result,
    fishpedia: await getVoidRiftFishpedia(playerId),
  };
}

export async function getVoidRiftLeaderboard(playerId: string, limit = 50, now: Date = new Date()) {
  await ensureVoidRiftTables();
  const weekWindow = getVoidRiftWeekWindow(now);
  const cappedLimit = Math.max(1, Math.min(100, Math.floor(limit)));

  const rows = await db
    .select()
    .from(schema.playerRiftWeekly)
    .where(eq(schema.playerRiftWeekly.weekKey, weekWindow.weekKey))
    .orderBy(desc(schema.playerRiftWeekly.score), schema.playerRiftWeekly.updatedAt)
    .limit(cappedLimit);

  const ids = rows.map((r) => r.playerId);
  if (!ids.includes(playerId)) ids.push(playerId);

  const [players, reincMap, frameMap, titleMap, myWeeklyRows] = await Promise.all([
    ids.length ? db.select().from(schema.players).where(inArray(schema.players.id, ids)) : Promise.resolve([]),
    loadReincarnationRoundMap(ids),
    loadEquippedAvatarFrameMap(ids, db, now),
    loadEquippedTitleMap(ids),
    db
      .select()
      .from(schema.playerRiftWeekly)
      .where(and(eq(schema.playerRiftWeekly.weekKey, weekWindow.weekKey), eq(schema.playerRiftWeekly.playerId, playerId))),
  ]);
  const pMap = new Map(players.map((p) => [p.id, p]));

  const entries = rows.map((r, idx) => {
    const p = pMap.get(r.playerId);
    return {
      rank: idx + 1,
      score: Math.max(0, Number(r.score ?? 0)),
      casts: Math.max(0, Number(r.casts ?? 0)),
      isCurrentPlayer: r.playerId === playerId,
      identity: p
        ? {
            publicId: p.publicId,
            nickname: p.nickname,
            guildTag: null,
            level: p.level,
            reincarnationRound: reincMap.get(p.id) ?? 0,
            avatar: resolveAvatarInfo(p.avatarId, null, frameMap.get(p.id) ?? null),
            equippedTitle: titleMap.get(p.id) ?? null,
            nameStyle: {
              mode: p.nameStyleMode ?? 'default',
              colors: p.nameStyleColors ?? [],
              angle: p.nameStyleAngle ?? undefined,
            },
          }
        : null,
    };
  });

  const myRow = myWeeklyRows[0];
  let myRank: number | null = null;
  if (myRow && Number(myRow.score ?? 0) > 0) {
    const idx = entries.findIndex((e) => e.isCurrentPlayer);
    if (idx >= 0) {
      myRank = idx + 1;
    } else {
      const aboveRes: any = await db.execute(sql`
        SELECT count(*)::int AS cnt
        FROM player_rift_weekly
        WHERE week_key = ${weekWindow.weekKey} AND score > ${Number(myRow.score)}
      `);
      myRank = Number(aboveRes?.rows?.[0]?.cnt ?? 0) + 1;
    }
  }

  return {
    weekKey: weekWindow.weekKey,
    themeName: weekWindow.theme.name,
    weekEndsAt: weekWindow.weekEndsAt.toISOString(),
    entries,
    myRank,
    myScore: Math.max(0, Number(myRow?.score ?? 0)),
    myCasts: Math.max(0, Number(myRow?.casts ?? 0)),
    rewardsSummary: [
      { rank: '第 1 名', reward: '800 裂隙星尘 + 限时 7 天「本周裂隙主宰」头像光环' },
      { rank: '第 2 名', reward: '600 裂隙星尘 + 限时 7 天「本周裂隙主宰」头像光环' },
      { rank: '第 3 名', reward: '500 裂隙星尘 + 限时 7 天「本周裂隙主宰」头像光环' },
      { rank: '第 4~10 名', reward: '250 裂隙星尘' },
    ],
    serverTime: now.toISOString(),
  };
}

export function weeklyRankStardustReward(rank: number): number {
  if (rank === 1) return 800;
  if (rank === 2) return 600;
  if (rank === 3) return 500;
  if (rank >= 4 && rank <= 10) return 250;
  return 0;
}

export async function tickVoidRiftWeeklySettlement(now: Date = new Date()): Promise<{ settledWeekKeys: string[] }> {
  await ensureVoidRiftTables();
  const currentWeek = getVoidRiftWeekWindow(now);

  const unsettledWeeksRes: any = await db.execute(sql`
    SELECT DISTINCT week_key
    FROM player_rift_weekly
    WHERE week_key <> ${currentWeek.weekKey} AND reward_settled = false
  `);
  const weekKeys: string[] = (unsettledWeeksRes?.rows ?? [])
    .map((r: any) => String(r.week_key ?? ''))
    .filter(Boolean);

  const settledWeekKeys: string[] = [];
  for (const wk of weekKeys) {
    const topRows = await db
      .select()
      .from(schema.playerRiftWeekly)
      .where(and(eq(schema.playerRiftWeekly.weekKey, wk), eq(schema.playerRiftWeekly.rewardSettled, false)))
      .orderBy(desc(schema.playerRiftWeekly.score), schema.playerRiftWeekly.updatedAt)
      .limit(10);

    const sovereignEndsAt = new Date(now.getTime() + WEEK_MS);
    for (let i = 0; i < topRows.length; i++) {
      const row = topRows[i]!;
      const rank = i + 1;
      const bonusStardust = weeklyRankStardustReward(rank);
      if (Number(row.score ?? 0) <= 0 || bonusStardust <= 0) continue;

      await withPlayerLock(row.playerId, async (tx) => {
        // Re-check inside lock
        const fresh = (await tx
          .select()
          .from(schema.playerRiftWeekly)
          .where(and(eq(schema.playerRiftWeekly.weekKey, wk), eq(schema.playerRiftWeekly.playerId, row.playerId))))[0];
        if (!fresh || fresh.rewardSettled) return;

        await tx
          .insert(schema.playerRiftState)
          .values({ playerId: row.playerId, stardust: bonusStardust, updatedAt: now })
          .onConflictDoUpdate({
            target: schema.playerRiftState.playerId,
            set: { stardust: sql`${schema.playerRiftState.stardust} + ${bonusStardust}`, updatedAt: now },
          });

        if (rank <= 3) {
          await grantSovereignFrameTx(tx, row.playerId, sovereignEndsAt);
        }

        await tx
          .update(schema.playerRiftWeekly)
          .set({ rewardSettled: true, updatedAt: now })
          .where(and(eq(schema.playerRiftWeekly.weekKey, wk), eq(schema.playerRiftWeekly.playerId, row.playerId)));
      });
    }

    // Mark remaining players of that week as settled so we don't re-scan
    await db
      .update(schema.playerRiftWeekly)
      .set({ rewardSettled: true, updatedAt: now })
      .where(and(eq(schema.playerRiftWeekly.weekKey, wk), eq(schema.playerRiftWeekly.rewardSettled, false)));

    settledWeekKeys.push(wk);
  }

  return { settledWeekKeys };
}
