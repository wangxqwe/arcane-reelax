import type { ChristmasRewardBundle as Bundle } from './christmasEvent.js';

export const WISH_COST = 100;
export const KING_CHANCE = 0.02;
export const KING_PITY = 50;
export const DRAGON_START = '2026-12-31T00:00:00+08:00';

export interface FestivalRecord {
  wishes: number;
  guideWon: boolean;
  claimed: string[];
  pity: number;
  kings: Record<string, { count: number; bestGrams: number }>;
}

export function newFestivalRecord(): FestivalRecord {
  return { wishes: 0, guideWon: false, claimed: [], pity: 0, kings: {} };
}

interface Milestone {
  threshold: number;
  rewards: Bundle;
  superStockings?: number;
}

export const CONTRIBUTIONS: Milestone[] = [
  { threshold: 500, rewards: { furnaceCarbon: 30 } },
  { threshold: 1500, rewards: { mythicCrystal: 3 } },
  { threshold: 3000, rewards: { lighthouseDraws: 5, mythicCrystal: 2 } },
  { threshold: 5000, rewards: { titleId: 'winter_guardian' } },
  { threshold: 8000, rewards: { exoticCrystal: 3 } },
  { threshold: 12000, rewards: { avatarFrameId: 'starlit_tree' } },
];
export const WISH_MILESTONES: Milestone[] = [
  { threshold: 10, rewards: {}, superStockings: 3 },
  { threshold: 30, rewards: { exoticCrystal: 2 } },
  { threshold: 60, rewards: { titleId: 'polar_wisher' } },
  { threshold: 100, rewards: { avatarFrameId: 'eternal_night' } },
];

interface Drop { bp: number; rewards: Bundle }
export function wishPool(guideWon: boolean): Drop[] {
  return [
    { bp: 3500, rewards: { relics: 500, fragments: 40 } },
    { bp: 2500, rewards: { furnaceCarbon: 8 } },
    { bp: 1800, rewards: { legendaryCrystal: 2 } },
    { bp: guideWon ? 1500 : 1470, rewards: { mythicCrystal: 1 } },
    { bp: 600, rewards: { lighthouseDraws: 1 } },
    { bp: guideWon ? 0 : 30, rewards: { arcaneGuidance: 1 } },
    { bp: 100, rewards: { exoticCrystal: 1 } },
  ].filter(d => d.bp > 0);
}

export const SUPER_POOL: Drop[] = [
  { bp: 5000, rewards: { mythicCrystal: 2 } },
  { bp: 4000, rewards: { lighthouseDraws: 3 } },
  { bp: 1000, rewards: { exoticCrystal: 1 } },
];

// Rebuild the pool after a hit so even one batch of ten respects the event cap.
export function drawFestivalRewards(record: FestivalRecord, count: number, superSock = false, rng = Math.random) {
  const total: Record<string, number> = {};
  for (let i = 0; i < count; i++) {
    const pool = superSock ? SUPER_POOL : wishPool(record.guideWon);
    let ticket = Math.floor(rng() * 10000);
    const hit = pool.find(d => (ticket -= d.bp) < 0);
    if (!hit) throw new Error('Invalid festival reward pool');
    if (hit.rewards.arcaneGuidance) record.guideWon = true;
    for (const [key, value] of Object.entries(hit.rewards)) {
      if (typeof value === 'number') total[key] = (total[key] ?? 0) + value;
    }
  }
  if (!superSock) record.wishes += count;
  return total as Bundle;
}

interface King {
  id: string; name: string; start?: string; minKg: number; maxKg: number; rewards: Bundle;
}
export const KINGS: King[] = [
  { id: 'koi', name: '冰晶金铃锦鲤', minKg: 8, maxKg: 88, rewards: { furnaceCarbon: 50 } },
  { id: 'whale', name: '星穹驯鹿鲸', minKg: 500, maxKg: 3000, rewards: { mythicCrystal: 5 } },
  { id: 'dragon', name: '永夜圣辉龙', minKg: 100, maxKg: 999, rewards: { exoticCrystal: 2 } },
  { id: 'time', name: '时间圣龙', start: DRAGON_START, minKg: 202, maxKg: 2027, rewards: { exoticCrystal: 3, lighthouseDraws: 5 } },
];

// A separate bonus per limited fish, independent of the six-species collection and exchanges.
export function rollKings(record: FestivalRecord, fishCount: number, now: Date, rng = Math.random) {
  const available = KINGS.filter(k => !k.start || now.getTime() >= Date.parse(k.start));
  const caught: string[] = [];
  for (let i = 0; i < fishCount; i++) {
    const guaranteed = ++record.pity >= KING_PITY;
    if (!guaranteed && rng() >= KING_CHANCE) continue;
    const missing = available.filter(k => !record.kings[k.id]);
    const pool = guaranteed && missing.length ? missing : available;
    const king = pool[Math.floor(rng() * pool.length)]!;
    const grams = king.minKg * 1000 + Math.floor(rng() * ((king.maxKg - king.minKg) * 1000 + 1));
    const prev = record.kings[king.id];
    record.kings[king.id] = { count: (prev?.count ?? 0) + 1, bestGrams: Math.max(grams, prev?.bestGrams ?? 0) };
    record.pity = 0;
    caught.push(king.name);
  }
  return caught;
}
