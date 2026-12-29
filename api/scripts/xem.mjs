// npm run xem: gửi từng request tới server đang chạy (npm run start:dev). Mỗi lần nhấn Enter là một bước.
// Nhìn log ở terminal chạy server, rồi mở file được nhắc để đọc.
import { createInterface } from 'node:readline/promises';

process.loadEnvFile('.env');
const BASE = 'http://127.0.0.1:3000/api';
const NAME = 'Xem thử';
const VIDEO_A = 'https://www.youtube.com/watch?v=dQw4w9WgXcQ';
const VIDEO_B = 'https://youtu.be/9bZkp7q19f0';
let token = '';

// Mỗi lần chạy giả làm vài máy khác nhau, để không vướng giới hạn 3 bài / 10 phút / IP
const rnd = () => Math.floor(Math.random() * 254) + 1;
const newIp = () => `10.${rnd()}.${rnd()}.${rnd()}`;
const ME = newIp();

async function call(method, path, body, { quiet = false, auth = true, ip = ME } = {}) {
  const res = await fetch(BASE + path, {
    method,
    headers: {
      'x-forwarded-for': ip,
      ...(body ? { 'Content-Type': 'application/json' } : {}),
      ...(auth && token ? { Authorization: `Bearer ${token}` } : {}),
      ...(quiet ? { 'x-khong-log': '1' } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  return { status: res.status, data: text ? JSON.parse(text) : null };
}

function tomTat(d) {
  if (d?.error) return d.error;
  if (d?.queue) return `đang phát: ${d.current?.title ?? '(không có)'} | hàng chờ: ${d.queue.length} bài`;
  if (d?.token) return '(đã nhận token)';
  return d?.title ?? JSON.stringify(d);
}

const rl = process.stdin.isTTY ? createInterface({ input: process.stdin, output: process.stdout }) : null;
let n = 0;
async function step(title, file, run) {
  console.log(`\n\x1b[1m${++n}. ${title}\x1b[0m\n   Đọc: \x1b[36m${file}\x1b[0m`);
  if (rl) await rl.question('   Nhấn Enter để gửi... ');
  for (const res of [await run()].flat()) {
    console.log(`   \x1b[${res.status < 400 ? 32 : 31}m=> ${res.status}\x1b[0m ${tomTat(res.data)}`);
  }
}

// Bỏ các bài "Xem thử" còn lại trong hàng chờ, không đụng bài khác
async function donDep() {
  const q = { quiet: true };
  const { data } = await call('GET', '/state', null, q);
  for (const s of data.queue.filter((x) => x.requesterName === NAME)) await call('DELETE', `/admin/songs/${s.id}`, null, q);
  if (data.current?.requesterName === NAME) {
    await call('POST', '/admin/player/next', { currentSongId: data.current.id, result: 'SKIPPED' }, q);
  }
}

try {
  const password = process.env.ADMIN_PASSWORD;
  const logged = await call('POST', '/admin/login', { password }, { quiet: true });
  token = logged.data.token;
  if (!token) throw new Error(`Không đăng nhập được: ${logged.data.error}`);
  await donDep();
  await call('POST', '/admin/player/pause', null, { quiet: true });

  const song = (url, more = {}) => ({ url, requesterName: NAME, ...more });
  await step('Kiểm server và database', 'src/app.controller.ts, src/app.service.ts', () => call('GET', '/health'));
  await step('Thiếu tên người gửi: DTO chặn, chưa vào tới Controller', 'src/radio/dto/add-song.dto.ts', () => call('POST', '/songs', { url: VIDEO_A }));
  await step('Link không phải YouTube: Service chặn ở bước 1', 'src/radio/youtube.util.ts', () => call('POST', '/songs', song('https://google.com')));
  await step('Gửi bài kèm lời nhắn: đi hết các bước', 'src/radio/songs.service.ts, hàm addSong', () =>
    call('POST', '/songs', song(VIDEO_A, { podcastText: 'Chúc cả nhà một ngày vui vẻ' })));
  await step('Gửi lại đúng bài đó: trùng', 'src/radio/songs.service.ts, bước 6', () => call('POST', '/songs', song(VIDEO_A)));
  await step('Hai người gửi cùng một bài cùng lúc: chỉ một người được', 'src/radio/player-lock.ts', () =>
    Promise.all([1, 2].map(() => call('POST', '/songs', song(VIDEO_B), { ip: newIp() }))));
  await step('Bấm phát mà không có token: Guard chặn', 'src/auth/admin.guard.ts', () => call('POST', '/admin/player/start', null, { auth: false }));
  await step('Đăng nhập sai mật khẩu', 'src/auth/auth.service.ts', () => call('POST', '/admin/login', { password: 'sai-mat-khau' }));
  await step('Đăng nhập đúng', 'src/auth/auth.service.ts', () => call('POST', '/admin/login', { password }));
  let state;
  await step('Bấm phát: lấy bài đầu hàng chờ', 'src/radio/player.service.ts, hàm start', async () => (state = await call('POST', '/admin/player/start')));
  const next = () => call('POST', '/admin/player/next', { currentSongId: state.data.current.id, result: 'PLAYED' });
  await step('Hết bài: chuyển bài kế tiếp', 'src/radio/player.service.ts, hàm next', next);
  await step('Gửi lại đúng lệnh vừa rồi: không bị nhảy thêm bài', 'src/radio/player.service.ts, đầu hàm next', next);
  await donDep();
  await call('POST', '/admin/player/pause', null, { quiet: true });
  console.log('\nXong. Đã dọn các bài xem thử khỏi hàng chờ.\n');
} catch (err) {
  console.log(err.cause?.code === 'ECONNREFUSED' ? '\nServer chưa chạy. Mở terminal khác và gõ: npm run start:dev\n' : `\nLỗi: ${err.message}\n`);
  process.exitCode = 1;
} finally {
  rl?.close();
}
