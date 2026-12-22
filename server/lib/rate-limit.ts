// Trên Vercel mỗi serverless instance có bộ nhớ riêng ⇒ rate-limit bộ nhớ chỉ mang tính "cố gắng" (best-effort),
// đủ dùng cho nút nghe thử; giới hạn thêm bài hát được đếm chính xác trong DB.
export function createRateLimiter(limit: number, windowMs: number) {
  const hits = new Map<string, number[]>();

  return {
    hit(key: string, now = Date.now()): boolean {
      const cutoff = now - windowMs;
      const prev = hits.get(key) ?? [];
      const recent = prev.filter((ts) => ts > cutoff);

      if (recent.length >= limit) {
        hits.set(key, recent);
        return false;
      }

      recent.push(now);
      hits.set(key, recent);
      return true;
    },
  };
}
