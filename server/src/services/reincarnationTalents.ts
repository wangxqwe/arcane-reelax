import { and, eq, inArray } from 'drizzle-orm';
import { db } from '../db/client.js';
import * as schema from '../db/schema.js';
import { REINCARNATION_TALENTS } from '../config/reincarnationTalents.js';
import { RARITY_ORDER } from '../constants.js';
import { AppError } from '../util/errors.js';
import { extractMagicStoneBonuses } from './magicStone.js';

type TalentConfig = typeof REINCARNATION_TALENTS;
type TalentNode = TalentConfig['nodes'][number];
type Ranks = Record<string, number>;

const nodes = REINCARNATION_TALENTS.nodes as readonly TalentNode[];
const nodeMap = new Map<string, TalentNode>(nodes.map((node) => [node.id, node]));

export function normalizeReincarnationRanks(input: Record<string, unknown>): Ranks {
  const ranks: Ranks = { origin: 1 };
  for (const node of nodes) {
    const value = Number(input[node.id] ?? 0);
    const rank = Number.isFinite(value) ? Math.max(0, Math.min(node.maxLevel, Math.floor(value))) : 0;
    if (rank > 0) ranks[node.id] = rank;
  }
  ranks.origin = 1;
  return ranks;
}

export function validateReincarnationRanks(input: Record<string, unknown>, existing: Record<string, unknown> = {}): Ranks {
  const baseRanks = normalizeReincarnationRanks(existing);
  const mergedInput: Record<string, unknown> = { ...baseRanks };
  for (const [id, raw] of Object.entries(input)) {
    const node = nodeMap.get(id);
    const value = Number(raw);
    if (!node || !Number.isSafeInteger(value) || value < 0 || value > node.maxLevel) {
      throw new AppError('REINCARNATION_TALENT_INVALID', `${node?.name ?? id}等级无效。`);
    }
    if (id !== 'origin' && value < (baseRanks[id] ?? 0)) {
      throw new AppError('REINCARNATION_TALENT_INVALID', '已学习等级只能通过整树重置退回。');
    }
    mergedInput[id] = value;
  }
  const ranks = normalizeReincarnationRanks(mergedInput);
  for (const node of nodes) {
    const rank = ranks[node.id] ?? 0;
    if (rank > node.maxLevel) throw new AppError('REINCARNATION_TALENT_INVALID', `${node.name}等级超出上限。`);
    if (rank <= 0) continue;
    if (!node.available) throw new AppError('REINCARNATION_TALENT_INVALID', `${node.name}暂未开放。`);
    for (const prerequisite of node.prerequisites) {
      if ((ranks[prerequisite.id] ?? 0) < prerequisite.level) {
        throw new AppError('REINCARNATION_PREREQUISITE_REQUIRED', `需要先满足${node.name}的前置天赋。`);
      }
    }
  }
  return ranks;
}

export function reincarnationTalentCost(input: Record<string, unknown>): number {
  const ranks = normalizeReincarnationRanks(input);
  let total = 0;
  for (const node of nodes) {
    const rank = ranks[node.id] ?? 0;
    for (let index = 0; index < Math.min(rank, node.levels.length); index += 1) {
      total += Number(node.levels[index].cost ?? 0);
    }
  }
  return total;
}

const DECREASING_STEP_KEYS = new Set([
  'mythic_strength_step',
  'strange_strength_step',
  'mystery_extra_strength_step',
  'best_roll_luck_step',
  'contest_intelligence_step',
]);
const MIN_DECREASING_STEP = 1000;

export function reincarnationTalentEffects(input: Record<string, unknown>, equipmentRanks: Record<string, number> = {}) {
  const ranks = normalizeReincarnationRanks(input);
  const effects: Record<string, number> = {};
  for (const node of nodes) {
    const learned = ranks[node.id] ?? 0;
    const equip = Math.max(0, Math.floor(Number(equipmentRanks[node.id] ?? 0)));
    const totalRank = learned + equip;
    if (!node.available || totalRank <= 0) continue;
    const capped = node.levels[Math.min(totalRank, node.levels.length) - 1];
    const prev = node.levels[Math.max(0, node.levels.length - 2)];
    if (!capped) continue;
    for (const [key, value] of Object.entries(capped.effects)) {
      if (typeof value !== 'number') continue;
      const prevVal = typeof (prev?.effects as Record<string, unknown> | undefined)?.[key] === 'number'
        ? Number((prev.effects as Record<string, number>)[key])
        : value;
      const rawScaled = value + Math.max(0, totalRank - node.maxLevel) * (value - prevVal);
      if (DECREASING_STEP_KEYS.has(key)) {
        const scaled = Math.max(MIN_DECREASING_STEP, rawScaled);
        effects[key] = effects[key] ? Math.min(effects[key], scaled) : scaled;
        continue;
      }
      const combine = (REINCARNATION_TALENTS.effects as Record<string, { combine?: string }>)[key]?.combine;
      effects[key] = combine === 'max' ? Math.max(effects[key] ?? 0, rawScaled) : (effects[key] ?? 0) + rawScaled;
    }
  }
  return effects;
}

export function reincarnationEffectiveLevel(level: number): number {
  const parameters = REINCARNATION_TALENTS.parameters;
  const actual = Math.min(parameters.baseLevelCap, Math.max(0, Math.floor(level)));
  const bands = parameters.levelRewardBands;
  let effective = Math.min(actual, bands[0]?.startLevel ?? actual);
  for (let index = 0; index < bands.length; index += 1) {
    const band = bands[index];
    const nextStart = bands[index + 1]?.startLevel ?? parameters.baseLevelCap;
    if (actual <= band.startLevel) break;
    effective += (Math.min(actual, nextStart) - band.startLevel) * band.multiplier;
  }
  return effective;
}

export function reincarnationLevelPoints(level: number): number {
  const parameters = REINCARNATION_TALENTS.parameters;
  if (level < parameters.bonusStartLevel) return 0;
  const effectiveLevel = reincarnationEffectiveLevel(level);
  return Math.max(0, Math.floor((effectiveLevel - parameters.bonusStartLevel) / parameters.levelsPerPoint));
}

export function reincarnationConfigVersion(): number {
  return REINCARNATION_TALENTS.version;
}

export async function loadPlayersReincarnationEffectsMap(
  playerIds: string[],
  conn: any = db,
): Promise<Map<string, Record<string, number>>> {
  const uniqueIds = [...new Set(playerIds.filter(Boolean))];
  const out = new Map<string, Record<string, number>>();
  if (uniqueIds.length === 0) return out;
  const settingKeys = uniqueIds.map((id) => `reincarnation:${id}`);
  const [settingRows, magicStoneRows] = await Promise.all([
    conn.select().from(schema.globalSettings).where(inArray(schema.globalSettings.key, settingKeys)),
    conn.select().from(schema.gearItems).where(and(
      inArray(schema.gearItems.ownerId, uniqueIds),
      eq(schema.gearItems.isEquipped, true),
      eq(schema.gearItems.slot, 'magic_stone'),
    )),
  ]);
  const ranksByPlayer = new Map<string, Record<string, unknown>>();
  for (const row of settingRows) {
    const pid = String(row.key).slice('reincarnation:'.length);
    const ranks = (row.value as any)?.ranks;
    if (ranks && typeof ranks === 'object') {
      ranksByPlayer.set(pid, ranks as Record<string, unknown>);
    }
  }
  const stonesByPlayer = new Map<string, Array<typeof schema.gearItems.$inferSelect>>();
  for (const stone of magicStoneRows) {
    const list = stonesByPlayer.get(stone.ownerId) ?? [];
    list.push(stone);
    stonesByPlayer.set(stone.ownerId, list);
  }
  for (const pid of uniqueIds) {
    const ranks = ranksByPlayer.get(pid) ?? { origin: 1 };
    const magicStone = extractMagicStoneBonuses(stonesByPlayer.get(pid) ?? []);
    out.set(pid, reincarnationTalentEffects(ranks, magicStone.equipmentRanks));
  }
  return out;
}

export async function loadPlayerReincarnationEffects(
  playerId: string,
  conn: any = db,
): Promise<Record<string, number>> {
  const map = await loadPlayersReincarnationEffectsMap([playerId], conn);
  return map.get(playerId) ?? reincarnationTalentEffects({ origin: 1 });
}

/**
 * Sum party-wide experience bonus (in basis points) from all effective crew members'
 * "同舟研习" (`fleet_xp`) reincarnation talent.
 */
export function computePartyFleetXpBonusBasisPoints(
  memberEffectsList: Array<Record<string, number> | undefined | null>,
): number {
  let totalPct = 0;
  for (const effects of memberEffectsList) {
    const pct = Math.max(0, Number(effects?.fleet_xp ?? 0));
    if (Number.isFinite(pct) && pct > 0) totalPct += pct;
  }
  return Math.round(totalPct * 100);
}

/**
 * "奇异寻踪" (`strange_mastery_reroll`) and "奥秘寻踪" (`mystery_mastery_reroll`):
 * When catching an exotic/arcane fish that is NOT the player's current biome mastery target
 * for that rarity, roll once with `chancePct%` to redraw a fish from the same-rarity pool.
 */
export function maybeRerollMasteryTargetFish<T extends { id: string }>(args: {
  rarity: string;
  rolledFish: T;
  fishPool: readonly T[];
  masteryTargetFishId: string | null | undefined;
  strangeMasteryRerollPct?: number;
  mysteryMasteryRerollPct?: number;
  random?: () => number;
}): { fish: T; rerolled: boolean } {
  const chancePct = args.rarity === 'exotic'
    ? Math.max(0, Number(args.strangeMasteryRerollPct ?? 0))
    : args.rarity === 'arcane'
      ? Math.max(0, Number(args.mysteryMasteryRerollPct ?? 0))
      : 0;
  if (
    chancePct <= 0
    || !args.masteryTargetFishId
    || args.rolledFish.id === args.masteryTargetFishId
    || args.fishPool.length <= 1
  ) {
    return { fish: args.rolledFish, rerolled: false };
  }
  const rng = args.random ?? Math.random;
  if (rng() < Math.min(1, chancePct / 100)) {
    const idx = Math.min(args.fishPool.length - 1, Math.floor(rng() * args.fishPool.length));
    return { fish: args.fishPool[idx]!, rerolled: true };
  }
  return { fish: args.rolledFish, rerolled: false };
}

/**
 * "每日鱼礼" (`signin_fish`):
 * For each draw, pick a rarity uniformly across all non-empty rarities in the player's current biome
 * (common..arcane), then pick a species uniformly within that rarity.
 */
export function rollDailyCheckInTalentFish<T extends { id: string; rarity: string }>(
  biomeFish: readonly T[],
  draws: number,
  random: () => number = Math.random,
): T[] {
  const count = Math.max(0, Math.floor(Number(draws ?? 0)));
  if (count <= 0 || biomeFish.length === 0) return [];
  const byRarity = new Map<string, T[]>();
  for (const fish of biomeFish) {
    const list = byRarity.get(fish.rarity) ?? [];
    list.push(fish);
    byRarity.set(fish.rarity, list);
  }
  const availableRarities = RARITY_ORDER.filter((r) => (byRarity.get(r)?.length ?? 0) > 0);
  if (availableRarities.length === 0) return [];

  const picked: T[] = [];
  for (let i = 0; i < count; i += 1) {
    const rIdx = Math.min(availableRarities.length - 1, Math.floor(random() * availableRarities.length));
    const pool = byRarity.get(availableRarities[rIdx]!)!;
    const fIdx = Math.min(pool.length - 1, Math.floor(random() * pool.length));
    picked.push(pool[fIdx]!);
  }
  return picked;
}

/**
 * "每日祈愿" (`signin_artifact`):
 * For each draw, pick a non-maxed active artifact uniformly and raise its level by +1
 * (grants unowned artifacts at level 1; excludes maxed artifacts).
 */
export function rollDailyCheckInTalentArtifacts<T extends { id: string; maxLevel?: number | null }>(
  artifactDefs: readonly T[],
  ownedLevels: ReadonlyMap<string, number>,
  draws: number,
  random: () => number = Math.random,
): Array<{ artifact: T; newLevel: number; existed: boolean }> {
  const count = Math.max(0, Math.floor(Number(draws ?? 0)));
  if (count <= 0 || artifactDefs.length === 0) return [];
  const levels = new Map<string, number>(ownedLevels);
  const results: Array<{ artifact: T; newLevel: number; existed: boolean }> = [];
  for (let i = 0; i < count; i += 1) {
    const eligible = artifactDefs.filter((def) => (levels.get(def.id) ?? 0) < Number(def.maxLevel ?? 500));
    if (eligible.length === 0) break;
    const idx = Math.min(eligible.length - 1, Math.floor(random() * eligible.length));
    const chosen = eligible[idx]!;
    const prev = levels.get(chosen.id) ?? 0;
    const next = prev + 1;
    levels.set(chosen.id, next);
    results.push({ artifact: chosen, newLevel: next, existed: prev > 0 });
  }
  return results;
}
