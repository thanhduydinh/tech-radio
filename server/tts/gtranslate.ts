import { HttpError } from '../lib/youtube.js';

// Giọng Google Dịch (translate_tts, client=tw-ob) — miễn phí, không key, KHÔNG chính thức; 1 giọng tiếng Việt.
// Dùng làm dự phòng khi Edge TTS lỗi. Mỗi lần gọi tối đa ~200 ký tự ⇒ cắt câu rồi nối các đoạn MP3 lại.
const ENDPOINT = 'https://translate.google.com/translate_tts';
export const MAX_CHUNK = 200;

// Cắt theo khoảng trắng, mỗi đoạn ≤ max ký tự; từ dài hơn max thì cắt cứng
export function splitText(text: string, max = MAX_CHUNK): string[] {
  const chunks: string[] = [];
  let cur = '';
  for (const word of text.trim().split(/\s+/).filter(Boolean)) {
    for (let w = word; w.length > 0; w = w.slice(max)) {
      const part = w.slice(0, max);
      if (!cur) cur = part;
      else if (cur.length + 1 + part.length <= max) cur += ' ' + part;
      else {
        chunks.push(cur);
        cur = part;
      }
    }
  }
  if (cur) chunks.push(cur);
  return chunks;
}

export async function googleTranslateSynthesize(text: string, lang = 'vi'): Promise<Buffer> {
  const chunks = splitText(text);
  if (chunks.length === 0) throw new HttpError(400, 'Lời nhắn không được để trống');

  const parts: Buffer[] = [];
  for (const [idx, q] of chunks.entries()) {
    const url = new URL(ENDPOINT);
    url.search = new URLSearchParams({
      ie: 'UTF-8',
      client: 'tw-ob',
      tl: lang,
      q,
      total: String(chunks.length),
      idx: String(idx),
      textlen: String(q.length),
    }).toString();
    try {
      const res = await fetch(url, {
        headers: { 'User-Agent': 'Mozilla/5.0' },
        signal: AbortSignal.timeout(8_000),
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const buf = Buffer.from(await res.arrayBuffer());
      if (buf.length === 0) throw new Error('audio rỗng');
      parts.push(buf);
    } catch (err) {
      console.error('[gtranslate-tts]', err instanceof Error ? err.message : err);
      throw new HttpError(502, 'Không tạo được giọng đọc, thử lại hoặc bỏ lời nhắn');
    }
  }
  // MP3 là chuỗi frame độc lập ⇒ nối thẳng các đoạn là phát liền được
  return Buffer.concat(parts);
}
