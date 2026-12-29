import {
  CanActivate,
  ExecutionContext,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import type { FastifyRequest } from 'fastify';
import { logBuoc } from '../common/log-buoc.js';

@Injectable()
export class AdminGuard implements CanActivate {
  constructor(private readonly jwtService: JwtService) {}

  async canActivate(ctx: ExecutionContext): Promise<boolean> {
    const req = ctx
      .switchToHttp()
      .getRequest<FastifyRequest & { admin?: unknown }>();
    const [type, token] = (req.headers.authorization ?? '').split(' ');
    if (type !== 'Bearer' || !token) {
      logBuoc('Guard', 'không có token → chặn');
      throw new UnauthorizedException('Cần đăng nhập admin');
    }
    try {
      // sai chữ ký / hết hạn 7 ngày / chuỗi rác ⇒ verifyAsync ném lỗi
      req.admin = await this.jwtService.verifyAsync(token);
      logBuoc('Guard', 'token đúng → cho qua');
      return true;
    } catch {
      logBuoc('Guard', 'token sai hoặc hết hạn → chặn');
      throw new UnauthorizedException('Cần đăng nhập admin');
    }
  }
}
