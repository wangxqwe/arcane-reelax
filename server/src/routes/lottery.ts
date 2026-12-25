import { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { requireAuth } from '../services/auth.js';
import {
  getPlayerLotteryOverview,
  joinLotteryEvent,
} from '../services/lottery.js';

export async function registerLotteryRoutes(app: FastifyInstance) {
  app.get('/api/events/lottery/active', async (req, reply) => {
    const player = await requireAuth(req, reply);
    return getPlayerLotteryOverview(player.id);
  });

  app.post('/api/events/lottery/:id/join', async (req, reply) => {
    const player = await requireAuth(req, reply);
    const id = z.string().uuid().parse((req.params as any)?.id);
    return joinLotteryEvent(id, player.id);
  });
}
