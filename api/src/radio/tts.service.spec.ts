import { Readable } from 'node:stream';
import {
  BadGatewayException,
  BadRequestException,
  Logger,
} from '@nestjs/common';
import type { ConfigService } from '@nestjs/config';
import { vi } from 'vitest';

const h = vi.hoisted(() => ({
  setMetadata: vi.fn(),
  close: vi.fn(),
  toStream: vi.fn(),
  created: 0,
}));

vi.mock('msedge-tts', () => ({
  OUTPUT_FORMAT: {
    AUDIO_24KHZ_48KBITRATE_MONO_MP3: 'audio-24khz-48kbitrate-mono-mp3',
  },
  MsEdgeTTS: class {
    constructor() {
      h.created++;
    }
    setMetadata = h.setMetadata;
    close = h.close;
    toStream = h.toStream;
  },
}));

const { TtsService, splitText } = await import('./tts.service.js');

const streamOf = (...parts: string[]) => ({
  audioStream: Readable.from(parts.map((p) => Buffer.from(p))),
});
const brokenStream = () => ({
  audioStream: new Readable({
    read() {
      this.destroy(new Error('Stream closed before the synthesis completed'));
    },
  }),
});

function makeService(provider?: string) {
  const config = { get: vi.fn(() => provider) } as unknown as ConfigService;
  return new TtsService(config);
}

describe('TtsService.synthesize', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    h.toStream.mockReset();
    h.created = 0;
    vi.spyOn(Logger.prototype, 'warn').mockImplementation(() => {});
    vi.spyOn(Logger.prototype, 'error').mockImplementation(() => {});
  });
  afterEach(() => vi.unstubAllGlobals());

  it('giọng lạ ⇒ 400', async () => {
    await expect(makeService().synthesize('a', 'en-US-Aria')).rejects.toThrow(
      BadRequestException,
    );
  });

  it('Edge ổn ⇒ ghép chunk thành MP3, đúng giọng + định dạng, đóng kết nối', async () => {
    h.toStream.mockReturnValue(streamOf('ab', 'c'));
    const r = await makeService().synthesize('Xin chào', 'vi-VN-HoaiMyNeural');
    expect(r).toEqual({ audio: Buffer.from('abc'), mime: 'audio/mpeg' });
    expect(h.setMetadata).toHaveBeenCalledWith(
      'vi-VN-HoaiMyNeural',
      'audio-24khz-48kbitrate-mono-mp3',
    );
    expect(h.close).toHaveBeenCalledOnce();
  });

  it('escape XML lời nhắn trước khi gửi Edge', async () => {
    h.toStream.mockReturnValue(streamOf('x'));
    await makeService().synthesize(`<a & "b">'`, 'vi-VN-NamMinhNeural');
    expect(h.toStream).toHaveBeenCalledWith(
      '&lt;a &amp; &quot;b&quot;&gt;&apos;',
    );
  });

  it('Edge lỗi lần đầu ⇒ thử lại và trả audio lần sau', async () => {
    h.toStream
      .mockReturnValueOnce(brokenStream())
      .mockReturnValueOnce(streamOf('ok'));
    const r = await makeService().synthesize('a', 'vi-VN-HoaiMyNeural', [0]);
    expect(r.audio.toString()).toBe('ok');
    expect(h.close).toHaveBeenCalledTimes(2);
  });

  it('Edge hỏng hết ⇒ dùng Google Dịch (tl=vi), nối các đoạn', async () => {
    h.toStream.mockImplementation(() => brokenStream());
    const fetchMock = vi.fn(
      async (url: URL) => new Response(`[${url.searchParams.get('idx')}]`),
    );
    vi.stubGlobal('fetch', fetchMock);

    const text = `${'a'.repeat(150)} ${'b'.repeat(150)}`;
    const r = await makeService().synthesize(text, 'vi-VN-HoaiMyNeural', [0]);

    expect(r).toEqual({ audio: Buffer.from('[0][1]'), mime: 'audio/mpeg' });
    expect(h.toStream).toHaveBeenCalledTimes(2); // 1 lần + 1 lần thử lại
    expect(fetchMock.mock.calls[0][0].searchParams.get('tl')).toBe('vi');
    expect(fetchMock.mock.calls[0][0].searchParams.get('total')).toBe('2');
  });

  it('Edge và Google Dịch đều lỗi ⇒ 502', async () => {
    h.toStream.mockImplementation(() => streamOf()); // audio rỗng
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response('', { status: 429 })),
    );
    await expect(
      makeService().synthesize('a', 'vi-VN-HoaiMyNeural', []),
    ).rejects.toThrow(BadGatewayException);
  });

  it('TTS_PROVIDER=mock ⇒ WAV tiếng bíp, không gọi Edge', async () => {
    const r = await makeService('mock').synthesize('xin chào', 'vi-VN-HoaiMyNeural');
    expect(r.mime).toBe('audio/wav');
    expect(r.audio.subarray(0, 4).toString('ascii')).toBe('RIFF');
    expect(h.created).toBe(0);
  });
});

describe('TtsService.hitPreview', () => {
  it('10 lần / phút / IP, hết phút lại được, IP khác không ảnh hưởng', () => {
    const s = makeService();
    const t0 = 1_000_000;
    for (let i = 0; i < 10; i++) expect(s.hitPreview('ip1', t0 + i)).toBe(true);
    expect(s.hitPreview('ip1', t0 + 10)).toBe(false);
    expect(s.hitPreview('ip2', t0 + 10)).toBe(true);
    expect(s.hitPreview('ip1', t0 + 60_000)).toBe(true);
  });
});

describe('splitText', () => {
  it('cắt theo từ, mỗi đoạn ≤ max; từ quá dài thì cắt cứng', () => {
    expect(splitText('  Xin   chào ')).toEqual(['Xin chào']);
    expect(splitText('một hai ba bốn', 7)).toEqual(['một hai', 'ba bốn']);
    expect(splitText('abcdefgh ij', 3)).toEqual(['abc', 'def', 'gh', 'ij']);
  });
});
