import { LIMITS } from '../../shared/types.js';
import { prisma } from '../db.js';
import { env } from '../env.js';
import { adminTokenSecret, checkPassword, hashIp, signAdminToken } from '../lib/auth.js';
import { HttpError } from '../lib/youtube.js';

const LOCK_MS = LIMITS.loginLockMinutes * 60_000;

// Đếm trong DB (không phải bộ nhớ) vì trên Vercel mỗi instance có bộ nhớ riêng và hay bị khởi động lại
export async function login(password: string, ip: string): Promise<{ token: string }> {
  const ipHash = hashIp(ip, env.IP_SALT);

  const result = await prisma.$transaction(async (tx) => {
    // Xếp hàng các lần thử cùng IP: gửi 100 request song song cũng không vượt được giới hạn
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${ipHash}, 0))`;
    const now = Date.now();
    await tx.loginFailure.deleteMany({ where: { createdAt: { lte: new Date(now - LOCK_MS) } } });

    const failures = await tx.loginFailure.findMany({
      where: { ipHash },
      orderBy: { createdAt: 'desc' },
      take: LIMITS.loginMaxFailures,
      select: { createdAt: true },
    });
    // Đang khoá thì từ chối cả mật khẩu đúng, nếu không kẻ dò vẫn biết mình đoán trúng
    if (failures.length >= LIMITS.loginMaxFailures) {
      const oldest = failures[failures.length - 1].createdAt.getTime();
      return { ok: false as const, waitMs: oldest + LOCK_MS - now };
    }

    if (!checkPassword(password, env.ADMIN_PASSWORD)) {
      await tx.loginFailure.create({ data: { ipHash, createdAt: new Date(now) } });
      return { ok: false as const, left: LIMITS.loginMaxFailures - failures.length - 1 };
    }
    await tx.loginFailure.deleteMany({ where: { ipHash } });
    return { ok: true as const };
  });

  // Ném lỗi NGOÀI transaction: ném bên trong thì dòng vừa ghi bị rollback, không đếm được lần sai
  if (result.ok) return { token: signAdminToken(adminTokenSecret(env)) };
  if (result.waitMs !== undefined) {
    const minutes = Math.max(1, Math.ceil(result.waitMs / 60_000));
    throw new HttpError(429, `Nhập sai quá nhiều lần, thử lại sau ${minutes} phút`);
  }
  throw new HttpError(
    401,
    result.left > 0
      ? `Sai mật khẩu, còn ${result.left} lần thử`
      : `Sai mật khẩu, tạm khoá ${LIMITS.loginLockMinutes} phút`,
  );
}
