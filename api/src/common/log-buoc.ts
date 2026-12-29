import { AsyncLocalStorage } from 'node:async_hooks';
import { inspect } from 'node:util';
import type { NestFastifyApplication } from '@nestjs/platform-fastify';

// In từng bước xử lý của mỗi request ra terminal, để vừa chạy vừa đọc code:
//   logBuoc('Service', 'mã video =', youtubeId);
// Tắt bằng LOG_BUOC=false. Chạy test hoặc production thì tự tắt.
interface RequestInfo {
  id: number;
  step: number;
}

// Mỗi request có bộ đếm riêng ⇒ hai request chạy cùng lúc không lẫn số bước của nhau
const store = new AsyncLocalStorage<RequestInfo>();
const infos = new WeakMap<object, RequestInfo>();
let requestCount = 0;

const COLORS: Record<string, number> = {
  Request: 36,
  Guard: 31,
  Controller: 33,
  Service: 35,
  Database: 34,
  Khoá: 91,
  YouTube: 95,
  'Giọng đọc': 96,
};

// Không bao giờ in mật khẩu và token
function hideSecrets(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(hideSecrets);
  if (value === null || typeof value !== 'object') return value;
  return Object.fromEntries(
    Object.entries(value).map(([key, v]) => [
      key,
      /password|token/i.test(key) ? '***' : hideSecrets(v),
    ]),
  );
}

function print(
  info: RequestInfo,
  name: string,
  color: number,
  values: unknown[],
) {
  const text = values
    .map((v) =>
      typeof v === 'string'
        ? v
        : inspect(hideSecrets(v), { colors: true, breakLength: 100 }),
    )
    .join(' ');
  const prefix = `#${info.id} [${++info.step}]`.padEnd(9);
  console.log(`${prefix} \x1b[${color}m${name.padEnd(10)}\x1b[0m ${text}`);
}

export function logBuoc(name: string, ...values: unknown[]) {
  const info = store.getStore();
  if (info) print(info, name, COLORS[name] ?? 37, values);
}

function parsePayload(payload: unknown): unknown {
  if (typeof payload !== 'string') return payload ? '(file tiếng)' : '';
  try {
    const body = JSON.parse(payload) as Record<string, unknown>;
    // StateDTO rất dài ⇒ chỉ in ý chính
    if (Array.isArray(body.queue) && Array.isArray(body.played)) {
      const current = body.current as { title: string } | null;
      return {
        version: body.version,
        mode: (body.player as { mode: string }).mode,
        dangPhat: current?.title ?? null,
        hangCho: (body.queue as { title: string }[]).map((s) => s.title),
        daPhatHomNay: body.played.length,
      };
    }
    return body;
  } catch {
    return payload;
  }
}

export function ganLogBuoc(app: NestFastifyApplication) {
  if (process.env.LOG_BUOC === 'false') return;
  if (process.env.NODE_ENV === 'production') return;
  const fastify = app.getHttpAdapter().getInstance();

  // Chạy sau khi đọc xong body, trước Guard và Controller
  fastify.addHook('preValidation', (req, _reply, done) => {
    // Trang web hỏi /api/state liên tục ⇒ bỏ qua cho đỡ rối
    if (req.url === '/api/state' || req.headers['x-khong-log'] === '1') {
      done();
      return;
    }
    const info = { id: ++requestCount, step: 0 };
    infos.set(req, info);
    store.run(info, () => {
      console.log('');
      logBuoc(
        'Request',
        req.method,
        req.url,
        ...(req.body ? ['body =', req.body] : []),
      );
      done();
    });
  });

  fastify.addHook('onSend', (req, reply, payload, done) => {
    const info = infos.get(req);
    const color = reply.statusCode < 400 ? 32 : 31;
    if (info) {
      print(info, 'Response', color, [
        String(reply.statusCode),
        parsePayload(payload),
      ]);
    }
    done();
  });
}
