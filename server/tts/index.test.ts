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

const { previewSpeech, synthesize } = await import('./index.js');

const geminiOk = () =>
  new Response(
    JSON.stringify({ steps: [{ content: [{ data: Buffer.from('gemini').toString('base64') }] }] }),
  );
const outOfQuota = () => new Response('', { status: 429 });
const sentBody = (call: number) => JSON.parse(h.fetch.mock.calls[call][1].body);

beforeEach(() => {
  vi.resetAllMocks();
  vi.stubGlobal('fetch', h.fetch);
  vi.spyOn(console, 'warn').mockImplementation(() => {});
  h.edge.mockResolvedValue(Buffer.from('edge'));
  h.google.mockResolvedValue(Buffer.from('google'));
});

describe('synthesize', () => {
  it('mô hình đầu hết lượt ⇒ mô hình kế tiếp, vẫn đúng giọng', async () => {
    h.fetch.mockResolvedValueOnce(outOfQuota()).mockResolvedValueOnce(geminiOk());
    const speech = await synthesize('xin chào', 'gemini-Algieba');
    expect(speech).toMatchObject({ mime: 'audio/wav', voiceId: 'gemini-Algieba' });
    // audio thô (không có RIFF) được gắn thêm 44 byte đầu file WAV
    expect(speech.audio.toString('latin1', 0, 4)).toBe('RIFF');
    expect(speech.audio.subarray(44).toString()).toBe('gemini');
    expect(sentBody(1).model).not.toBe(sentBody(0).model);
    expect(sentBody(1).generation_config.speech_config).toEqual([{ voice: 'Algieba' }]);
  });

  it('mọi mô hình hết lượt ⇒ giọng Edge cùng giới tính, báo đúng giọng đã đọc', async () => {
    h.fetch.mockImplementation(async () => outOfQuota());
    const speech = await synthesize('a', 'gemini-Charon');
    expect(h.fetch).toHaveBeenCalledTimes(3);
    const annotated = [0, 1, 2].map((i) => 'annotations' in sentBody(i).input[0].content[0]);
    expect(annotated).toEqual([true, true, false]); // mô hình 3.1 không nhận chỉ dẫn phong cách
    expect(speech).toMatchObject({ mime: 'audio/mpeg', voiceId: 'vi-VN-NamMinhNeural' });
  });

  it('mô hình đầu lỗi máy chủ hoặc đứt mạng ⇒ thử mô hình kế, vẫn đúng giọng', async () => {
    h.fetch
      .mockResolvedValueOnce(new Response('', { status: 500 }))
      .mockRejectedValueOnce(new Error('hết giờ'))
      .mockResolvedValueOnce(geminiOk());
    expect(await synthesize('a', 'gemini-Sulafat')).toMatchObject({ voiceId: 'gemini-Sulafat' });
    expect(h.fetch).toHaveBeenCalledTimes(3);
  });

  it('sai khoá Gemini thì không thử mô hình khác; Edge cũng lỗi ⇒ Google Dịch', async () => {
    h.fetch.mockResolvedValue(new Response('', { status: 403 }));
    h.edge.mockRejectedValue(new Error('đứt'));
    const speech = await synthesize('a', 'gemini-Sulafat');
    expect(h.fetch).toHaveBeenCalledOnce();
    expect(speech.voiceId).toBe('google-vi');
  });

  it('mỗi kiểu đọc gửi một chỉ dẫn phong cách riêng', async () => {
    h.fetch.mockImplementation(async () => geminiOk());
    await synthesize('a', 'gemini-Sulafat', 'vui');
    await synthesize('a', 'gemini-Sulafat', 'tin');
    const [vui, tin] = [0, 1].map((i) => sentBody(i).input[0].content[0].annotations[0].style);
    expect(vui).not.toBe(tin);
  });
});

describe('previewSpeech', () => {
  it('giọng Gemini không được tạo trực tiếp, để khỏi tốn lượt', async () => {
    await expect(previewSpeech('a', 'gemini-Sulafat')).rejects.toMatchObject({ status: 400 });
    expect(h.fetch).not.toHaveBeenCalled();
  });

  it('Edge lỗi ⇒ báo lỗi, không đổi sang giọng khác', async () => {
    h.edge.mockRejectedValue(new Error('đứt'));
    await expect(previewSpeech('a', 'vi-VN-NamMinhNeural')).rejects.toMatchObject({ status: 502 });
    expect(h.google).not.toHaveBeenCalled();
  });
});
