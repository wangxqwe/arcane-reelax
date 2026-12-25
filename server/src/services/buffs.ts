import { db } from '../db/client.js';
import * as schema from '../db/schema.js';
import { and, eq, inArray, isNotNull } from 'drizzle-orm';

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];

export async function grantPlayerBuff(
  tx: Tx,
  input: { playerId: string; source: string; buffType: string; bonusBasisPoints: number; durationSeconds: number },
) {
  const now = new Date();
  const isPersonalShop = input.source === 'personal_shop' || input.source === 'player_shop';
  const rows = isPersonalShop
    ? await tx.select().from(schema.playerBuffs).where(and(
        eq(schema.playerBuffs.playerId, input.playerId),
        eq(schema.playerBuffs.buffType, input.buffType),
        inArray(schema.playerBuffs.source, ['personal_shop', 'player_shop']),
      )).orderBy(schema.playerBuffs.endsAt)
    : await tx.select().from(schema.playerBuffs).where(and(
        eq(schema.playerBuffs.playerId, input.playerId),
        eq(schema.playerBuffs.source, input.source),
        eq(schema.playerBuffs.buffType, input.buffType),
        eq(schema.playerBuffs.bonusBasisPoints, input.bonusBasisPoints),
      )).orderBy(schema.playerBuffs.endsAt);

  const sameTierRows = rows.filter((row) => row.bonusBasisPoints === input.bonusBasisPoints);
  const remainingMs = sameTierRows.reduce((total, row) => total + Math.max(0, row.endsAt.getTime() - now.getTime()), 0);
  const endsAt = new Date(now.getTime() + remainingMs + input.durationSeconds * 1000);
  if (rows.length) {
    if (isPersonalShop) {
      // 官服行为：同类不同档位的商店 Buff（如碎光顿悟 +25% 与潮痕研习 +30%）同时生效、各自计时，
      // 钓鱼结算对同类 Buff 求和叠加。这里只合并替换"同类型同档位"的记录。
      if (sameTierRows.length) {
        await tx.delete(schema.playerBuffs).where(and(
          eq(schema.playerBuffs.playerId, input.playerId),
          eq(schema.playerBuffs.buffType, input.buffType),
          eq(schema.playerBuffs.bonusBasisPoints, input.bonusBasisPoints),
          inArray(schema.playerBuffs.source, ['personal_shop', 'player_shop']),
        ));
      }
    } else {
      await tx.delete(schema.playerBuffs).where(and(
        eq(schema.playerBuffs.playerId, input.playerId),
        eq(schema.playerBuffs.source, input.source),
        eq(schema.playerBuffs.buffType, input.buffType),
        eq(schema.playerBuffs.bonusBasisPoints, input.bonusBasisPoints),
      ));
    }
  }
  const inserted = (await tx.insert(schema.playerBuffs).values({
    playerId: input.playerId,
    source: isPersonalShop ? 'personal_shop' : input.source,
    buffType: input.buffType,
    bonusBasisPoints: input.bonusBasisPoints,
    startsAt: now,
    endsAt,
  }).returning())[0];
  return inserted;
}

export async function grantGlobalBuff(
  tx: Tx,
  input: { purchaserId: string; buffType: string; bonusBasisPoints: number; durationSeconds: number },
) {
  const now = new Date();
  const rows = await tx.select().from(schema.globalBuffs).where(and(
    eq(schema.globalBuffs.buffType, input.buffType),
    eq(schema.globalBuffs.bonusBasisPoints, input.bonusBasisPoints),
    isNotNull(schema.globalBuffs.purchaserId),
  )).orderBy(schema.globalBuffs.endsAt);
  const remainingMs = rows.reduce((total, row) => total + Math.max(0, row.endsAt.getTime() - now.getTime()), 0);
  const endsAt = new Date(now.getTime() + remainingMs + input.durationSeconds * 1000);
  if (rows.length) await tx.delete(schema.globalBuffs).where(and(
    eq(schema.globalBuffs.buffType, input.buffType),
    eq(schema.globalBuffs.bonusBasisPoints, input.bonusBasisPoints),
    isNotNull(schema.globalBuffs.purchaserId),
  ));
  const inserted = (await tx.insert(schema.globalBuffs).values({
    buffType: input.buffType,
    bonusBasisPoints: input.bonusBasisPoints,
    purchaserId: input.purchaserId,
    startsAt: now,
    endsAt,
  }).returning())[0];
  return inserted;
}

export function collapsePlayerBuffs<T extends { source?: string | null; buffType: string; bonusBasisPoints: number; endsAt: Date | null }>(rows: T[]): T[] {
  const grouped = new Map<string, T>();
  for (const row of rows) {
    const sourceGroup = (row.source === 'personal_shop' || row.source === 'player_shop')
      ? 'personal_shop'
      : (row.source ?? 'default');
    const key = `${sourceGroup}:${row.buffType}:${row.bonusBasisPoints}`;
    const existing = grouped.get(key);
    if (!existing || (row.endsAt?.getTime() ?? 0) > (existing.endsAt?.getTime() ?? 0)) grouped.set(key, row);
  }
  return [...grouped.values()];
}

type TimedBuff = Pick<typeof schema.playerBuffs.$inferSelect, 'startsAt' | 'endsAt' | 'buffType' | 'bonusBasisPoints'>;
type BuffContext = {
  playerBuffs: (TimedBuff & { source: string })[];
  globalBuffs: (TimedBuff & { eventMeta: object | null })[];
};

function emptyBonuses() {
  return { experience: 0, gold: 0, strength: 0, intelligence: 0, luck: 0, endurance: 0 };
}
type Bonuses = ReturnType<typeof emptyBonuses>;

function addBonus(target: Bonuses, buff: TimedBuff) {
  if (Object.hasOwn(target, buff.buffType)) target[buff.buffType as keyof Bonuses] += buff.bonusBasisPoints;
}

// Personal and ordinary global bonuses add together. Events form a separate
// additive group. Multiply once across the groups, never once per row.
export function stackedBuffs(ctx: BuffContext, nowMs: number, blessing?: { xpBonusBp?: number; goldBonusBp?: number } | null) {
  const regular = emptyBonuses();
  const event = emptyBonuses();
  const active = (b: TimedBuff) => b.startsAt.getTime() <= nowMs && nowMs < b.endsAt.getTime();
  for (const b of collapsePlayerBuffs(ctx.playerBuffs.filter(active))) addBonus(regular, b);
  for (const b of ctx.globalBuffs) {
    if (active(b)) addBonus(b.eventMeta ? event : regular, b);
  }
  // Preserve the Christmas blessing's existing XP and direct-gold groups.
  event.experience += blessing?.xpBonusBp ?? 0;
  regular.gold += blessing?.goldBonusBp ?? 0;
  const multiplier = (key: 'experience' | 'gold') =>
    (10000 + regular[key]) * (10000 + event[key]) / 100_000_000;
  return {
    experience: multiplier('experience'),
    gold: multiplier('gold'),
    regularGoldBp: regular.gold,
    eventGoldBp: event.gold,
    stat(key: Exclude<keyof Bonuses, 'experience' | 'gold'>, value: number) {
      return Math.floor(Math.max(0, value) * (10000 + Math.max(0, regular[key])) * (10000 + event[key]) / 100_000_000);
    },
  };
}
