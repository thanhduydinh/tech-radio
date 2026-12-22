import Fastify from 'fastify';
import { ZodError } from 'zod';
import { HttpError } from './lib/youtube.js';
import { adminRoutes } from './routes/admin.js';
import { publicRoutes } from './routes/public.js';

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
    // Lỗi phía client do chính Fastify ném (JSON hỏng = 400, body quá lớn = 413, sai Content-Type = 415…):
    // giữ đúng mã 4xx thay vì biến thành 500 "Lỗi máy chủ".
    const status = (err as { statusCode?: number }).statusCode;
    if (status && status >= 400 && status < 500) {
      const msg =
        status === 413 ? 'Dữ liệu gửi lên quá lớn' : status === 400 ? 'Dữ liệu gửi lên không hợp lệ' : (err as Error).message;
      return reply.code(status).send({ error: msg });
    }
    req.log.error(err);
    return reply.code(500).send({ error: 'Lỗi máy chủ' });
  });

  return app;
}

export default buildApp;
