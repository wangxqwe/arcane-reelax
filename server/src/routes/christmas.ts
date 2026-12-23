import { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { requireAuth } from '../services/auth.js';
import {
  claimChristmasCalendarDay,
  claimChristmasCalendarMilestone,
  claimChristmasCollectionMilestone,
  claimChristmasTreeStage,
  decorateChristmasTree,
  exchangeChristmasFish,
  getChristmasEventOverview,
  openChristmasStockings,
  performFestivalAction,
  redeemChristmasShopItem,
} from '../services/christmasEvent.js';

export async function registerChristmasRoutes(app: FastifyInstance) {
  app.get('/api/events/christmas/state', async (req, reply) => {
    const player = await requireAuth(req, reply);
    return getChristmasEventOverview(player.id);
  });

  app.post('/api/events/christmas/wish', async (req, reply) => {
    const player = await requireAuth(req, reply);
    const body = z.object({
      count: z.union([z.literal(1), z.literal(10)]),
      expectedWishes: z.number().int().nonnegative(),
    }).parse(req.body);
    const result = await performFestivalAction(player.id, { kind: 'wish', ...body });
    return { ...result, overview: await getChristmasEventOverview(player.id) };
  });

  app.post('/api/events/christmas/festival/claim', async (req, reply) => {
    const player = await requireAuth(req, reply);
    const { id } = z.object({ id: z.string().min(1).max(32) }).parse(req.body);
    const result = await performFestivalAction(player.id, { kind: 'claim', id });
    return { ...result, overview: await getChristmasEventOverview(player.id) };
  });

  app.post('/api/events/christmas/tree/decorate', async (req, reply) => {
    const player = await requireAuth(req, reply);
    const body = z.object({ amount: z.number().int().min(10).max(100_000) }).parse(req.body as any);
    const result = await decorateChristmasTree(player.id, body.amount);
    const overview = await getChristmasEventOverview(player.id);
    return { ...result, overview };
  });

  app.post('/api/events/christmas/tree/claim-stage', async (req, reply) => {
    const player = await requireAuth(req, reply);
    const body = z.object({ stage: z.number().int().min(1).max(5) }).parse(req.body as any);
    const result = await claimChristmasTreeStage(player.id, body.stage);
    const overview = await getChristmasEventOverview(player.id);
    return { ...result, overview };
  });

  app.post('/api/events/christmas/calendar/claim', async (req, reply) => {
    const player = await requireAuth(req, reply);
    const body = z.object({ date: z.string().trim().max(16).optional() }).parse((req.body ?? {}) as any);
    const result = await claimChristmasCalendarDay(player.id, body.date);
    const overview = await getChristmasEventOverview(player.id);
    return { ...result, overview };
  });

  app.post('/api/events/christmas/calendar/claim-milestone', async (req, reply) => {
    const player = await requireAuth(req, reply);
    const body = z.object({ requiredDays: z.number().int().min(1).max(12) }).parse(req.body as any);
    const result = await claimChristmasCalendarMilestone(player.id, body.requiredDays);
    const overview = await getChristmasEventOverview(player.id);
    return { ...result, overview };
  });

  app.post('/api/events/christmas/stockings/open', async (req, reply) => {
    const player = await requireAuth(req, reply);
    const body = z.object({ count: z.number().int().min(1).max(100).default(1) }).parse((req.body ?? {}) as any);
    const result = await openChristmasStockings(player.id, body.count);
    const overview = await getChristmasEventOverview(player.id);
    return { ...result, overview };
  });

  app.post('/api/events/christmas/collection/claim', async (req, reply) => {
    const player = await requireAuth(req, reply);
    const body = z.object({ requiredCount: z.number().int().min(1).max(6) }).parse(req.body as any);
    const result = await claimChristmasCollectionMilestone(player.id, body.requiredCount);
    const overview = await getChristmasEventOverview(player.id);
    return { ...result, overview };
  });

  app.post('/api/events/christmas/collection/exchange', async (req, reply) => {
    const player = await requireAuth(req, reply);
    const body = z.object({
      target: z.enum(['bells', 'essence']),
      keepOne: z.boolean().default(true),
    }).parse(req.body as any);
    const result = await exchangeChristmasFish(player.id, body.target, body.keepOne);
    const overview = await getChristmasEventOverview(player.id);
    return { ...result, overview };
  });

  app.post('/api/events/christmas/shop/redeem', async (req, reply) => {
    const player = await requireAuth(req, reply);
    const body = z.object({ itemId: z.string().trim().min(1).max(64) }).parse(req.body as any);
    const result = await redeemChristmasShopItem(player.id, body.itemId);
    const overview = await getChristmasEventOverview(player.id);
    return { ...result, overview };
  });
}
