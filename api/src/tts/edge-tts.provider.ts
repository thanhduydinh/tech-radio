import { BadGatewayException, Logger } from '@nestjs/common';
import { MsEdgeTTS, OUTPUT_FORMAT } from 'msedge-tts';
import { logBuoc } from '../common/log-buoc.js';
import type { TtsProvider, TtsResult } from './tts.interface.js';

const FAIL = 'Không tạo được giọng đọc AI';
const GT_ENDPOINT = 'https://translate.google.com/translate_tts';
const GT_MAX = 200; // Google Dịch nhận tối đa ~200 ký tự mỗi lần

// Chữ người dùng đi vào SSML (một dạng XML) ⇒ phải escape, thay & TRƯỚC
export function escapeXml(s: string): string {
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

// Cắt theo khoảng trắng, mỗi đoạn ≤ max ký tự (từ dài hơn max thì cắt cứng)
export function splitText(text: string, max = GT_MAX): string[] {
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

const errMsg = (err: unknown) =>
  err instanceof Error ? err.message : String(err);

// Giọng "Đọc to" của Microsoft Edge: miễn phí, không cần key, nhưng là API không
// chính thức và hay ngắt kết nối với câu mới ⇒ thử 2 lần rồi dùng giọng Google Dịch
export class EdgeTtsProvider implements TtsProvider {
  private readonly logger = new Logger(EdgeTtsProvider.name);

  constructor(private readonly retryDelayMs = 1000) {}

  async synthesize(text: string, voiceId: string): Promise<TtsResult> {
    const ssmlText = escapeXml(text);
    for (let attempt = 1; attempt <= 2; attempt++) {
      try {
        logBuoc('Giọng đọc', 'thử Edge lần', attempt);
        const audio = await this.edgeOnce(ssmlText, voiceId);
        return { audio, mime: 'audio/mpeg' };
      } catch (err) {
        this.logger.warn(`Edge lần ${attempt} lỗi: ${errMsg(err)}`);
        if (attempt === 1) {
          await new Promise((r) => setTimeout(r, this.retryDelayMs));
        }
      }
    }

    // Edge hỏng 2 lần ⇒ giọng Google Dịch (có thể khác giọng đã chọn)
    logBuoc('Giọng đọc', 'chuyển sang Google Dịch');
    this.logger.warn('Edge lỗi ⇒ dùng giọng Google Dịch');
    try {
      return { audio: await this.googleTranslate(text), mime: 'audio/mpeg' };
    } catch (err) {
      this.logger.error(`Google Dịch cũng lỗi: ${errMsg(err)}`);
      throw new BadGatewayException(FAIL);
    }
  }

  private async edgeOnce(ssmlText: string, voiceId: string): Promise<Buffer> {
    const tts = new MsEdgeTTS({
      connectionTimeoutMs: 10_000,
      synthesisTimeoutMs: 15_000,
    });
    try {
      await tts.setMetadata(
        voiceId,
        OUTPUT_FORMAT.AUDIO_24KHZ_48KBITRATE_MONO_MP3,
      );
      const { audioStream } = tts.toStream(ssmlText);
      const chunks: Buffer[] = [];
      for await (const chunk of audioStream) {
        chunks.push(Buffer.from(chunk as Uint8Array));
      }
      const audio = Buffer.concat(chunks);
      if (audio.length === 0) throw new Error('Edge trả audio rỗng');
      return audio;
    } finally {
      tts.close(); // lỗi hay không cũng đóng WebSocket
    }
  }

  private async googleTranslate(text: string): Promise<Buffer> {
    const parts = splitText(text);
    const audios: Buffer[] = [];
    for (const [idx, q] of parts.entries()) {
      const query = new URLSearchParams({
        ie: 'UTF-8',
        client: 'tw-ob',
        tl: 'vi',
        q,
        total: String(parts.length),
        idx: String(idx),
        textlen: String(q.length),
      });
      const res = await fetch(`${GT_ENDPOINT}?${query.toString()}`, {
        headers: { 'User-Agent': 'Mozilla/5.0' },
        signal: AbortSignal.timeout(8_000),
      });
      if (!res.ok) throw new Error(`Google Dịch trả HTTP ${res.status}`);
      audios.push(Buffer.from(await res.arrayBuffer()));
    }
    const audio = Buffer.concat(audios); // MP3 nối thẳng là phát liền
    if (audio.length === 0) throw new Error('Google Dịch trả audio rỗng');
    return audio;
  }
}
