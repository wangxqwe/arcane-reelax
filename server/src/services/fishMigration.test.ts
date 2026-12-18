import { describe, it, expect } from 'vitest';
import {
  MIGRATION_WINDOW_MS,
  getActiveMigrationForBiome,
  getMigrationsForSlot,
  migrationSlotForTime,
} from './fishMigration.js';

describe('fishMigration service', () => {
  it('deterministically assigns 3 distinct biomes and 3 distinct phenomena per 2h slot', () => {
    const slot = migrationSlotForTime(Date.parse('2026-12-18T12:30:00.000Z'));
    expect(slot.endsAtMs - slot.startsAtMs).toBe(MIGRATION_WINDOW_MS);

    const a = getMigrationsForSlot(slot.slotIndex);
    const b = getMigrationsForSlot(slot.slotIndex);
    expect(a).toEqual(b);
    expect(a.length).toBe(3);

    const biomeIds = new Set(a.map((x) => x.biomeId));
    const phenIds = new Set(a.map((x) => x.phenomenonId));
    expect(biomeIds.size).toBe(3);
    expect(phenIds.size).toBe(3);

    // At least one early/mid biome (b_001..b_008) is always active
    expect(a.some((x) => ['b_001', 'b_002', 'b_003', 'b_004', 'b_005', 'b_006', 'b_007', 'b_008'].includes(x.biomeId))).toBe(true);
  });

  it('avoids repeating the exact previous slot biomes and resolves active biome lookup', () => {
    const t = Date.parse('2026-12-18T14:15:00.000Z');
    const { slotIndex } = migrationSlotForTime(t);
    const cur = getMigrationsForSlot(slotIndex);
    const hit = getActiveMigrationForBiome(cur[0]!.biomeId, t);
    expect(hit).not.toBeNull();
    expect(hit!.phenomenonId).toBe(cur[0]!.phenomenonId);

    const prev = getMigrationsForSlot(slotIndex - 1);
    expect(cur.map((x) => x.biomeId)).not.toEqual(prev.map((x) => x.biomeId));
  });
});
