import { ValidationPipe } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import {
  FastifyAdapter,
  NestFastifyApplication,
} from '@nestjs/platform-fastify';
import { AppModule } from './app.module.js';
import { HttpExceptionFilter } from './common/http-exception.filter.js';

async function bootstrap() {
  // Fastify thay cho Express (nhanh hơn, giống ems-api)
  const app = await NestFactory.create<NestFastifyApplication>(
    AppModule,
    new FastifyAdapter({ trustProxy: true }),
  );
  // mọi route bắt đầu bằng /api — khớp proxy /api của Vite bên web/
  app.setGlobalPrefix('api');
  // FE chạy qua proxy nên cùng origin; bật CORS để gọi thẳng API từ trình duyệt / Postman
  app.enableCors({ origin: ['http://127.0.0.1:5173'] });
  app.useGlobalPipes(new ValidationPipe({ whitelist: true, transform: true }));
  app.useGlobalFilters(new HttpExceptionFilter());
  await app.listen(3000, '127.0.0.1');
}
await bootstrap();
