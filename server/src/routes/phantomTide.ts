import { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { requireAuth } from '../services/auth.js';
import { AppError } from '../util/errors.js';
import {
  claimVariantMilestone,
  craftVariantElixir,
  extractExcessVariantFish,
  getPlayerVariantFishpedia,
  getRecentVariantFeed,
  isValidVariantType,
  toggleVariantFishLock,
  type VariantTypeId,
} from '../services/variantFish.js';
import {
  breakthroughSeaSpirit,
  claimSpiritDispatch,
  claimStarterSpiritEgg,
  exchangeSpiritMarksForRareEgg,
  feedSeaSpirit,
  getPhantomTideOverview,
  hatchSpiritEggs,
  rerollSpiritTraits,
  setActiveCompanionSpirit,
  startSpiritDispatch,
} from '../services/seaSpirits.js';

export async function registerPhantomTideRoutes(app: FastifyInstance) {
  app.get('/api/phantom-tide/overview', async (req, reply) => {
    const player = await requireAuth(req, reply);
    return getPhantomTideOverview(player.id);
  });

  app.get('/api/phantom-tide/variants', async (req, reply) => {
    const player = await requireAuth(req, reply);
    const q = (req.query ?? {}) as Record<string, unknown>;
    return getPlayerVariantFishpedia(player.id, {
      biomeId: typeof q.biomeId === 'string' ? q.biomeId : undefined,
      rarity: typeof q.rarity === 'string' ? q.rarity : undefined,
      variantType: typeof q.variantType === 'string' ? q.variantType : undefined,
      onlyOwned: q.onlyOwned === '1' || q.onlyOwned === 'true',
      onlyExtractable: q.onlyExtractable === '1' || q.onlyExtractable === 'true',
      onlyGrandSlam: q.onlyGrandSlam === '1' || q.onlyGrandSlam === 'true',
      search: typeof q.search === 'string' ? q.search : undefined,
      page: Number(q.page || 1),
      pageSize: Number(q.pageSize || 36),
    });
  });

  app.post('/api/phantom-tide/variants/lock', async (req, reply) => {
    const player = await requireAuth(req, reply);
    const body = z.object({
      fishId: z.string().min(1).max(64),
      variantType: z.string().min(1).max(24),
      isLocked: z.boolean(),
    }).parse(req.body ?? {});
    if (!isValidVariantType(body.variantType)) {
      throw new AppError('INVALID_INPUT', '无效的变异系别。', 400);
    }
    return toggleVariantFishLock(player.id, body.fishId, body.variantType as VariantTypeId, body.isLocked);
  });

  app.post('/api/phantom-tide/variants/extract', async (req, reply) => {
    const player = await requireAuth(req, reply);
    const body = z.object({
      fishId: z.string().min(1).max(64).optional(),
      variantType: z.string().min(1).max(24).optional(),
      maxRarity: z.string().min(1).max(16).optional(),
      extractAll: z.boolean().optional(),
    }).parse(req.body ?? {});
    if (body.variantType && !isValidVariantType(body.variantType)) {
      throw new AppError('INVALID_INPUT', '无效的变异系别。', 400);
    }
    return extractExcessVariantFish(player.id, {
      fishId: body.fishId,
      variantType: body.variantType as VariantTypeId | undefined,
      maxRarity: body.maxRarity,
      extractAll: body.extractAll,
    });
  });

  app.post('/api/phantom-tide/variants/milestones/claim', async (req, reply) => {
    const player = await requireAuth(req, reply);
    const body = z.object({ milestoneId: z.string().min(1).max(64) }).parse(req.body ?? {});
    return claimVariantMilestone(player.id, body.milestoneId);
  });

  app.post('/api/phantom-tide/workshop/craft-elixir', async (req, reply) => {
    const player = await requireAuth(req, reply);
    const body = z.object({
      variantType: z.string().min(1).max(24),
      batches: z.number().int().min(1).max(20).optional(),
    }).parse(req.body ?? {});
    if (!isValidVariantType(body.variantType)) {
      throw new AppError('INVALID_INPUT', '无效的变异系别。', 400);
    }
    return craftVariantElixir(player.id, body.variantType as VariantTypeId, body.batches ?? 1);
  });

  app.post('/api/phantom-tide/workshop/exchange-rare-egg', async (req, reply) => {
    const player = await requireAuth(req, reply);
    const body = z.object({ quantity: z.number().int().min(1).max(10).optional() }).parse(req.body ?? {});
    return exchangeSpiritMarksForRareEgg(player.id, body.quantity ?? 1);
  });

  app.post('/api/phantom-tide/spirits/claim-starter', async (req, reply) => {
    const player = await requireAuth(req, reply);
    return claimStarterSpiritEgg(player.id);
  });

  app.post('/api/phantom-tide/spirits/hatch', async (req, reply) => {
    const player = await requireAuth(req, reply);
    const body = z.object({
      eggType: z.enum(['normal', 'rare']),
      count: z.number().int().min(1).max(10).optional(),
    }).parse(req.body ?? {});
    return hatchSpiritEggs(player.id, body.eggType, body.count ?? 1);
  });

  app.post('/api/phantom-tide/spirits/equip', async (req, reply) => {
    const player = await requireAuth(req, reply);
    const body = z.object({
      spiritId: z.string().uuid().nullable(),
    }).parse(req.body ?? {});
    return setActiveCompanionSpirit(player.id, body.spiritId);
  });

  app.post('/api/phantom-tide/spirits/feed', async (req, reply) => {
    const player = await requireAuth(req, reply);
    const body = z.object({
      spiritId: z.string().uuid(),
      rarities: z.array(z.string()).optional(),
      preferBiomeOnly: z.boolean().optional(),
      maxFishCount: z.number().int().min(1).max(500_000).optional(),
    }).parse(req.body ?? {});
    return feedSeaSpirit(player.id, body.spiritId, {
      rarities: body.rarities,
      preferBiomeOnly: body.preferBiomeOnly,
      maxFishCount: body.maxFishCount,
    });
  });

  app.post('/api/phantom-tide/spirits/breakthrough', async (req, reply) => {
    const player = await requireAuth(req, reply);
    const body = z.object({ spiritId: z.string().uuid() }).parse(req.body ?? {});
    return breakthroughSeaSpirit(player.id, body.spiritId);
  });

  app.post('/api/phantom-tide/spirits/reroll-traits', async (req, reply) => {
    const player = await requireAuth(req, reply);
    const body = z.object({
      spiritId: z.string().uuid(),
      lockSlotIndex: z.number().int().min(0).max(2).nullable().optional(),
    }).parse(req.body ?? {});
    return rerollSpiritTraits(player.id, body.spiritId, body.lockSlotIndex ?? null);
  });

  app.post('/api/phantom-tide/dispatches/start', async (req, reply) => {
    const player = await requireAuth(req, reply);
    const body = z.object({
      spiritId: z.string().uuid(),
      biomeId: z.string().min(1).max(16),
      durationHours: z.number().int().refine((v) => v === 4 || v === 8 || v === 12),
      paymentMode: z.enum(['fish', 'gold']).optional(),
    }).parse(req.body ?? {});
    return startSpiritDispatch(player.id, body);
  });

  app.post('/api/phantom-tide/dispatches/claim', async (req, reply) => {
    const player = await requireAuth(req, reply);
    const body = z.object({ dispatchId: z.string().uuid() }).parse(req.body ?? {});
    return claimSpiritDispatch(player.id, body.dispatchId);
  });

  app.get('/api/phantom-tide/feed', async (req, reply) => {
    await requireAuth(req, reply);
    const q = (req.query ?? {}) as Record<string, unknown>;
    const items = await getRecentVariantFeed(Number(q.limit || 30));
    return { items };
  });
}
