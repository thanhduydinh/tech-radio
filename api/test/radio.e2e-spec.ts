import { randomUUID } from 'node:crypto';
import {
  FastifyAdapter,
  NestFastifyApplication,
} from '@nestjs/platform-fastify';
import { Test } from '@nestjs/testing';
import { DataSource } from 'typeorm';
import { AppModule } from '../src/app.module.js';
import { YoutubeService } from '../src/radio/youtube.service.js';
import { setupApp } from '../src/setup-app.js';
import { TTS_PROVIDER } from '../src/tts/tts.interface.js';

// Bản giả: trả dữ liệu cố định, không lên mạng
const fetchOembed = vi.fn(async (youtubeId: string) => ({
  youtubeId,
  title: 'Bài giả ' + youtubeId,
  channel: 'Kênh giả',
  thumbnailUrl: 'https://img.test/' + youtubeId,
}));
const synthesize = vi.fn(async (text: string) => ({
  audio: Buffer.from('RIFF' + text),
  mime: 'audio/wav',
}));

// video số n ⇒ id 11 ký tự: testvideo01, testvideo02…
const ytUrl = (n: number) =>
  'https://youtu.be/testvideo' + String(n).padStart(2, '0');

describe('Tech Radio (e2e)', () => {
  let app: NestFastifyApplication;
  let ipNo = 0;

  const nextIp = () => '10.0.0.' + ++ipNo;

  // Mặc định mỗi lần gửi 1 IP khác ⇒ không dính giới hạn 3 bài / 10 phút
  const addSong = (
    n: number,
    extra: Record<string, string> = {},
    ip = nextIp(),
  ) =>
    app.inject({
      method: 'POST',
      url: '/api/songs',
      headers: { 'x-forwarded-for': ip },
      payload: { url: ytUrl(n), requesterName: 'Kiểm tra E2E', ...extra },
    });

  const login = (password = process.env.ADMIN_PASSWORD, ip = nextIp()) =>
    app.inject({
      method: 'POST',
      url: '/api/admin/login',
      headers: { 'x-forwarded-for': ip },
      payload: { password },
    });

  // Gọi API admin kèm token mới
  const admin = async (
    method: 'POST' | 'PATCH' | 'DELETE',
    path: string,
    payload?: object,
  ) => {
    const token = (await login()).json().token as string;
    return app.inject({
      method,
      url: '/api/admin' + path,
      headers: { authorization: 'Bearer ' + token },
      payload,
    });
  };

  const getState = async () =>
    (await app.inject({ method: 'GET', url: '/api/state' })).json();

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(YoutubeService)
      .useValue({ fetchOembed })
      .overrideProvider(TTS_PROVIDER)
      .useValue({ synthesize })
      .compile();
    app = moduleRef.createNestApplication<NestFastifyApplication>(
      new FastifyAdapter({ trustProxy: true }),
    );
    setupApp(app);
    await app.init();
    await app.getHttpAdapter().getInstance().ready();

    // Chốt an toàn: beforeEach xoá sạch bảng, không bao giờ được chạy trên DB dev
    const [{ db }] = await app
      .get(DataSource)
      .query('SELECT current_database() AS db');
    if (!db.endsWith('_test')) throw new Error('Đang trỏ nhầm DB: ' + db);
  });

  // Dọn TRƯỚC mỗi ca: lần chạy trước có bị ngắt giữa chừng cũng không ảnh hưởng
  beforeEach(async () => {
    const ds = app.get(DataSource);
    await ds.query(
      "UPDATE player_state SET mode = 'STOPPED', current_song_id = NULL, started_at = NULL WHERE id = 1",
    );
    await ds.query('DELETE FROM songs');
    await ds.query('DELETE FROM login_failures');
    vi.clearAllMocks();
  });

  afterAll(async () => {
    await app?.close();
  });

  describe('gửi bài', () => {
    it('hợp lệ ⇒ 201, lưu đủ tên bài, kênh, ảnh bìa', async () => {
      const res = await addSong(1);
      expect(res.statusCode).toBe(201);
      expect(res.json()).toMatchObject({
        status: 'QUEUED',
        position: 1,
        title: 'Bài giả testvideo01',
        channel: 'Kênh giả',
        thumbnailUrl: 'https://img.test/testvideo01',
        podcastUrl: null,
      });
      expect(res.json()).not.toHaveProperty('ipHash');
      expect(synthesize).not.toHaveBeenCalled();
      expect((await getState()).queue).toHaveLength(1);
    });

    it('trùng bài đang chờ ⇒ 409', async () => {
      await addSong(1);
      const res = await addSong(1);
      expect(res.statusCode).toBe(409);
      expect(res.json()).toEqual({ error: 'Bài này đã có trong hàng chờ' });
    });

    it('4 người gửi cùng một link cùng lúc ⇒ chỉ 1 bài vào hàng', async () => {
      const results = await Promise.all([1, 1, 1, 1].map((n) => addSong(n)));
      const codes = results.map((r) => r.statusCode).toSorted((a, b) => a - b);
      expect(codes).toEqual([201, 409, 409, 409]);
    });

    it('link không phải YouTube ⇒ 400, không gọi YouTube', async () => {
      const res = await addSong(1, { url: 'https://google.com' });
      expect(res.statusCode).toBe(400);
      expect(fetchOembed).not.toHaveBeenCalled();
    });

    it('bài thứ 4 trong 10 phút từ cùng IP ⇒ 429', async () => {
      const ip = nextIp();
      for (const n of [1, 2, 3]) {
        expect((await addSong(n, {}, ip)).statusCode).toBe(201);
      }
      expect((await addSong(4, {}, ip)).statusCode).toBe(429);
    });
  });

  describe('giọng đọc', () => {
    it('gửi kèm lời nhắn ⇒ có podcastUrl, tải về đúng file âm thanh', async () => {
      const song = (await addSong(1, { podcastText: 'chao' })).json();
      expect(song).not.toHaveProperty('podcastAudio');

      const res = await app.inject({ method: 'GET', url: song.podcastUrl });
      expect(res.statusCode).toBe(200);
      expect(res.headers['content-type']).toBe('audio/wav');
      expect(res.headers['cache-control']).toContain('max-age=86400');
      expect(res.body).toBe('RIFFchao');
    });

    it('bài không có lời nhắn ⇒ 404', async () => {
      const { id } = (await addSong(1)).json();
      const url = `/api/songs/${id}/podcast`;
      expect((await app.inject({ method: 'GET', url })).statusCode).toBe(404);
    });

    it('nghe thử: 10 lần được, lần 11 ⇒ 429', async () => {
      const ip = nextIp();
      const codes: number[] = [];
      for (let i = 0; i < 11; i++) {
        const res = await app.inject({
          method: 'POST',
          url: '/api/tts/preview',
          headers: { 'x-forwarded-for': ip },
          payload: { text: 'a', voiceId: 'vi-VN-HoaiMyNeural' },
        });
        codes.push(res.statusCode);
      }
      expect(codes).toEqual([...Array(10).fill(200), 429]);
    });
  });

  describe('sửa bài', () => {
    it('đổi lời nhắn ⇒ tạo tiếng mới và podcastUrl mới; xoá trắng ⇒ null', async () => {
      const song = (await addSong(1, { podcastText: 'cu' })).json();

      const edited = await admin('PATCH', '/songs/' + song.id, {
        podcastText: 'moi',
      });
      expect(edited.statusCode).toBe(200);
      const { podcastUrl } = edited.json();
      expect(podcastUrl).not.toBe(song.podcastUrl);
      const audio = await app.inject({ method: 'GET', url: podcastUrl });
      expect(audio.body).toBe('RIFFmoi');

      const cleared = await admin('PATCH', '/songs/' + song.id, {
        podcastText: null,
      });
      expect(cleared.json()).toMatchObject({
        podcastText: null,
        voiceId: null,
        podcastUrl: null,
      });
    });

    it('chỉ đổi tên ⇒ giữ audio, không gọi máy đọc lại', async () => {
      const song = (await addSong(1, { podcastText: 'cu' })).json();
      const res = await admin('PATCH', '/songs/' + song.id, {
        requesterName: 'Tên mới',
      });
      expect(res.json()).toMatchObject({
        requesterName: 'Tên mới',
        podcastText: 'cu',
      });
      expect(synthesize).toHaveBeenCalledTimes(1);
    });
  });

  describe('đăng nhập', () => {
    it('route admin không có token ⇒ 401', async () => {
      const res = await app.inject({
        method: 'POST',
        url: '/api/admin/player/start',
      });
      expect(res.statusCode).toBe(401);
    });

    it('sai 5 lần ⇒ khoá IP đó, kể cả mật khẩu đúng; IP khác vẫn vào được', async () => {
      const ip = nextIp();
      // gửi cùng lúc: khoá theo IP phải đếm đủ, không lọt lần nào
      const results = await Promise.all(
        Array.from({ length: 7 }, () => login('sai', ip)),
      );
      const codes = results.map((r) => r.statusCode).toSorted((a, b) => a - b);
      expect(codes).toEqual([401, 401, 401, 401, 401, 429, 429]);
      expect((await login(undefined, ip)).statusCode).toBe(429);
      expect((await login()).statusCode).toBe(200);
    });
  });

  describe('máy phát', () => {
    it('next với id lạ ⇒ không đổi bài đang phát', async () => {
      await addSong(1);
      await addSong(2);
      const before = (await admin('POST', '/player/start')).json();
      const res = await admin('POST', '/player/next', {
        currentSongId: randomUUID(),
        result: 'SKIPPED',
      });
      expect(res.statusCode).toBe(200);
      expect(res.json().player.currentSongId).toBe(before.player.currentSongId);
    });

    it('4 lệnh next cùng lúc ⇒ chỉ bỏ qua đúng 1 bài', async () => {
      for (const n of [1, 2, 3, 4]) await addSong(n);
      const { player } = (await admin('POST', '/player/start')).json();
      const next = () =>
        admin('POST', '/player/next', {
          currentSongId: player.currentSongId,
          result: 'SKIPPED',
        });
      const results = await Promise.all([next(), next(), next(), next()]);
      expect(results.map((r) => r.statusCode)).toEqual([200, 200, 200, 200]);

      const rows: { status: string; n: number }[] = await app
        .get(DataSource)
        .query('SELECT status, count(*)::int AS n FROM songs GROUP BY status');
      expect(Object.fromEntries(rows.map((r) => [r.status, r.n]))).toEqual({
        SKIPPED: 1,
        PLAYING: 1,
        QUEUED: 2,
      });
    });

    it('phát hết hàng chờ ⇒ bài gửi sau tự phát', async () => {
      await addSong(1);
      const { player } = (await admin('POST', '/player/start')).json();
      const ended = await admin('POST', '/player/next', {
        currentSongId: player.currentSongId,
        result: 'PLAYED',
      });
      expect(ended.json()).toMatchObject({
        current: null,
        player: { mode: 'PLAYING', currentSongId: null },
      });

      const song = (await addSong(2)).json();
      expect(song.status).toBe('PLAYING');
      expect((await getState()).current.id).toBe(song.id);
    });

    it('xoá bài đang phát ⇒ 409', async () => {
      await addSong(1);
      const { player } = (await admin('POST', '/player/start')).json();
      const res = await admin('DELETE', '/songs/' + player.currentSongId);
      expect(res.statusCode).toBe(409);
    });
  });
});
