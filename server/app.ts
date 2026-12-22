import Fastify from 'fastify';
import { ZodError } from 'zod';
import { HttpError } from './lib/youtube';
import { adminRoutes } from './routes/admin';
import { publicRoutes } from './routes/public';

export function buildApp() {
  const app = Fastify({
    logger: true,
    // Tin cậy X-Forwarded-For từ proxy / Vercel để req.ip phản ánh đúng IP client khi rate-limit
    trustProxy: true,
    bodyLimit: 64 * 1024,
  });

  app.register(publicRoutes, { prefix: '/api' });
  app.register(adminRoutes, { prefix: '/api/admin' });

  app.setErrorHandler((err, req, reply) => {
    if (err instanceof HttpError) {
      return reply.code(err.status).send({ error: err.message });
    }
    if (err instanceof ZodError) {
      return reply.code(400).send({ error: err.errors[0]?.message ?? 'Dữ liệu không hợp lệ' });
    }
    req.log.error(err);
    return reply.code(500).send({ error: 'Lỗi máy chủ' });
  });

  return app;
}

export default buildApp;
