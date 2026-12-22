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
      // Lỗi Fastify (JSON hỏng, body quá lớn...) không phải HttpException nhưng
      // có statusCode 4xx ⇒ giữ status đó, chỉ báo câu chung chung
      const code = (exception as { statusCode?: unknown } | null)?.statusCode;
      if (typeof code === 'number' && code >= 400 && code < 500) {
        status = code;
        message = 'Yêu cầu không hợp lệ';
      } else {
        console.error(exception);
      }
    }

    reply.status(status).send({ error: message });
  }
}
