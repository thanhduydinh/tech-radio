import { Injectable, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { createHash, timingSafeEqual } from 'crypto';

const sha256 = (s: string) => createHash('sha256').update(s).digest();

@Injectable()
export class AuthService {
  constructor(
    private readonly config: ConfigService,
    private readonly jwtService: JwtService,
  ) {}
  checkPassword(input: string): boolean {
    const expected = this.config.getOrThrow<string>('ADMIN_PASSWORD');
    return timingSafeEqual(sha256(input), sha256(expected));
  }

  async login(password: string) {
    if (!this.checkPassword(password)) {
      throw new UnauthorizedException('Sai mật khẩu');
    }

    return { token: await this.jwtService.signAsync({ role: 'admin' }) };
  }
}
