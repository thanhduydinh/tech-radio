import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { LIMITS } from '../../shared/types.js';
import { env } from '../env.js';
import { hashIp } from '../lib/auth.js';
import { createRateLimiter } from '../lib/rate-limit.js';
import { fetchOembed, HttpError, parseYoutubeId } from '../lib/youtube.js';
import { addSong, getPodcast, getState } from '../services/queue.js';
import { previewSpeech } from '../tts/index.js';
import { VOICES } from '../tts/voices.js';

const previewQuerySchema = z.object({
  url: z.string().trim().min(1, 'Thiếu link YouTube'),
});

const ttsPreviewSchema = z.object({
  text: z
    .string()
    .trim()
    .min(1, 'Lời nhắn không được để trống')
    .max(LIMITS.podcastText, `Lời nhắn tối đa ${LIMITS.podcastText} ký tự`),
  voiceId: z.string().trim().min(1, 'Thiếu giọng đọc'),
});

const songIdParamsSchema = z.object({
  id: z.string().min(1),
});

const previewLimiter = createRateLimiter(LIMITS.previewPerIpPerMin, 60_000);

export async function publicRoutes(app: FastifyInstance) {
  app.get('/health', async () => {
    return { ok: true };
  });

  app.get('/voices', async () => {
    return VOICES;
  });

  app.get('/state', async (_req, reply) => {
    reply.header('Cache-Control', 'no-store');
    return getState();
  });

  app.get('/youtube/preview', async (req) => {
    const { url } = previewQuerySchema.parse(req.query);
    const id = parseYoutubeId(url);
    if (!id) {
      throw new HttpError(400, 'Link YouTube không hợp lệ');
    }
    return fetchOembed(id);
  });

  app.post('/songs', async (req, reply) => {
    const song = await addSong(req.body, req.ip);
    return reply.code(201).send(song);
  });

  app.post('/tts/preview', async (req, reply) => {
    const { text, voiceId } = ttsPreviewSchema.parse(req.body);
    const ipHash = hashIp(req.ip, env.IP_SALT);
    if (!previewLimiter.hit(ipHash)) {
      throw new HttpError(429, 'Nghe thử quá nhanh, chờ chút nhé');
    }

    const { audio, mime } = await previewSpeech(text, voiceId);
    return reply.type(mime).send(audio);
  });

  app.get('/songs/:id/podcast', async (req, reply) => {
    const { id } = songIdParamsSchema.parse(req.params);
    const { audio, mime } = await getPodcast(id);
    return reply.header('Cache-Control', 'public, max-age=86400').type(mime).send(audio);
  });
}
