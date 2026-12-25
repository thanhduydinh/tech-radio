import { beforeEach, describe, expect, it, vi } from 'vitest';

const h = vi.hoisted(() => ({
  env: { TTS_PROVIDER: 'edge', GEMINI_API_KEY: 'khoa-gia' },
  edge: vi.fn(),
  google: vi.fn(),
  fetch: vi.fn(),
}));

vi.mock('../env.js', () => ({ env: h.env }));
vi.mock('./edge.js', () => ({ edgeSynthesize: h.edge }));
vi.mock('./gtranslate.js', () => ({ googleTranslateSynthesize: h.google }));

const { synthesize } = await import('./index.js');

const geminiOk = () =>
  new Response(
    JSON.stringify({ steps: [{ content: [{ data: Buffer.from('gemini').toString('base64') }] }] }),
  );

describe('synthesize', () => {
  beforeEach(() => {
    vi.resetAllMocks();
    vi.stubGlobal('fetch', h.fetch);
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    h.edge.mockResolvedValue(Buffer.from('edge'));
    h.google.mockResolvedValue(Buffer.from('google'));
  });

  it('giọng Gemini: gọi đúng giọng, lần sau cùng lời nhắn thì lấy lại audio cũ', async () => {
    h.fetch.mockResolvedValue(geminiOk());
    const first = await synthesize('xin chào', 'gemini-Algieba');
    const second = await synthesize('xin chào', 'gemini-Algieba');
    expect(first).toMatchObject({ mime: 'audio/wav' });
    expect(second.audio.toString()).toBe('gemini');
    expect(h.fetch).toHaveBeenCalledOnce();
    const body = JSON.parse(h.fetch.mock.calls[0][1].body);
    expect(body.generation_config.speech_config).toEqual([{ voice: 'Algieba' }]);
    expect(h.edge).not.toHaveBeenCalled();
  });

  it('Gemini hết lượt ⇒ giọng Edge cùng giới tính, không nhớ kết quả dự phòng', async () => {
    h.fetch.mockResolvedValueOnce(new Response('', { status: 429 })).mockResolvedValueOnce(geminiOk());
    const fallback = await synthesize('hết lượt', 'gemini-Charon');
    expect(fallback.audio.toString()).toBe('edge');
    expect(h.edge).toHaveBeenCalledWith('hết lượt', 'vi-VN-NamMinhNeural', []);
    expect((await synthesize('hết lượt', 'gemini-Charon')).audio.toString()).toBe('gemini');
  });

  it('Gemini và Edge đều lỗi ⇒ giọng Google Dịch', async () => {
    h.fetch.mockResolvedValue(new Response('{}'));
    h.edge.mockRejectedValue(new Error('đứt'));
    expect((await synthesize('lỗi hết', 'gemini-Sulafat')).audio.toString()).toBe('google');
  });

  it('giọng Edge không gọi Gemini', async () => {
    await synthesize('a', 'vi-VN-HoaiMyNeural');
    expect(h.fetch).not.toHaveBeenCalled();
  });
});
