import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import type { UpdateSongBody } from '../../shared/types.js';
import { env } from '../env.js';
import { adminTokenSecret, verifyAdminToken } from '../lib/auth.js';
import { HttpError } from '../lib/youtube.js';
import { login } from '../services/login.js';
import { deleteSong, next, pause, reorder, reportProgress, replaySong, start, updateSong } from '../services/queue.js';

const loginSchema = z.object({
  password: z.string().min(1, 'Thiếu mật khẩu'),
});

const nextBodySchema = z.object({
  currentSongId: z.string().min(1),
  result: z.enum(['PLAYED', 'SKIPPED', 'ERROR']),
  errorReason: z.string().optional(),
});

const progressSchema = z.object({
  currentSongId: z.string().min(1),
  phase: z.enum(['podcast', 'song']),
  positionSec: z.number().min(0).max(86_400),
  durationSec: z.number().min(1).max(86_400).nullable(),
});

const songIdParamsSchema = z.object({
  id: z.string().min(1),
});

const reorderSchema = z.object({
  ids: z.array(z.string()),
});

export async function adminRoutes(app: FastifyInstance) {
  app.post('/login', async (req) => {
    const { password } = loginSchema.parse(req.body);
    return login(password, req.ip);
  });

  // Tách plugin con để mọi route admin (trừ /login) đều đi qua preHandler kiểm tra Bearer token
  app.register(async (protectedApp) => {
    protectedApp.addHook('preHandler', async (req) => {
      const auth = req.headers.authorization;
      const token = auth?.startsWith('Bearer ') ? auth.slice(7).trim() : '';
      if (!verifyAdminToken(token, adminTokenSecret(env))) {
        throw new HttpError(401, 'Cần đăng nhập admin');
      }
    });

    protectedApp.post('/player/start', async () => {
      return start();
    });

    protectedApp.post('/player/pause', async () => {
      return pause();
    });

    protectedApp.post('/player/next', async (req) => {
      const body = nextBodySchema.parse(req.body);
      return next(body);
    });

    protectedApp.post('/player/progress', async (req, reply) => {
      await reportProgress(progressSchema.parse(req.body));
      return reply.code(204).send();
    });

    protectedApp.patch('/songs/:id', async (req) => {
      const { id } = songIdParamsSchema.parse(req.params);
      return updateSong(id, req.body as UpdateSongBody);
    });

    protectedApp.delete('/songs/:id', async (req, reply) => {
      const { id } = songIdParamsSchema.parse(req.params);
      await deleteSong(id);
      return reply.code(204).send();
    });

    protectedApp.post('/songs/:id/replay', async (req) => {
      const { id } = songIdParamsSchema.parse(req.params);
      return replaySong(id);
    });

    protectedApp.post('/songs/reorder', async (req) => {
      const { ids } = reorderSchema.parse(req.body);
      return reorder(ids);
    });
  });
}
