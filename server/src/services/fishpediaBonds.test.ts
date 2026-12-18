import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import {
  evaluateBondsForPlayer,
  requiredCatchesForRarity,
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
  it('resolves all 16 thematic bonds with 8 real high-rarity fish each from seed catalog', () => {
    const catalog = loadSeedCatalog();
    const defs = resolveBondDefinitionsFromCatalog(catalog);
    expect(defs.length).toBe(16);
    for (const def of defs) {
      expect(def.fishes.length).toBe(8);
      expect(def.tier2RequiredTrophies).toBe(4);
    }
    // Dragon lineage consists solely of arcane dragons across 8 biomes
    const dragon = defs.find((d) => d.id === 'dragon_lineage')!;
    expect(dragon.fishes.every((f) => f.rarity === 'arcane')).toBe(true);
    // Chrono stars covers b_014..b_017 exotic + arcane
    const chrono = defs.find((d) => d.id === 'chrono_stars')!;
    expect(chrono.fishes.every((f) => f.rarity === 'exotic' || f.rarity === 'arcane')).toBe(true);
  });

  it('requires per-rarity catch counts for Tier 1 and 4+ trophy/legendary_trophy records (not plump) for Tier 2', () => {
    const catalog = loadSeedCatalog();
    const defs = resolveBondDefinitionsFromCatalog(catalog);
    const troutBond = defs.find((d) => d.id === 'stream_trout')!;

    // Catching just 1 of each fish is NOT enough for Tier 1
    const oneEach = new Map(troutBond.fishes.map((f) => [f.id, 1]));
    const rSingle = evaluateBondsForPlayer(defs, oneEach, new Map());
    expect(rSingle.summary.xpBonusPct).toBe(0);
    expect(rSingle.summary.unlockedTier1Count).toBe(0);

    // Meeting required catch counts for all 8 unlocks Tier 1 (+1.5% xp)
    const fullCounts = new Map(troutBond.fishes.map((f) => [f.id, requiredCatchesForRarity(f.rarity)]));
    const r1 = evaluateBondsForPlayer(defs, fullCounts, new Map());
    expect(r1.summary.xpBonusPct).toBe(1.5);
    expect(r1.summary.unlockedTier1Count).toBe(1);
    expect(r1.summary.unlockedTier2Count).toBe(0);

    // 4 'plump' records do NOT unlock Tier 2 anymore
    const plumpOnly = new Map(troutBond.fishes.slice(0, 4).map((f) => [f.id, { tier: 'plump', weightGrams: 1200 }]));
    const rPlump = evaluateBondsForPlayer(defs, fullCounts, plumpOnly);
    expect(rPlump.summary.unlockedTier2Count).toBe(0);
    expect(rPlump.summary.xpBonusPct).toBe(1.5);

    // 4 'trophy' / 'legendary_trophy' records unlock Tier 2 (+3% xp)
    const trophies = new Map<string, { tier: string; weightGrams: number }>([
      [troutBond.fishes[0]!.id, { tier: 'trophy', weightGrams: 1800 }],
      [troutBond.fishes[1]!.id, { tier: 'trophy', weightGrams: 1900 }],
      [troutBond.fishes[2]!.id, { tier: 'legendary_trophy', weightGrams: 2400 }],
      [troutBond.fishes[3]!.id, { tier: 'legendary_trophy', weightGrams: 2600 }],
    ]);
    const r2 = evaluateBondsForPlayer(defs, fullCounts, trophies);
    expect(r2.summary.xpBonusPct).toBe(3);
    expect(r2.summary.unlockedTier1Count).toBe(1);
    expect(r2.summary.unlockedTier2Count).toBe(1);
  });

  it('caps total bonuses cleanly even when all 16 bonds reach Tier 2', () => {
    const catalog = loadSeedCatalog();
    const defs = resolveBondDefinitionsFromCatalog(catalog);
    const allCounts = new Map(catalog.map((f) => [f.id, 100]));
    const allTrophies = new Map(catalog.map((f) => [f.id, { tier: 'trophy', weightGrams: 2500 }]));
    const maxed = evaluateBondsForPlayer(defs, allCounts, allTrophies);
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
