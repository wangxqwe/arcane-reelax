import { and, asc, eq, inArray, sql } from 'drizzle-orm';
import { db } from '../db/client.js';
import * as schema from '../db/schema.js';
import { ensureVoidRiftTables, VOID_RIFT_TITLE_DEFS } from './avatarFrames.js';

export interface TitleStyle {
  textColor?: string;
  backgroundColor?: string;
  borderColor?: string;
  borderEffect?: string;
}

export interface CanonicalTitleDef {
  id: string;
  name: string;
  description: string;
  imagePath: string;
  style?: TitleStyle;
  isInternal?: boolean;
  orderIndex: number;
}

export interface FormattedTitle {
  id: string;
  name: string;
  description: string;
  imagePath: string;
  textColor: string | null;
  backgroundColor: string | null;
  borderColor: string | null;
  borderEffect: string | null;
  style?: TitleStyle;
}

export interface PlayerTitleEntry extends FormattedTitle {
  isUnlocked: boolean;
  isEquipped: boolean;
}

const STYLE_TEAL_TEXT: TitleStyle = { textColor: '#2A8790' };
const STYLE_TEAL_BADGE: TitleStyle = { textColor: '#245B62', backgroundColor: '#EAF7F8', borderColor: '#A7D7DA' };
const STYLE_WAVE_TEAL: TitleStyle = { textColor: '#176B73', backgroundColor: '#E6F6F7', borderColor: '#66BBC1', borderEffect: 'wave' };
const STYLE_STARLIGHT: TitleStyle = { textColor: '#3B3B86', backgroundColor: '#F0F0FF', borderColor: '#7774CE', borderEffect: 'starlight' };
const STYLE_WAVE_BLUE: TitleStyle = { textColor: '#355A78', backgroundColor: '#EDF6FC', borderColor: '#78ACCF', borderEffect: 'wave' };
const STYLE_AURORA_VIOLET: TitleStyle = { textColor: '#513777', backgroundColor: '#F4EEFF', borderColor: '#8B6DB8', borderEffect: 'aurora' };

// Issued individually through the special-title inventory. Internal titles
// are unlocked for everyone, so this badge must stay non-internal.
export const GM_TITLE = {
  id: 'gm_tu_huang_di',
  name: '土皇帝',
  description: 'GM 专属 · 普天之下，莫非朕塘。今日免收鱼税。',
  imagePath: '/titles/gm-tuhuangdi.svg',
  isInternal: false,
  orderIndex: 240,
} as const satisfies CanonicalTitleDef;

export const LIGHTHOUSE_TITLE_DEFS: readonly CanonicalTitleDef[] = [
  {
    id: 'lighthouse_keeper',
    name: '守灯人',
    description: '曾为协会灯塔守住一束照亮航线的光。',
    imagePath: '/titles/lighthouse-keeper.svg',
    orderIndex: 201,
  },
  {
    id: 'mist_sea_lantern_bearer',
    name: '雾海提灯者',
    description: '提灯穿过雾海，为后来者留下清晰航迹。',
    imagePath: '/titles/mist-sea-lantern-bearer.svg',
    orderIndex: 202,
  },
  {
    id: 'long_night_navigator',
    name: '长夜领航者',
    description: '在漫长夜色中辨认潮向与归途。',
    imagePath: '/titles/long-night-navigator.svg',
    orderIndex: 203,
  },
  {
    id: 'undying_beacon',
    name: '不灭航标',
    description: '长夜会过去，而这束航标从未熄灭。',
    imagePath: '/titles/undying-beacon.svg',
    orderIndex: 204,
  },
];

export const WORLD_BOSS_TITLE_DEFS: readonly (CanonicalTitleDef & { bossId: string; requiredItemIds: readonly string[] })[] = [
  {
    bossId: 'sereia',
    id: 'sereia_tidebreaker',
    name: '绯潮君临',
    description: '完整登记美人鱼女王瑟芮雅的八件遗珍，获授绯潮王庭的无上冠冕。',
    imagePath: '/titles/world-boss-sereia.svg',
    style: { textColor: '#7A1C38', backgroundColor: '#FFF1F5', borderColor: '#E16C8F', borderEffect: 'wave' },
    orderIndex: 211,
    requiredItemIds: Array.from({ length: 8 }, (_, idx) => `world_boss_sereia_${String(idx + 1).padStart(2, '0')}`),
  },
  {
    bossId: 'junhai',
    id: 'junhai_scholar',
    name: '铁脊镇渊',
    description: '完整登记铁脊鳄皇钧海的八件遗珍，让铁脊皇威为你镇守深渊。',
    imagePath: '/titles/world-boss-junhai.svg',
    style: { textColor: '#355A78', backgroundColor: '#EDF6FC', borderColor: '#78ACCF', borderEffect: 'wave' },
    orderIndex: 212,
    requiredItemIds: Array.from({ length: 8 }, (_, idx) => `world_boss_junhai_${String(idx + 1).padStart(2, '0')}`),
  },
  {
    bossId: 'miguang',
    id: 'miguang_stargazer',
    name: '镜海万象',
    description: '完整登记镜海蜇姬弥光的八件遗珍，于万千倒影中执掌唯一真星。',
    imagePath: '/titles/world-boss-miguang.svg',
    style: { textColor: '#4E317A', backgroundColor: '#F5F0FF', borderColor: '#A983E6', borderEffect: 'wave' },
    orderIndex: 213,
    requiredItemIds: Array.from({ length: 8 }, (_, idx) => `world_boss_miguang_${String(idx + 1).padStart(2, '0')}`),
  },
  {
    bossId: 'wumo',
    id: 'wumo_watchkeeper',
    name: '北冥垂天',
    description: '完整登记垂天之影鲲的八件遗珍，与远古巨影一同巡游天海。',
    imagePath: '/titles/world-boss-wumo.svg',
    style: { textColor: '#1E4A5C', backgroundColor: '#ECF8FC', borderColor: '#5DA6C2', borderEffect: 'wave' },
    orderIndex: 214,
    requiredItemIds: Array.from({ length: 8 }, (_, idx) => `world_boss_wumo_${String(idx + 1).padStart(2, '0')}`),
  },
];

export const CHRISTMAS_TITLE_DEFS: readonly CanonicalTitleDef[] = [
  {
    id: 'winter_giftbearer',
    name: '冬夜赠礼人',
    description: '参与 2026 圣诞冬潮祭全服共筑星辉圣诞树五阶或雪屋商店兑换解锁。',
    imagePath: '',
    style: { textColor: '#FDE68A', backgroundColor: '#143B2B', borderColor: '#34D399', borderEffect: 'shimmer' },
    orderIndex: 231,
  },
  {
    id: 'aurora_christmas_star',
    name: '极光圣诞之星',
    description: '在 2026 圣诞冬潮祭中集齐全部 6 种圣诞限定鱼或雪屋商店兑换解锁。',
    imagePath: '',
    style: { textColor: '#E0F2FE', backgroundColor: '#172554', borderColor: '#38BDF8', borderEffect: 'aurora' },
    orderIndex: 232,
  },
  {
    id: 'winter_guardian', name: '圣诞守护者', imagePath: '',
    description: '在 2026 圣诞冬潮祭累计装点 5,000 枚铃铛。',
    style: { textColor: '#FFE79C', backgroundColor: '#154838', borderColor: '#FFBC57', borderEffect: 'shimmer' },
    orderIndex: 233,
  },
  {
    id: 'polar_wisher', name: '极夜许愿者', imagePath: '',
    description: '在 2026 圣诞冬潮祭累计极光许愿 60 次。',
    style: { textColor: '#DBFAFF', backgroundColor: '#302764', borderColor: '#95E7F5', borderEffect: 'aurora' },
    orderIndex: 234,
  },
];

export const WEEKLY_SHOP_TITLE_DEFS: readonly CanonicalTitleDef[] = [
  {
    id: 'weekly_shop_cloud_tide_roamer',
    name: '云汐漫游者',
    description: '愿每一次出发都有潮声相伴。',
    imagePath: '',
    style: { textColor: '#0B5E68', backgroundColor: '#E1F7F5', borderColor: '#49B4BE', borderEffect: 'tournament-tide' },
    orderIndex: 221,
  },
  {
    id: 'weekly_shop_deep_blue_dreamer',
    name: '深蓝异想家',
    description: '在无人抵达的水色里继续想象。',
    imagePath: '',
    style: { textColor: '#F1F7FF', backgroundColor: '#24336E', borderColor: '#74A7FF', borderEffect: 'tournament-prism' },
    orderIndex: 222,
  },
  {
    id: 'weekly_shop_stellar_guide',
    name: '星海引路人',
    description: '以星光标记远方，以潮汐校准归途。',
    imagePath: '',
    style: { textColor: '#F6EEFF', backgroundColor: '#211747', borderColor: '#B48AFF', borderEffect: 'tournament-stellar' },
    orderIndex: 223,
  },
  {
    id: 'weekly_shop_all_tides_sovereign',
    name: '万象潮主',
    description: '万千潮汐在此交汇，唯此名回应星海。',
    imagePath: '',
    style: { textColor: '#FFE8A3', backgroundColor: '#2E1D32', borderColor: '#F0BA4D', borderEffect: 'tournament-sovereign' },
    orderIndex: 224,
  },
];

const NAMED_TITLE_VISUALS: Record<string, { imagePath?: string; style?: TitleStyle }> = {
  [GM_TITLE.id]: { imagePath: GM_TITLE.imagePath },
  cyber_shareholder: { imagePath: '/titles/cyber-shareholder.svg' },
  add_chicken_leg_title: { imagePath: '/titles/add-chicken-leg.svg' },
  angel_investor: { imagePath: '/titles/angel-investor.svg' },
  worldline_maintainer_title: { imagePath: '/titles/worldline-maintainer.svg' },
  chief_power_officer: { imagePath: '/titles/chief-power-officer.svg' },
  lucky_emperors_wish_title: { imagePath: '/titles/lucky-emperors-wish.svg' },
  pioneer_glory: { imagePath: '/titles/pioneer-glory.svg' },
  first_cast_title: { style: STYLE_TEAL_TEXT },
  hundred_cast_title: { style: STYLE_TEAL_BADGE },
  ten_thousand_tides: { style: STYLE_WAVE_TEAL },
  hundred_thousand_tides: { style: STYLE_STARLIGHT },
  million_tides: { style: { textColor: '#68410B', backgroundColor: '#FFF4D3', borderColor: '#D99B25', borderEffect: 'aurora' } },
  brook_naturalist: { style: STYLE_TEAL_TEXT },
  five_waters_curator: { style: STYLE_TEAL_BADGE },
  arcane_witness: { style: { textColor: '#513777', backgroundColor: '#F4EEFF', borderColor: '#8B6DB8', borderEffect: 'shimmer' } },
  master_tacklewright: { style: { textColor: '#775515', backgroundColor: '#FFF5DC', borderColor: '#E4A52E' } },
  tide_trader: { style: { textColor: '#9A6320' } },
  seven_day_angler: { style: STYLE_TEAL_TEXT },
  monthside_regular: { style: STYLE_TEAL_BADGE },
  hundred_day_companion: { style: { textColor: '#2D6846', backgroundColor: '#EDF8EF', borderColor: '#68AF78', borderEffect: 'shimmer' } },
  four_season_angler: { style: { textColor: '#2D6846', backgroundColor: '#EDF8EF', borderColor: '#68AF78', borderEffect: 'wave' } },
  thousand_day_companion: { style: { textColor: '#4B428B', backgroundColor: '#F2F0FF', borderColor: '#8277CB', borderEffect: 'starlight' } },
  personal_tournament_veteran: { style: { textColor: '#8B4B13', backgroundColor: '#FFF1DF', borderColor: '#DA8D35', borderEffect: 'shimmer' } },
  guild_tournament_veteran: { style: { textColor: '#1D6076', backgroundColor: '#EAF6FA', borderColor: '#55A6C1', borderEffect: 'shimmer' } },
  supreme_bait_master: { style: { textColor: '#6F3A78', backgroundColor: '#F9ECFA', borderColor: '#B46CB8', borderEffect: 'starlight' } },
  arcane_surge_resonance: { style: STYLE_WAVE_BLUE },
  lighthouse_keeper: { imagePath: '/titles/lighthouse-keeper.svg' },
  mist_sea_lantern_bearer: { imagePath: '/titles/mist-sea-lantern-bearer.svg' },
  long_night_navigator: { imagePath: '/titles/long-night-navigator.svg' },
  undying_beacon: { imagePath: '/titles/undying-beacon.svg' },
  sereia_tidebreaker: { imagePath: '/titles/world-boss-sereia.svg', style: WORLD_BOSS_TITLE_DEFS[0]!.style },
  junhai_scholar: { imagePath: '/titles/world-boss-junhai.svg', style: WORLD_BOSS_TITLE_DEFS[1]!.style },
  miguang_stargazer: { imagePath: '/titles/world-boss-miguang.svg', style: WORLD_BOSS_TITLE_DEFS[2]!.style },
  wumo_watchkeeper: { imagePath: '/titles/world-boss-wumo.svg', style: WORLD_BOSS_TITLE_DEFS[3]!.style },
  weekly_shop_cloud_tide_roamer: { style: WEEKLY_SHOP_TITLE_DEFS[0]!.style },
  weekly_shop_deep_blue_dreamer: { style: WEEKLY_SHOP_TITLE_DEFS[1]!.style },
  weekly_shop_stellar_guide: { style: WEEKLY_SHOP_TITLE_DEFS[2]!.style },
  weekly_shop_all_tides_sovereign: { style: WEEKLY_SHOP_TITLE_DEFS[3]!.style },
  winter_giftbearer: { style: CHRISTMAS_TITLE_DEFS[0]!.style },
  winter_guardian: { style: CHRISTMAS_TITLE_DEFS[2]!.style },
  polar_wisher: { style: CHRISTMAS_TITLE_DEFS[3]!.style },
  aurora_christmas_star: { style: CHRISTMAS_TITLE_DEFS[1]!.style },
  rift_wanderer: {
    style: {
      textColor: VOID_RIFT_TITLE_DEFS[0].textColor,
      backgroundColor: VOID_RIFT_TITLE_DEFS[0].backgroundColor,
      borderColor: VOID_RIFT_TITLE_DEFS[0].borderColor,
      borderEffect: VOID_RIFT_TITLE_DEFS[0].borderEffect,
    },
  },
  rift_sovereign_title: {
    style: {
      textColor: VOID_RIFT_TITLE_DEFS[1].textColor,
      backgroundColor: VOID_RIFT_TITLE_DEFS[1].backgroundColor,
      borderColor: VOID_RIFT_TITLE_DEFS[1].borderColor,
      borderEffect: VOID_RIFT_TITLE_DEFS[1].borderEffect,
    },
  },
  phantom_glimpse: {
    style: { textColor: '#bae6fd', backgroundColor: '#0c4a6e', borderColor: '#38bdf8', borderEffect: 'starlight' },
  },
  four_hue_seeker: {
    style: { textColor: '#f5d0fe', backgroundColor: '#4a044e', borderColor: '#e879f9', borderEffect: 'wave' },
  },
  myriad_variants_chronicle: {
    style: { textColor: '#fef08a', backgroundColor: '#1e1b4b', borderColor: '#f59e0b', borderEffect: 'aurora' },
  },
  four_hue_grand_slam: {
    style: { textColor: '#fef3c7', backgroundColor: '#312e81', borderColor: '#38bdf8', borderEffect: 'aurora' },
  },
  prismatic_scales_sovereign: {
    style: { textColor: '#fef08a', backgroundColor: '#3b0764', borderColor: '#f59e0b', borderEffect: 'aurora' },
  },
  aquarium_curator: {
    style: { textColor: '#cffafe', backgroundColor: '#0f3d56', borderColor: '#22d3ee', borderEffect: 'wave' },
  },
  aquarium_sovereign: {
    style: { textColor: '#fef08a', backgroundColor: '#0c2d48', borderColor: '#38bdf8', borderEffect: 'aurora' },
  },
};

export function resolveCanonicalTitleVisual(titleId: string): { imagePath?: string; style?: TitleStyle } {
  const named = NAMED_TITLE_VISUALS[titleId];
  if (named) return named;

  let m = titleId.match(/^biome_b_\d+_casts_(10000|100000)_title$/);
  if (m) return { style: m[1] === '10000' ? STYLE_WAVE_TEAL : STYLE_STARLIGHT };

  m = titleId.match(/^weather_\w+_casts_(10000|100000)_title$/);
  if (m) return { style: m[1] === '10000' ? STYLE_WAVE_BLUE : STYLE_AURORA_VIOLET };

  m = titleId.match(/^bait_\w+_casts_(100|1000|10000|100000)_title$/);
  if (m) {
    if (m[1] === '100') return { style: STYLE_TEAL_TEXT };
    if (m[1] === '1000') return { style: STYLE_TEAL_BADGE };
    if (m[1] === '10000') return { style: STYLE_WAVE_TEAL };
    return { style: STYLE_STARLIGHT };
  }

  m = titleId.match(/^biome_b_\d+_collection_(10|33|66)_title$/);
  if (m) {
    if (m[1] === '10') return { style: STYLE_TEAL_TEXT };
    if (m[1] === '33') return { style: STYLE_TEAL_BADGE };
    return { style: STYLE_WAVE_TEAL };
  }

  m = titleId.match(/^(?:personal|guild)_tournaments_(1|10|50)_title$/);
  if (m) {
    if (m[1] === '1') return { style: STYLE_TEAL_TEXT };
    if (m[1] === '10') return { style: STYLE_TEAL_BADGE };
    return { style: STYLE_WAVE_TEAL };
  }

  return {};
}

export function resolveUnlockedWorldBossTitleIds(registeredIds: Iterable<string>): string[] {
  const registeredSet = new Set(registeredIds);
  const unlocked: string[] = [];
  for (const def of WORLD_BOSS_TITLE_DEFS) {
    if (def.requiredItemIds.every((itemId) => registeredSet.has(itemId))) {
      unlocked.push(def.id);
    }
  }
  return unlocked;
}

const VALID_BORDER_EFFECTS = new Set([
  'aurora',
  'shimmer',
  'starlight',
  'wave',
  'tournament-tide',
  'tournament-prism',
  'tournament-stellar',
  'tournament-sovereign',
]);

export function formatTitlePublic(
  row: Pick<
    typeof schema.titles.$inferSelect,
    'id' | 'name' | 'description' | 'imagePath' | 'textColor' | 'backgroundColor' | 'borderColor' | 'borderEffect'
  >,
): FormattedTitle {
  const canonical = resolveCanonicalTitleVisual(row.id);
  const imagePath = row.imagePath && row.imagePath.trim().length > 0 ? row.imagePath : (canonical.imagePath ?? '');
  const textColor = row.textColor ?? canonical.style?.textColor ?? null;
  const backgroundColor = row.backgroundColor ?? canonical.style?.backgroundColor ?? null;
  const borderColor = row.borderColor ?? canonical.style?.borderColor ?? null;
  const rawEffect = row.borderEffect && VALID_BORDER_EFFECTS.has(row.borderEffect)
    ? row.borderEffect
    : (canonical.style?.borderEffect ?? null);

  const styleObj: TitleStyle = {};
  if (textColor) styleObj.textColor = textColor;
  if (backgroundColor) styleObj.backgroundColor = backgroundColor;
  if (borderColor) styleObj.borderColor = borderColor;
  if (rawEffect) styleObj.borderEffect = rawEffect;

  return {
    id: row.id,
    name: row.name,
    description: row.description,
    imagePath,
    textColor,
    backgroundColor,
    borderColor,
    borderEffect: rawEffect,
    ...(Object.keys(styleObj).length > 0 ? { style: styleObj } : {}),
  };
}

export const PHANTOM_TIDE_CANONICAL_TITLES: readonly CanonicalTitleDef[] = [
  {
    id: 'phantom_glimpse',
    name: '初窥幻潮',
    description: '异色博物志累计点亮 15 条生态变异条目后解锁。',
    imagePath: '',
    style: { textColor: '#bae6fd', backgroundColor: '#0c4a6e', borderColor: '#38bdf8', borderEffect: 'starlight' },
    isInternal: false,
    orderIndex: 930,
  },
  {
    id: 'four_hue_seeker',
    name: '四色寻潮者',
    description: '异色博物志累计点亮 180 条生态变异条目后解锁。',
    imagePath: '',
    style: { textColor: '#f5d0fe', backgroundColor: '#4a044e', borderColor: '#e879f9', borderEffect: 'wave' },
    isInternal: false,
    orderIndex: 935,
  },
  {
    id: 'myriad_variants_chronicle',
    name: '万潮异色录',
    description: '异色博物志累计点亮 500 条生态变异条目后解锁，见证四色幻潮之极境。',
    imagePath: '',
    style: { textColor: '#fef08a', backgroundColor: '#1e1b4b', borderColor: '#f59e0b', borderEffect: 'aurora' },
    isInternal: false,
    orderIndex: 940,
  },
  {
    id: 'four_hue_grand_slam',
    name: '四色大满贯',
    description: '异色图鉴累计达成 10 种鱼类四色大满贯（单鱼集齐星辉、琉璃、古潮、蚀影）后解锁。',
    imagePath: '',
    style: { textColor: '#fef3c7', backgroundColor: '#312e81', borderColor: '#38bdf8', borderEffect: 'aurora' },
    isInternal: false,
    orderIndex: 942,
  },
  {
    id: 'prismatic_scales_sovereign',
    name: '幻彩万鳞尊',
    description: '异色图鉴累计达成 60 种鱼类四色大满贯后解锁，执掌四色幻彩冠冕之极境。',
    imagePath: '',
    style: { textColor: '#fef08a', backgroundColor: '#3b0764', borderColor: '#f59e0b', borderEffect: 'aurora' },
    isInternal: false,
    orderIndex: 944,
  },
];

export const AQUARIUM_CANONICAL_TITLES: readonly CanonicalTitleDef[] = [
  {
    id: 'aquarium_curator',
    name: '星海馆长',
    description: '奥术水族馆全馆生态灵韵分达到 5,000 分并领取馆藏里程碑后解锁。',
    imagePath: '',
    style: { textColor: '#cffafe', backgroundColor: '#0f3d56', borderColor: '#22d3ee', borderEffect: 'wave' },
    isInternal: false,
    orderIndex: 950,
  },
  {
    id: 'aquarium_sovereign',
    name: '万海秘境之主',
    description: '奥术水族馆全馆生态灵韵分达到 30,000 分并领取终极里程碑后解锁，执掌万海生态奇观。',
    imagePath: '',
    style: { textColor: '#fef08a', backgroundColor: '#0c2d48', borderColor: '#38bdf8', borderEffect: 'aurora' },
    isInternal: false,
    orderIndex: 960,
  },
];

export const ALL_SPECIAL_CANONICAL_TITLES: readonly CanonicalTitleDef[] = [
  GM_TITLE,
  ...LIGHTHOUSE_TITLE_DEFS,
  ...WORLD_BOSS_TITLE_DEFS,
  ...WEEKLY_SHOP_TITLE_DEFS,
  ...CHRISTMAS_TITLE_DEFS,
  ...PHANTOM_TIDE_CANONICAL_TITLES,
  ...AQUARIUM_CANONICAL_TITLES,
  ...VOID_RIFT_TITLE_DEFS.map((t) => ({
    id: t.id,
    name: t.name,
    description: t.description,
    imagePath: t.imagePath,
    style: {
      textColor: t.textColor,
      backgroundColor: t.backgroundColor,
      borderColor: t.borderColor,
      borderEffect: t.borderEffect,
    },
    isInternal: t.isInternal,
    orderIndex: t.orderIndex,
  })),
];

let canonicalTitlesEnsuredPromise: Promise<void> | null = null;

export async function ensureCanonicalTitles(): Promise<void> {
  if (!canonicalTitlesEnsuredPromise) {
    canonicalTitlesEnsuredPromise = (async () => {
      await ensureVoidRiftTables();

      // Check border_effect column max length so inserts/updates never fail even if 0025 migration is pending
      let borderEffectMaxLen = 16;
      try {
        const lenRes = await db.execute(sql`
          SELECT character_maximum_length
          FROM information_schema.columns
          WHERE table_schema = 'public' AND table_name = 'titles' AND column_name = 'border_effect'
        `);
        const maxLen = Number((lenRes as any)?.rows?.[0]?.character_maximum_length ?? 16);
        if (Number.isFinite(maxLen) && maxLen > 0) borderEffectMaxLen = maxLen;
      } catch {
        borderEffectMaxLen = 16;
      }
      const safeEffect = (eff?: string | null) =>
        eff && eff.length <= borderEffectMaxLen ? eff : null;

      // 1. Upsert all non-achievement canonical titles (lighthouse, world boss, weekly shop, void rift)
      for (const def of ALL_SPECIAL_CANONICAL_TITLES) {
        const eff = safeEffect(def.style?.borderEffect ?? null);
        await db.insert(schema.titles).values({
          id: def.id,
          name: def.name,
          description: def.description,
          imagePath: def.imagePath,
          textColor: def.style?.textColor ?? null,
          backgroundColor: def.style?.backgroundColor ?? null,
          borderColor: def.style?.borderColor ?? null,
          borderEffect: eff,
          isInternal: def.isInternal ?? false,
          orderIndex: def.orderIndex,
        }).onConflictDoUpdate({
          target: schema.titles.id,
          set: {
            imagePath: def.imagePath,
            textColor: def.style?.textColor ?? null,
            backgroundColor: def.style?.backgroundColor ?? null,
            borderColor: def.style?.borderColor ?? null,
            borderEffect: eff,
            orderIndex: def.orderIndex,
          },
        });
      }

      // 2. Backfill missing imagePath / styles on existing titles (e.g. seeded achievement titles)
      const existing = await db.select().from(schema.titles);
      for (const row of existing) {
        const visual = resolveCanonicalTitleVisual(row.id);
        const nextImg = row.imagePath && row.imagePath.trim().length > 0 ? row.imagePath : (visual.imagePath ?? '');
        const nextText = row.textColor ?? visual.style?.textColor ?? null;
        const nextBg = row.backgroundColor ?? visual.style?.backgroundColor ?? null;
        const nextBorder = row.borderColor ?? visual.style?.borderColor ?? null;
        const rawEff = row.borderEffect && VALID_BORDER_EFFECTS.has(row.borderEffect)
          ? row.borderEffect
          : (visual.style?.borderEffect ?? null);
        const nextEff = safeEffect(rawEff);

        if (
          nextImg !== row.imagePath ||
          nextText !== row.textColor ||
          nextBg !== row.backgroundColor ||
          nextBorder !== row.borderColor ||
          nextEff !== row.borderEffect
        ) {
          await db.update(schema.titles).set({
            imagePath: nextImg,
            textColor: nextText,
            backgroundColor: nextBg,
            borderColor: nextBorder,
            borderEffect: nextEff,
          }).where(eq(schema.titles.id, row.id));
        }
      }
    })().catch((err) => {
      canonicalTitlesEnsuredPromise = null;
      throw err;
    });
  }
  return canonicalTitlesEnsuredPromise;
}

export async function loadOwnedLighthouseAndShopTitleIds(playerId: string, conn: Pick<typeof db, 'select'> = db): Promise<string[]> {
  const [settingRows, drawRows] = await Promise.all([
    conn.select().from(schema.globalSettings).where(eq(schema.globalSettings.key, `player-lighthouse-titles:${playerId}`)),
    conn.select({ rewardId: schema.lighthouseLotteryDraws.rewardId })
      .from(schema.lighthouseLotteryDraws)
      .where(and(
        eq(schema.lighthouseLotteryDraws.playerId, playerId),
        eq(schema.lighthouseLotteryDraws.rewardType, 'title'),
      )),
  ]);
  const ids = new Set<string>();
  if (Array.isArray(settingRows[0]?.value)) {
    for (const item of settingRows[0].value) {
      if (typeof item === 'string' && item.trim().length > 0) ids.add(item);
    }
  }
  for (const row of drawRows) {
    if (typeof row.rewardId === 'string' && row.rewardId.trim().length > 0) {
      ids.add(row.rewardId);
    }
  }
  return [...ids];
}

export async function grantPlayerSpecialTitleTx(tx: any, playerId: string, titleId: string): Promise<void> {
  await ensureCanonicalTitles();
  const key = `player-lighthouse-titles:${playerId}`;
  const row = (await tx.select().from(schema.globalSettings).where(eq(schema.globalSettings.key, key)))[0];
  const prev = Array.isArray(row?.value)
    ? row.value.filter((item: unknown): item is string => typeof item === 'string' && item.trim().length > 0)
    : [];
  const next = [...new Set([...prev, titleId])];
  await tx.insert(schema.globalSettings)
    .values({ key, value: next })
    .onConflictDoUpdate({ target: schema.globalSettings.key, set: { value: next, updatedAt: new Date() } });
}

export async function getPlayerTitlesState(playerId: string, conn: Pick<typeof db, 'select'> = db) {
  await ensureCanonicalTitles();
  const [achievements, titles, playerAch, playerRows, ownedSpecialIds, wbCollectionRows, riftFishRows] = await Promise.all([
    conn.select().from(schema.achievementDefinitions),
    conn.select().from(schema.titles).orderBy(asc(schema.titles.orderIndex), asc(schema.titles.id)),
    conn.select().from(schema.playerAchievements).where(eq(schema.playerAchievements.playerId, playerId)),
    conn.select({ equippedTitleId: schema.players.equippedTitleId }).from(schema.players).where(eq(schema.players.id, playerId)),
    loadOwnedLighthouseAndShopTitleIds(playerId, conn),
    conn.select().from(schema.globalSettings).where(eq(schema.globalSettings.key, `wb-collections:${playerId}`)),
    conn.select({ fishId: schema.playerRiftFish.fishId, totalCaught: schema.playerRiftFish.totalCaught })
      .from(schema.playerRiftFish)
      .where(eq(schema.playerRiftFish.playerId, playerId)),
  ]);

  const achMap = new Map(playerAch.map((a) => [a.achievementId, a]));
  const unlocked = new Set<string>();

  // 1. Achievement titles
  for (const achievement of achievements) {
    if (achievement.titleId && achMap.get(achievement.id)?.status === 'claimed') {
      unlocked.add(achievement.titleId);
    }
  }

  // 2. Lighthouse lottery + weekly tournament shop titles (merged with historical draws)
  for (const id of ownedSpecialIds) {
    unlocked.add(id);
  }

  // 3. World Boss collectible set titles (8/8 registered)
  const wbRegistered = Array.isArray(wbCollectionRows[0]?.value)
    ? (wbCollectionRows[0]!.value as unknown[]).filter((x): x is string => typeof x === 'string')
    : [];
  for (const wbTitleId of resolveUnlockedWorldBossTitleIds(wbRegistered)) {
    unlocked.add(wbTitleId);
  }

  // 4. Void Rift fishpedia resonance titles
  const riftDiscoveredCount = riftFishRows.filter((r) => Number(r.totalCaught ?? 0) > 0).length;
  if (riftDiscoveredCount >= 12) unlocked.add('rift_wanderer');
  if (riftDiscoveredCount >= 21) unlocked.add('rift_sovereign_title');

  const equippedTitleId = playerRows[0]?.equippedTitleId ?? null;
  // Keep the GM badge out of other players' collections and equip choices.
  const visibleTitles = ownedSpecialIds.includes(GM_TITLE.id)
    ? titles
    : titles.filter(row => row.id !== GM_TITLE.id);
  const formattedList: PlayerTitleEntry[] = visibleTitles.map((row) => {
    const formatted = formatTitlePublic(row);
    return {
      ...formatted,
      isUnlocked: unlocked.has(row.id) || row.isInternal,
      isEquipped: equippedTitleId === row.id,
    };
  });

  const equippedRow = equippedTitleId ? visibleTitles.find((t) => t.id === equippedTitleId) ?? null : null;

  return {
    titles: formattedList,
    equippedTitle: equippedRow ? formatTitlePublic(equippedRow) : null,
    serverTime: new Date().toISOString(),
  };
}

export async function loadEquippedTitleMap(playerIds?: string[]): Promise<Map<string, FormattedTitle>> {
  await ensureCanonicalTitles();
  if (playerIds && playerIds.length === 0) return new Map();
  const [titleRows, playerRows] = await Promise.all([
    db.select().from(schema.titles),
    playerIds
      ? db.select({ id: schema.players.id, equippedTitleId: schema.players.equippedTitleId })
          .from(schema.players)
          .where(inArray(schema.players.id, playerIds))
      : db.select({ id: schema.players.id, equippedTitleId: schema.players.equippedTitleId })
          .from(schema.players),
  ]);
  const titleMap = new Map(titleRows.map((t) => [t.id, formatTitlePublic(t)]));
  const out = new Map<string, FormattedTitle>();
  for (const p of playerRows) {
    if (p.equippedTitleId) {
      const formatted = titleMap.get(p.equippedTitleId);
      if (formatted) out.set(p.id, formatted);
    }
  }
  return out;
}
