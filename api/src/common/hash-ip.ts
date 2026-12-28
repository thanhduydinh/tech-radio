import { createHash } from 'node:crypto';

// Không lưu IP thô: chỉ lưu bản băm một chiều có salt, đủ để đếm số lần theo từng IP
export function hashIp(ip: string | undefined, salt: string): string {
  return createHash('sha256')
    .update(salt + ':' + (ip || 'unknown'))
    .digest('hex')
    .slice(0, 32);
}
