import { randomUUID } from 'node:crypto';
import type { IncomingMessage } from 'node:http';
import { Logger } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import {
  FastifyAdapter,
  NestFastifyApplication,
} from '@nestjs/platform-fastify';
import { AppModule } from './app.module.js';
import { ganLogBuoc } from './common/log-buoc.js';
import { setupApp } from './setup-app.js';

async function bootstrap() {
  // Fastify thay cho Express (nhanh hơn, giống ems-api)
  const app = await NestFactory.create<NestFastifyApplication>(
    AppModule,
    new FastifyAdapter({
      trustProxy: true,
      // Client gửi x-request-id hợp lệ thì dùng lại, không thì tự tạo.
      // Chỉ nhận ký tự an toàn để không ai chèn được dòng giả vào log
      genReqId: (req: IncomingMessage) => {
        const fromClient = req.headers['x-request-id'];
        return typeof fromClient === 'string' &&
          /^[\w.-]{1,100}$/.test(fromClient)
          ? fromClient
          : randomUUID();
      },
    }),
  );
  setupApp(app);
  ganLogBuoc(app); // in từng bước xử lý để vừa chạy vừa đọc code

  // Mỗi request 1 dòng log. KHÔNG log body (có mật khẩu) và header authorization
  const http = new Logger('HTTP');
  const fastify = app.getHttpAdapter().getInstance();
  fastify.addHook('onRequest', async (req, reply) => {
    reply.header('x-request-id', req.id);
  });
  fastify.addHook('onResponse', async (req, reply) => {
    http.log(
      `[${req.id}] ${req.method} ${req.url} ${reply.statusCode} - ${Math.round(reply.elapsedTime)}ms`,
    );
  });

  app.enableShutdownHooks(); // Ctrl+C / SIGTERM ⇒ TypeORM đóng kết nối rồi mới thoát
  await app.listen(3000, process.env.HOST ?? '127.0.0.1'); // trong container: HOST=0.0.0.0
}
await bootstrap();
