import {
  HttpException,
  HttpStatus,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { createHash, timingSafeEqual } from 'node:crypto';
import { DataSource, LessThanOrEqual } from 'typeorm';
import { hashIp } from '../common/hash-ip.js';
import { logBuoc } from '../common/log-buoc.js';
import { LoginFailure } from './login-failure.entity.js';

const MAX_FAILURES = 5; // lần nhập sai
const LOCK_MINUTES = 15;
const LOCK_MS = LOCK_MINUTES * 60_000;

const sha256 = (s: string) => createHash('sha256').update(s).digest();

@Injectable()
export class AuthService {
  constructor(
    private readonly config: ConfigService,
    private readonly jwtService: JwtService,
    private readonly ds: DataSource,
  ) {}

  checkPassword(input: string): boolean {
    const expected = this.config.getOrThrow<string>('ADMIN_PASSWORD');
    return timingSafeEqual(sha256(input), sha256(expected));
  }

  async login(password: string, ip: string) {
    const ipHash = hashIp(ip, this.config.getOrThrow<string>('IP_SALT'));

    const result = await this.ds.transaction(async (manager) => {
      // Xếp hàng các lần thử cùng IP: gửi 100 request cùng lúc cũng không vượt được giới hạn
      await manager.query(
        'SELECT pg_advisory_xact_lock(hashtextextended($1, 0))',
        [ipHash],
      );
      const now = Date.now();
      await manager.delete(LoginFailure, {
        createdAt: LessThanOrEqual(new Date(now - LOCK_MS)),
      });
      const failures = await manager.find(LoginFailure, {
        where: { ipHash },
        order: { createdAt: 'ASC' },
      });

      logBuoc('Database', 'số lần sai trong 15 phút:', failures.length);

      // Đang khoá thì từ chối cả mật khẩu đúng, nếu không kẻ dò vẫn biết mình đoán trúng
      if (failures.length >= MAX_FAILURES) {
        const waitMs = failures[0].createdAt.getTime() + LOCK_MS - now;
        return { status: 'locked' as const, waitMs };
      }
      if (!this.checkPassword(password)) {
        logBuoc('Database', 'sai mật khẩu → ghi thêm 1 lần sai');
        await manager.insert(LoginFailure, { ipHash });
        return {
          status: 'wrong' as const,
          left: MAX_FAILURES - failures.length - 1,
        };
      }
      logBuoc('Service', 'đúng mật khẩu → xoá các lần sai, phát token');
      await manager.delete(LoginFailure, { ipHash });
      return { status: 'ok' as const };
    });

    // Ném lỗi NGOÀI transaction: ném bên trong thì dòng vừa ghi bị rollback, không đếm được
    if (result.status === 'locked') {
      const minutes = Math.max(1, Math.ceil(result.waitMs / 60_000));
      throw new HttpException(
        `Nhập sai quá nhiều lần, thử lại sau ${minutes} phút`,
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }
    if (result.status === 'wrong') {
      throw new UnauthorizedException(
        result.left > 0
          ? `Sai mật khẩu, còn ${result.left} lần thử`
          : `Sai mật khẩu, tạm khoá ${LOCK_MINUTES} phút`,
      );
    }
    return { token: await this.jwtService.signAsync({ role: 'admin' }) };
  }
}
