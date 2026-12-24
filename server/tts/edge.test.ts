import { Readable } from 'node:stream';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const h = vi.hoisted(() => ({
  setMetadata: vi.fn(),
  close: vi.fn(),
  toStream: vi.fn(),
}));

vi.mock('msedge-tts', () => ({
  OUTPUT_FORMAT: { AUDIO_24KHZ_48KBITRATE_MONO_MP3: 'audio-24khz-48kbitrate-mono-mp3' },
  MsEdgeTTS: class {
    setMetadata = h.setMetadata;
    close = h.close;
    toStream = h.toStream;
  },
}));

const { edgeSynthesize, escapeXml } = await import('./edge.js');

const streamOf = (...parts: string[]) => ({ audioStream: Readable.from(parts.map((p) => Buffer.from(p))) });
const brokenStream = () => ({
  audioStream: new Readable({
    read() {
      this.destroy(new Error('Stream closed before the synthesis completed'));
    },
  }),
});

describe('edgeSynthesize', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    h.toStream.mockReset();
    vi.spyOn(console, 'error').mockImplementation(() => {});
    vi.spyOn(console, 'warn').mockImplementation(() => {});
  });

  it('ghép các chunk audio, đúng giọng + định dạng MP3, luôn đóng kết nối', async () => {
    h.toStream.mockReset();
    h.toStream.mockReturnValue(streamOf('ab', 'c'));
    const audio = await edgeSynthesize('Xin chào', 'vi-VN-HoaiMyNeural');
    expect(audio.toString()).toBe('abc');
    expect(h.setMetadata).toHaveBeenCalledWith('vi-VN-HoaiMyNeural', 'audio-24khz-48kbitrate-mono-mp3');
    expect(h.close).toHaveBeenCalledOnce();
  });

  it('escape XML lời nhắn trước khi gửi', async () => {
    h.toStream.mockReturnValue(streamOf('x'));
    await edgeSynthesize(`<a & "b">'`, 'vi-VN-NamMinhNeural');
    expect(h.toStream).toHaveBeenCalledWith('&lt;a &amp; &quot;b&quot;&gt;&apos;');
    expect(escapeXml('a&b')).toBe('a&amp;b');
  });

  it('lần đầu bị ngắt (không audio) ⇒ thử lại và trả audio lần sau', async () => {
    h.toStream.mockReturnValueOnce(brokenStream()).mockReturnValueOnce(streamOf('ok'));
    const audio = await edgeSynthesize('a', 'vi-VN-HoaiMyNeural', [0, 0, 0]);
    expect(audio.toString()).toBe('ok');
    expect(h.toStream).toHaveBeenCalledTimes(2);
    expect(h.close).toHaveBeenCalledTimes(2);
  });

  it('hỏng hết số lần thử ⇒ HttpError 502, lần nào cũng đóng kết nối', async () => {
    h.toStream.mockImplementation(() => brokenStream());
    await expect(edgeSynthesize('a', 'vi-VN-HoaiMyNeural', [0, 0])).rejects.toMatchObject({ status: 502 });
    expect(h.toStream).toHaveBeenCalledTimes(3);
    expect(h.close).toHaveBeenCalledTimes(3);
  });

  it('audio rỗng ⇒ HttpError 502', async () => {
    h.toStream.mockImplementation(() => streamOf());
    await expect(edgeSynthesize('a', 'vi-VN-HoaiMyNeural', [])).rejects.toMatchObject({ status: 502 });
  });
});
