import {
  ArgumentsHost,
  Catch,
  ExceptionFilter,
  HttpException,
} from '@nestjs/common';
import type { FastifyReply } from 'fastify';

@Catch()
export class HttpExceptionFilter implements ExceptionFilter {
  catch(exception: unknown, host: ArgumentsHost) {
    const reply = host.switchToHttp().getResponse<FastifyReply>();
    let status = 500;
    let message = 'Lỗi máy chủ';

    if (exception instanceof HttpException) {
      status = exception.getStatus();
      const body = exception.getResponse();

      if (typeof body === 'string') {
        message = body;
      } else if (typeof body === 'object' && body !== null) {
        const m = (body as { message?: string | string[] }).message;
        // ValidationPipe trả mảng lỗi ⇒ gộp hết thành 1 chuỗi để người dùng sửa một lần
        message = Array.isArray(m) ? m.join('. ') || message : (m ?? message);
      }
    } else {
      console.error(exception);
    }

    reply.status(status).send({ error: message });
  }
}
