import { Readable } from 'node:stream';
import { BadGatewayException, Logger } from '@nestjs/common';

const h = vi.hoisted(() => ({ close: vi.fn(), toStream: vi.fn() }));

vi.mock('msedge-tts', () => ({
  OUTPUT_FORMAT: { AUDIO_24KHZ_48KBITRATE_MONO_MP3: 'mp3' },
  MsEdgeTTS: class {
    setMetadata = vi.fn();
    close = h.close;
    toStream = h.toStream;
  },
}));

const { EdgeTtsProvider, splitText } = await import('./edge-tts.provider.js');

const streamOf = (...parts: string[]) => ({
  audioStream: Readable.from(parts.map((p) => Buffer.from(p))),
});
const VOICE = 'vi-VN-HoaiMyNeural';

describe('EdgeTtsProvider', () => {
  const edge = new EdgeTtsProvider(0); // test không cần nghỉ 1 giây

  beforeEach(() => {
    vi.resetAllMocks();
    vi.spyOn(Logger.prototype, 'warn').mockImplementation(() => {});
    vi.spyOn(Logger.prototype, 'error').mockImplementation(() => {});
  });
  afterEach(() => vi.unstubAllGlobals());

  it('ghép các mảnh MP3, escape lời nhắn, đóng kết nối', async () => {
    h.toStream.mockReturnValue(streamOf('ab', 'c'));
    const r = await edge.synthesize('Tom & <b>', VOICE);
    expect(r).toEqual({ audio: Buffer.from('abc'), mime: 'audio/mpeg' });
    expect(h.toStream).toHaveBeenCalledWith('Tom &amp; &lt;b&gt;');
    expect(h.close).toHaveBeenCalledOnce();
  });

  it('lần 1 rỗng ⇒ thử lại lần 2', async () => {
    h.toStream
      .mockReturnValueOnce(streamOf())
      .mockReturnValueOnce(streamOf('ok'));
    const r = await edge.synthesize('a', VOICE);
    expect(r.audio.toString()).toBe('ok');
    expect(h.close).toHaveBeenCalledTimes(2);
  });

  it('Edge hỏng 2 lần ⇒ Google Dịch, nối các đoạn theo thứ tự', async () => {
    h.toStream.mockImplementation(() => streamOf());
    vi.stubGlobal(
      'fetch',
      async (url: string) =>
        new Response(`[${new URL(url).searchParams.get('idx')}]`),
    );
    const text = `${'a'.repeat(150)} ${'b'.repeat(150)}`;
    const r = await edge.synthesize(text, VOICE);
    expect(r.audio.toString()).toBe('[0][1]');
    expect(h.toStream).toHaveBeenCalledTimes(2);
  });

  it('cả hai đều hỏng ⇒ 502', async () => {
    h.toStream.mockImplementation(() => streamOf());
    vi.stubGlobal('fetch', async () => new Response('', { status: 429 }));
    await expect(edge.synthesize('a', VOICE)).rejects.toThrow(
      BadGatewayException,
    );
  });
});

it('splitText cắt theo từ, từ quá dài thì cắt cứng', () => {
  expect(splitText('một hai ba bốn', 7)).toEqual(['một hai', 'ba bốn']);
  expect(splitText('abcdefgh ij', 3)).toEqual(['abc', 'def', 'gh', 'ij']);
});
