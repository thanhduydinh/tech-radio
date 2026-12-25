import { describe, expect, it } from 'vitest';
import { adminTokenSecret, checkPassword, hashIp, signAdminToken, verifyAdminToken } from './auth.js';

describe('auth helpers', () => {
  const secret = 'super-secret-key';

  it('ký và xác thực admin token hợp lệ', () => {
    const now = 1_700_000_000_000;
    const token = signAdminToken(secret, 60_000, now);
    expect(verifyAdminToken(token, secret, now + 30_000)).toBe(true);
  });

  it('từ chối token hết hạn, sai chữ ký, sai secret hoặc chuỗi rác', () => {
    const now = 1_700_000_000_000;
    const token = signAdminToken(secret, 60_000, now);

    expect(verifyAdminToken(token, secret, now + 60_000)).toBe(false);
    expect(verifyAdminToken(token, secret, now + 60_001)).toBe(false);
    expect(verifyAdminToken(token, 'wrong-secret', now + 1000)).toBe(false);
    expect(verifyAdminToken(`${token}x`, secret, now + 1000)).toBe(false);
    expect(verifyAdminToken('not-a-token', secret, now)).toBe(false);
    expect(verifyAdminToken('', secret, now)).toBe(false);
  });

  it('hashIp ổn định và khác nhau theo salt', () => {
    const h1 = hashIp('192.168.1.10', 'salt-a');
    const h2 = hashIp('192.168.1.10', 'salt-a');
    const h3 = hashIp('192.168.1.10', 'salt-b');
    const h4 = hashIp('192.168.1.11', 'salt-a');

    expect(h1).toHaveLength(32);
    expect(h1).toBe(h2);
    expect(h1).not.toBe(h3);
    expect(h1).not.toBe(h4);
  });

  it('không tự ký được token admin nếu chỉ đoán trúng mật khẩu', () => {
    const real = adminTokenSecret({ ADMIN_PASSWORD: 'mat-khau', IP_SALT: 'chuoi-bi-mat' });
    expect(verifyAdminToken(signAdminToken(real), real)).toBe(true);
    expect(verifyAdminToken(signAdminToken('mat-khau'), real)).toBe(false);
  });

  it('checkPassword so khớp đúng mật khẩu', () => {
    expect(checkPassword('tech-radio-123', 'tech-radio-123')).toBe(true);
    expect(checkPassword('tech-radio-124', 'tech-radio-123')).toBe(false);
    expect(checkPassword('short', 'tech-radio-123')).toBe(false);
    expect(checkPassword('', 'tech-radio-123')).toBe(false);
  });
});
