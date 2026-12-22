import { describe, expect, it } from 'vitest';
import {
  ALL_SPECIAL_CANONICAL_TITLES,
  formatTitlePublic,
  GM_TITLE,
  LIGHTHOUSE_TITLE_DEFS,
  resolveCanonicalTitleVisual,
  resolveUnlockedWorldBossTitleIds,
  WEEKLY_SHOP_TITLE_DEFS,
  WORLD_BOSS_TITLE_DEFS,
} from './titles.js';

describe('titles canonical metadata & formatting', () => {
  it('registers a grant-only GM badge and resolves its artwork for public profiles', () => {
    expect(ALL_SPECIAL_CANONICAL_TITLES.filter(t => t.id === GM_TITLE.id)).toEqual([GM_TITLE]);
    expect(GM_TITLE.isInternal).toBe(false);
    const badge = formatTitlePublic({
      ...GM_TITLE, imagePath: '', textColor: null, backgroundColor: null, borderColor: null, borderEffect: null,
    });
    expect(badge.name).toBe('土皇帝');
    expect(badge.imagePath).toBe('/titles/gm-tuhuangdi.svg');
  });

  it('registers all lighthouse, world boss, weekly shop, and void rift titles', () => {
    const ids = new Set(ALL_SPECIAL_CANONICAL_TITLES.map((t) => t.id));
    for (const def of LIGHTHOUSE_TITLE_DEFS) {
      expect(ids.has(def.id)).toBe(true);
      expect(def.imagePath).toMatch(/^\/titles\/.+\.svg$/);
    }
    for (const def of WORLD_BOSS_TITLE_DEFS) {
      expect(ids.has(def.id)).toBe(true);
      expect(def.imagePath).toMatch(/^\/titles\/world-boss-.+\.svg$/);
      expect(def.requiredItemIds).toHaveLength(8);
    }
    for (const def of WEEKLY_SHOP_TITLE_DEFS) {
      expect(ids.has(def.id)).toBe(true);
      expect(def.style?.borderEffect).toMatch(/^tournament-(tide|prism|stellar|sovereign)$/);
    }
    expect(ids.has('rift_wanderer')).toBe(true);
    expect(ids.has('rift_sovereign_title')).toBe(true);
  });

  it('unlocks world boss titles only when all 8 collectibles for that boss are registered', () => {
    const partialSereia = Array.from({ length: 7 }, (_, i) => `world_boss_sereia_0${i + 1}`);
    expect(resolveUnlockedWorldBossTitleIds(partialSereia)).toEqual([]);

    const fullSereia = [...partialSereia, 'world_boss_sereia_08'];
    expect(resolveUnlockedWorldBossTitleIds(fullSereia)).toEqual(['sereia_tidebreaker']);

    const fullWumo = Array.from({ length: 8 }, (_, i) => `world_boss_wumo_0${i + 1}`);
    expect(resolveUnlockedWorldBossTitleIds([...fullSereia, ...fullWumo])).toEqual([
      'sereia_tidebreaker',
      'wumo_watchkeeper',
    ]);
  });

  it('backfills missing style/imagePath and normalizes invalid borderEffect in formatTitlePublic', () => {
    const weeklyFormatted = formatTitlePublic({
      id: 'weekly_shop_deep_blue_dreamer',
      name: '深蓝异想家',
      description: 'desc',
      imagePath: '',
      textColor: '#F1F7FF',
      backgroundColor: '#24336E',
      borderColor: '#74A7FF',
      borderEffect: 'tournament-abyss',
    });
    expect(weeklyFormatted.style?.borderEffect).toBe('tournament-prism');

    const riftFormatted = formatTitlePublic({
      id: 'rift_sovereign_title',
      name: '虚空潮汐主宰',
      description: 'desc',
      imagePath: '',
      textColor: null,
      backgroundColor: null,
      borderColor: null,
      borderEffect: 'rainbow',
    });
    expect(riftFormatted.style?.borderEffect).toBe('aurora');
    expect(riftFormatted.style?.textColor).toBe('#fef08a');

    const lighthouseFormatted = formatTitlePublic({
      id: 'lighthouse_keeper',
      name: '守灯人',
      description: 'desc',
      imagePath: '',
      textColor: null,
      backgroundColor: null,
      borderColor: null,
      borderEffect: null,
    });
    expect(lighthouseFormatted.imagePath).toBe('/titles/lighthouse-keeper.svg');
  });

  it('resolves pattern-based achievement title visuals accurately', () => {
    expect(resolveCanonicalTitleVisual('biome_b_016_casts_10000_title').style?.borderEffect).toBe('wave');
    expect(resolveCanonicalTitleVisual('biome_b_016_casts_100000_title').style?.borderEffect).toBe('starlight');
    expect(resolveCanonicalTitleVisual('weather_tempest_casts_100000_title').style?.borderEffect).toBe('aurora');
    expect(resolveCanonicalTitleVisual('bait_high_casts_100000_title').style?.borderEffect).toBe('starlight');
    expect(resolveCanonicalTitleVisual('biome_b_005_collection_66_title').style?.borderEffect).toBe('wave');
    expect(resolveCanonicalTitleVisual('personal_tournaments_50_title').style?.borderEffect).toBe('wave');
  });
});
