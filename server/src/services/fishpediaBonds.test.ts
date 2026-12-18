import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import {
  evaluateBondsForPlayer,
  resolveBondDefinitionsFromCatalog,
  type BondFishCatalogItem,
} from './fishpediaBonds.js';

function loadSeedCatalog(): BondFishCatalogItem[] {
  const raw = JSON.parse(
    fs.readFileSync(path.resolve(process.cwd(), 'src/seed/content.json'), 'utf8'),
  );
  const biomeMap = new Map<string, string>(raw.biomes.map((b: any) => [b.id, b.name]));
  return raw.fish.map((f: any) => ({
    id: f.id,
    name: f.name,
    biomeId: f.biomeId,
    biomeName: biomeMap.get(f.biomeId) ?? f.biomeId,
    rarity: f.rarity,
    imagePath: f.imagePath ?? '',
  }));
}

describe('fishpediaBonds service', () => {
  it('resolves all 16 thematic bonds with 6 real fish each from seed catalog', () => {
    const catalog = loadSeedCatalog();
    const defs = resolveBondDefinitionsFromCatalog(catalog);
    expect(defs.length).toBe(16);
    for (const def of defs) {
      expect(def.fishes.length).toBe(6);
      expect(def.tier2RequiredPlump).toBe(3);
    }
    // Covers early, mid, high, and reincarnation biomes (b_001..b_017)
    const coveredBiomes = new Set(defs.flatMap((d) => d.fishes.map((f) => f.biomeId)));
    expect(coveredBiomes.has('b_001')).toBe(true);
    expect(coveredBiomes.has('b_009')).toBe(true);
    expect(coveredBiomes.has('b_013')).toBe(true);
    expect(coveredBiomes.has('b_016')).toBe(true);
    expect(coveredBiomes.has('b_017')).toBe(true);
  });

  it('activates Tier 1 upon discovering all fish and doubles bonus at Tier 2 with 3+ plump/trophy records', () => {
    const catalog = loadSeedCatalog();
    const defs = resolveBondDefinitionsFromCatalog(catalog);
    const troutBond = defs.find((d) => d.id === 'stream_trout')!;

    // Partial discovery -> 0 bonus
    const partial = new Set(troutBond.fishes.slice(0, 5).map((f) => f.id));
    const r0 = evaluateBondsForPlayer(defs, partial, new Map());
    expect(r0.summary.xpBonusPct).toBe(0);
    expect(r0.summary.unlockedTier1Count).toBe(0);

    // Full discovery -> Tier 1 (+2% xp)
    const full = new Set(troutBond.fishes.map((f) => f.id));
    const r1 = evaluateBondsForPlayer(defs, full, new Map());
    expect(r1.summary.xpBonusPct).toBe(2);
    expect(r1.summary.unlockedTier1Count).toBe(1);
    expect(r1.summary.unlockedTier2Count).toBe(0);

    // Full discovery + 3 plump/trophy records -> Tier 2 (+4% xp)
    const bests = new Map<string, { tier: string; weightGrams: number }>([
      [troutBond.fishes[0]!.id, { tier: 'plump', weightGrams: 1200 }],
      [troutBond.fishes[1]!.id, { tier: 'trophy', weightGrams: 1800 }],
      [troutBond.fishes[2]!.id, { tier: 'legendary_trophy', weightGrams: 2400 }],
    ]);
    const r2 = evaluateBondsForPlayer(defs, full, bests);
    expect(r2.summary.xpBonusPct).toBe(4);
    expect(r2.summary.unlockedTier1Count).toBe(1);
    expect(r2.summary.unlockedTier2Count).toBe(1);
  });

  it('caps total bonuses reasonably even when all 16 bonds reach Tier 2', () => {
    const catalog = loadSeedCatalog();
    const defs = resolveBondDefinitionsFromCatalog(catalog);
    const allIds = new Set(catalog.map((f) => f.id));
    const allPlump = new Map(catalog.map((f) => [f.id, { tier: 'plump', weightGrams: 1500 }]));
    const maxed = evaluateBondsForPlayer(defs, allIds, allPlump);
    expect(maxed.summary).toEqual({
      xpBonusPct: 16,
      goldBonusPct: 16,
      weightBonusPct: 12,
      treasureBonusPct: 12,
      highRarityBonusPct: 8,
      unlockedTier1Count: 16,
      unlockedTier2Count: 16,
      totalBonds: 16,
    });
  });
});
