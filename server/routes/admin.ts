import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import type { UpdateSongBody } from '../../shared/types.js';
import { env } from '../env.js';
import { checkPassword, signAdminToken, verifyAdminToken } from '../lib/auth.js';
import { HttpError } from '../lib/youtube.js';
import { deleteSong, next, pause, reorder, start, updateSong } from '../services/queue.js';

const loginSchema = z.object({
  password: z.string().min(1, 'Thiếu mật khẩu'),
});

const nextBodySchema = z.object({
  currentSongId: z.string().min(1),
  result: z.enum(['PLAYED', 'SKIPPED', 'ERROR']),
  errorReason: z.string().optional(),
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
    if (!checkPassword(password, env.ADMIN_PASSWORD)) {
      throw new HttpError(401, 'Sai mật khẩu');
    }
    return { token: signAdminToken(env.ADMIN_PASSWORD) };
  });

  // Tách plugin con để mọi route admin (trừ /login) đều đi qua preHandler kiểm tra Bearer token
  app.register(async (protectedApp) => {
    protectedApp.addHook('preHandler', async (req) => {
      const auth = req.headers.authorization;
      const token = auth?.startsWith('Bearer ') ? auth.slice(7).trim() : '';
      if (!verifyAdminToken(token, env.ADMIN_PASSWORD)) {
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

    protectedApp.patch('/songs/:id', async (req) => {
      const { id } = songIdParamsSchema.parse(req.params);
      return updateSong(id, req.body as UpdateSongBody);
    });

    protectedApp.delete('/songs/:id', async (req, reply) => {
      const { id } = songIdParamsSchema.parse(req.params);
      await deleteSong(id);
      return reply.code(204).send();
    });

    protectedApp.post('/songs/reorder', async (req) => {
      const { ids } = reorderSchema.parse(req.body);
      return reorder(ids);
    });
  });
}
