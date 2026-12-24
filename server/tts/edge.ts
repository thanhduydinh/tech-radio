import { MsEdgeTTS, OUTPUT_FORMAT } from 'msedge-tts';
import { HttpError } from '../lib/youtube.js';

const FAIL_MSG = 'Không tạo được giọng đọc, thử lại hoặc bỏ lời nhắn';

// Đo 24/12/2026: giọng vi-VN của Edge hay đóng kết nối khi gặp câu MỚI (turn.start rồi ngắt, không có audio — thư viện
// Python edge-tts gốc cũng bị y hệt), thường phải 3–5 lần / 10–25 s mới ra. Không bắt người dùng chờ lâu: thử 2 lần
// (~6 s) rồi để tts/index.ts chuyển sang Google Dịch (Thành chốt 24/12).
export const RETRY_DELAYS_MS = [1000];

// msedge-tts nhét chữ vào SSML ⇒ phải escape, không thì "<", "&" trong lời nhắn làm hỏng request
export function escapeXml(s: string): string {
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

async function synthesizeOnce(ssmlText: string, voiceId: string): Promise<Buffer> {
  const tts = new MsEdgeTTS({ connectionTimeoutMs: 10_000, synthesisTimeoutMs: 15_000 });
  try {
    await tts.setMetadata(voiceId, OUTPUT_FORMAT.AUDIO_24KHZ_48KBITRATE_MONO_MP3);
    const { audioStream } = tts.toStream(ssmlText);
    const chunks: Buffer[] = [];
    for await (const chunk of audioStream) chunks.push(Buffer.from(chunk as Uint8Array));
    const audio = Buffer.concat(chunks);
    if (audio.length === 0) throw new Error('Edge TTS trả audio rỗng');
    return audio;
  } finally {
    tts.close();
  }
}

// Microsoft Edge "Read Aloud" (miễn phí, không cần key) — API không chính thức, có thể đổi bất cứ lúc nào
export async function edgeSynthesize(
  text: string,
  voiceId: string,
  delaysMs: readonly number[] = RETRY_DELAYS_MS,
): Promise<Buffer> {
  const ssmlText = escapeXml(text);
  for (let attempt = 0; ; attempt++) {
    try {
      return await synthesizeOnce(ssmlText, voiceId);
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      if (attempt >= delaysMs.length) {
        console.error(`[edge-tts] hỏng sau ${attempt + 1} lần:`, msg);
        throw new HttpError(502, FAIL_MSG);
      }
      console.warn(`[edge-tts] lần ${attempt + 1} lỗi, thử lại:`, msg);
      await new Promise((r) => setTimeout(r, delaysMs[attempt]));
    }
  }
}
