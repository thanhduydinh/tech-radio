import { ValidationPipe } from '@nestjs/common';
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import { HttpExceptionFilter } from './common/http-exception.filter.js';

// Dùng chung cho main.ts và test e2e ⇒ app trong test giống hệt app thật
export function setupApp(app: NestFastifyApplication) {
  // mọi route bắt đầu bằng /api — khớp proxy /api của Vite bên web/
  app.setGlobalPrefix('api');
  // FE chạy qua proxy nên cùng origin; bật CORS để gọi thẳng API từ trình duyệt / Postman
  app.enableCors({ origin: ['http://127.0.0.1:5173'] });
  app.useGlobalPipes(new ValidationPipe({ whitelist: true, transform: true }));
  app.useGlobalFilters(new HttpExceptionFilter());
}
