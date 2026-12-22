import { describe, expect, it } from 'vitest';
import { createRateLimiter } from './rate-limit.js';

describe('createRateLimiter', () => {
  it('cho phép đủ limit lần trong cửa sổ, chặn lần kế và mở lại khi hết cửa sổ', () => {
    const limiter = createRateLimiter(3, 10_000);
    const t0 = 1_000_000;

    expect(limiter.hit('ip1', t0)).toBe(true);
    expect(limiter.hit('ip1', t0 + 1000)).toBe(true);
    expect(limiter.hit('ip1', t0 + 2000)).toBe(true);
    expect(limiter.hit('ip1', t0 + 3000)).toBe(false);

    // Key khác không bị ảnh hưởng
    expect(limiter.hit('ip2', t0 + 3000)).toBe(true);

    // Qua cửa sổ 10s của lần hit đầu tiên (t0)
    expect(limiter.hit('ip1', t0 + 10_001)).toBe(true);
    expect(limiter.hit('ip1', t0 + 10_500)).toBe(false);
  });
});
