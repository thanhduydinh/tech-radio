import {
  CanActivate,
  ExecutionContext,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import type { FastifyRequest } from 'fastify';

@Injectable()
export class AdminGuard implements CanActivate {
  constructor(private readonly jwtService: JwtService) {}

  async canActivate(ctx: ExecutionContext): Promise<boolean> {
    const req = ctx
      .switchToHttp()
      .getRequest<FastifyRequest & { admin?: unknown }>();
    const [type, token] = (req.headers.authorization ?? '').split(' ');
    if (type !== 'Bearer' || !token) {
      throw new UnauthorizedException('Cần đăng nhập admin');
    }
    try {
      // sai chữ ký / hết hạn 7 ngày / chuỗi rác ⇒ verifyAsync ném lỗi
      req.admin = await this.jwtService.verifyAsync(token);
      return true;
    } catch {
      throw new UnauthorizedException('Cần đăng nhập admin');
    }
  }
}
