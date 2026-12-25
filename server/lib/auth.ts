import { createHash, createHmac, timingSafeEqual } from 'node:crypto';

const DEFAULT_TTL_MS = 7 * 24 * 60 * 60 * 1000;

function hmacBase64url(secret: string, data: string): string {
  return createHmac('sha256', secret).update(data).digest('base64url');
}

function sha256Buffer(value: string): Buffer {
  return createHash('sha256').update(value).digest();
}

// Trộn IP_SALT vào khoá ký: nếu chỉ dùng mật khẩu thì có thể tự ký token bằng mật khẩu đoán
// rồi thử thẳng vào API admin, vòng qua giới hạn số lần đăng nhập
export function adminTokenSecret(cfg: { ADMIN_PASSWORD: string; IP_SALT: string }): string {
  return JSON.stringify([cfg.ADMIN_PASSWORD, cfg.IP_SALT]);
}

export function signAdminToken(
  secret: string,
  ttlMs = DEFAULT_TTL_MS,
  now = Date.now(),
): string {
  const exp = now + ttlMs;
  const sig = hmacBase64url(secret, String(exp));
  return `${exp}.${sig}`;
}

export function verifyAdminToken(
  token: string,
  secret: string,
  now = Date.now(),
): boolean {
  if (!token) return false;
  const parts = token.split('.');
  if (parts.length !== 2) return false;

  const [expStr, sig] = parts;
  if (!/^\d+$/.test(expStr) || !sig) return false;

  const exp = Number(expStr);
  if (!Number.isSafeInteger(exp) || exp <= now) return false;

  const expectedSig = hmacBase64url(secret, expStr);
  const actualBuf = Buffer.from(sig, 'utf8');
  const expectedBuf = Buffer.from(expectedSig, 'utf8');

  // Dùng timingSafeEqual để tránh timing attack làm lộ từng byte chữ ký
  if (actualBuf.length !== expectedBuf.length) return false;
  return timingSafeEqual(actualBuf, expectedBuf);
}

export function hashIp(ip: string, salt: string): string {
  // Không lưu IP thô (dữ liệu cá nhân) — chỉ lưu hash một chiều có salt để đếm rate-limit
  return createHash('sha256').update(`${salt}:${ip}`).digest('hex').slice(0, 32);
}

export function checkPassword(input: string, expected: string): boolean {
  // Hash SHA-256 trước khi timingSafeEqual để độ dài buffer luôn cố định (32 byte), tránh lộ độ dài mật khẩu
  const inputHash = sha256Buffer(input);
  const expectedHash = sha256Buffer(expected);
  return timingSafeEqual(inputHash, expectedHash);
}
