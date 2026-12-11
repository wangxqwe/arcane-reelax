import { describe, expect, it } from 'vitest';
import {
  DEFAULT_EVENT_RED_PACKET_CONFIG,
  isRedPacketEventActive,
  normalizeEventRedPacketConfig,
  RED_PACKET_CATEGORY_WEIGHTS,
  RED_PACKET_FISH_RARITY_WEIGHTS,
  RED_PACKET_ITEM_POOL,
  rollRedPacketDropCount,
  rollSingleRedPacketReward,
} from './redPacket.js';

describe('redPacket', () => {
  it('normalizes config and checks active time window', () => {
    const def = normalizeEventRedPacketConfig(undefined);
    expect(def).toEqual(DEFAULT_EVENT_RED_PACKET_CONFIG);
    expect(isRedPacketEventActive(def)).toBe(false);

    const active = normalizeEventRedPacketConfig({
      enabled: true,
      dropRatePerCast: 0.01,
      startsAt: '2026-12-11T00:00:00Z',
      endsAt: '2026-12-12T00:00:00Z',
    });
    expect(isRedPacketEventActive(active, new Date('2026-12-11T12:00:00Z'))).toBe(true);
    expect(isRedPacketEventActive(active, new Date('2026-12-10T23:59:59Z'))).toBe(false);
    expect(isRedPacketEventActive(active, new Date('2026-12-12T00:00:01Z'))).toBe(false);
  });

  it('has weight tables summing cleanly to 100 and strictly decreasing by rarity', () => {
    const catSum = RED_PACKET_CATEGORY_WEIGHTS.reduce((s, x) => s + x.weight, 0);
    expect(catSum).toBeCloseTo(100, 6);

    const fishSum = RED_PACKET_FISH_RARITY_WEIGHTS.reduce((s, x) => s + x.weight, 0);
    expect(fishSum).toBeCloseTo(100, 6);
    for (let i = 1; i < RED_PACKET_FISH_RARITY_WEIGHTS.length; i += 1) {
      expect(RED_PACKET_FISH_RARITY_WEIGHTS[i]!.weight).toBeLessThan(RED_PACKET_FISH_RARITY_WEIGHTS[i - 1]!.weight);
    }

    const itemSum = RED_PACKET_ITEM_POOL.reduce((s, x) => s + x.weight, 0);
    expect(itemSum).toBeCloseTo(100, 6);
    for (let i = 1; i < RED_PACKET_ITEM_POOL.length; i += 1) {
      expect(RED_PACKET_ITEM_POOL[i]!.weight).toBeLessThan(RED_PACKET_ITEM_POOL[i - 1]!.weight);
    }
  });

  it('rolls drop counts and all reward categories accurately', () => {
    expect(rollRedPacketDropCount(100, 0.01, () => 0.005)).toBe(100);
    expect(rollRedPacketDropCount(100, 0.01, () => 0.5)).toBe(0);

    const fishByRarity = new Map([
      ['common', [{ id: 'f_c', name: '普通鱼', rarity: 'common' }]],
      ['arcane', [{ id: 'f_a', name: '奥秘鱼', rarity: 'arcane' }]],
    ]);

    // Gold roll (first 34%): rng 0.1 -> gold, rng 0.5 -> normal tier, rng 0.5 -> mid value
    let step = 0;
    const goldSeq = [0.1, 0.5, 0.5];
    const rGold = rollSingleRedPacketReward(fishByRarity, () => goldSeq[step++] ?? 0.5);
    expect(rGold.kind).toBe('gold');
    if (rGold.kind === 'gold') {
      expect(rGold.amount).toBeGreaterThanOrEqual(2000);
      expect(rGold.amount).toBeLessThanOrEqual(10000);
    }

    // Arcane fish roll: category rng 0.7 (fish 64..88), rarity rng 0.9995 (arcane), fish pick 0
    step = 0;
    const fishSeq = [0.7, 0.9995, 0];
    const rFish = rollSingleRedPacketReward(fishByRarity, () => fishSeq[step++] ?? 0);
    expect(rFish).toEqual({ kind: 'fish', fishId: 'f_a', name: '奥秘鱼', rarity: 'arcane', quantity: 1 });

    // Arcane guidance roll: category rng 0.95 (item 88..100), item rng 0.998 (arcane_guidance), qty rng 0
    step = 0;
    const itemSeq = [0.95, 0.998, 0];
    const rItem = rollSingleRedPacketReward(fishByRarity, () => itemSeq[step++] ?? 0);
    expect(rItem).toEqual({ kind: 'item', itemId: 'arcane_guidance', name: '奥秘指引', quantity: 1 });
  });
});
