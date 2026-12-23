import { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { requireAuth } from '../services/auth.js';
import { AppError } from '../util/errors.js';
import {
  autoArrangeAquariumTank,
  buyAquariumShopItem,
  claimAquariumMilestone,
  expandAquariumTankCapacity,
  getAquariumPickerPool,
  getAquariumShowcaseLeaderboard,
  getPlayerAquariumOverview,
  harvestAquariumIncome,
  likePlayerAquarium,
  placeAquariumFish,
  removeAquariumFish,
  setTankGuardianSpirit,
  unlockAquariumTank,
  unlockAquariumTheme,
  updateAquariumSettings,
  visitPlayerAquarium,
} from '../services/aquarium.js';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function registerAquariumRoutes(app: FastifyInstance) {
  app.get('/api/aquarium/overview', async (req, reply) => {
    const player = await requireAuth(req, reply);
    return getPlayerAquariumOverview(player.id);
  });

  app.get('/api/aquarium/pool', async (req, reply) => {
    const player = await requireAuth(req, reply);
    const q = (req.query ?? {}) as Record<string, unknown>;
    return getAquariumPickerPool(player.id, {
      tankIndex: Number(q.tankIndex || 1),
      source: typeof q.source === 'string' ? q.source : undefined,
      rarity: typeof q.rarity === 'string' ? q.rarity : undefined,
      onlyTrophy: q.onlyTrophy === '1' || q.onlyTrophy === 'true',
      onlyUnplaced: q.onlyUnplaced === '1' || q.onlyUnplaced === 'true',
      search: typeof q.search === 'string' ? q.search : undefined,
      page: Number(q.page || 1),
      pageSize: Number(q.pageSize || 24),
    });
  });

  app.post('/api/aquarium/tank/place', async (req, reply) => {
    const player = await requireAuth(req, reply);
    const body = z.object({
      tankIndex: z.number().int().min(1).max(3),
      slot: z.number().int().min(0).max(11).optional(),
      source: z.enum(['normal', 'variant', 'rift']),
      fishId: z.string().min(1).max(64),
      variantType: z.string().max(24).nullable().optional(),
    }).parse(req.body ?? {});
    return placeAquariumFish(player.id, body);
  });

  app.post('/api/aquarium/tank/remove', async (req, reply) => {
    const player = await requireAuth(req, reply);
    const body = z.object({
      tankIndex: z.number().int().min(1).max(3),
      slot: z.number().int().min(0).max(11),
    }).parse(req.body ?? {});
    return removeAquariumFish(player.id, body.tankIndex, body.slot);
  });

  app.post('/api/aquarium/tank/auto-arrange', async (req, reply) => {
    const player = await requireAuth(req, reply);
    const body = z.object({
      tankIndex: z.number().int().min(1).max(3),
    }).parse(req.body ?? {});
    return autoArrangeAquariumTank(player.id, body.tankIndex);
  });

  app.post('/api/aquarium/tank/guardian', async (req, reply) => {
    const player = await requireAuth(req, reply);
    const body = z.object({
      tankIndex: z.number().int().min(1).max(3),
      spiritId: z.string().uuid().nullable(),
    }).parse(req.body ?? {});
    return setTankGuardianSpirit(player.id, body.tankIndex, body.spiritId);
  });

  app.post('/api/aquarium/tank/unlock', async (req, reply) => {
    const player = await requireAuth(req, reply);
    return unlockAquariumTank(player.id);
  });

  app.post('/api/aquarium/tank/expand', async (req, reply) => {
    const player = await requireAuth(req, reply);
    const body = z.object({
      tankIndex: z.number().int().min(1).max(3),
    }).parse(req.body ?? {});
    return expandAquariumTankCapacity(player.id, body.tankIndex);
  });

  app.post('/api/aquarium/settings', async (req, reply) => {
    const player = await requireAuth(req, reply);
    const body = z.object({
      hallName: z.string().min(1).max(32).optional(),
      hallMotto: z.string().max(80).optional(),
      isPublic: z.boolean().optional(),
      tankIndex: z.number().int().min(1).max(3).optional(),
      tankName: z.string().min(1).max(24).optional(),
      themeId: z.string().min(1).max(32).optional(),
    }).parse(req.body ?? {});
    return updateAquariumSettings(player.id, body);
  });

  app.post('/api/aquarium/themes/unlock', async (req, reply) => {
    const player = await requireAuth(req, reply);
    const body = z.object({
      themeId: z.string().min(1).max(32),
    }).parse(req.body ?? {});
    return unlockAquariumTheme(player.id, body.themeId);
  });

  app.post('/api/aquarium/harvest', async (req, reply) => {
    const player = await requireAuth(req, reply);
    return harvestAquariumIncome(player.id);
  });

  app.post('/api/aquarium/shop/buy', async (req, reply) => {
    const player = await requireAuth(req, reply);
    const body = z.object({
      itemId: z.string().min(1).max(48),
    }).parse(req.body ?? {});
    return buyAquariumShopItem(player.id, body.itemId);
  });

  app.post('/api/aquarium/milestones/claim', async (req, reply) => {
    const player = await requireAuth(req, reply);
    const body = z.object({
      milestoneId: z.string().min(1).max(48),
    }).parse(req.body ?? {});
    return claimAquariumMilestone(player.id, body.milestoneId);
  });

  app.get('/api/aquarium/showcase', async (req, reply) => {
    const player = await requireAuth(req, reply);
    const q = (req.query ?? {}) as Record<string, unknown>;
    const sortBy = q.sortBy === 'likes' ? 'likes' : 'score';
    return getAquariumShowcaseLeaderboard(player.id, sortBy, Number(q.limit || 30));
  });

  app.get('/api/aquarium/visit/:playerId', async (req, reply) => {
    const player = await requireAuth(req, reply);
    const hostId = String((req.params as any)?.playerId || '').trim();
    if (!UUID_RE.test(hostId)) {
      throw new AppError('INVALID_PLAYER_ID', '无效的馆主编号。', 400);
    }
    return visitPlayerAquarium(player.id, hostId);
  });

  app.post('/api/aquarium/visit/:playerId/like', async (req, reply) => {
    const player = await requireAuth(req, reply);
    const hostId = String((req.params as any)?.playerId || '').trim();
    if (!UUID_RE.test(hostId)) {
      throw new AppError('INVALID_PLAYER_ID', '无效的馆主编号。', 400);
    }
    return likePlayerAquarium(player.id, hostId);
  });
}
