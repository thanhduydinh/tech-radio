import {
  BadGatewayException,
  BadRequestException,
  Injectable,
  Logger,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { MsEdgeTTS, OUTPUT_FORMAT } from 'msedge-tts';
import { findVoice } from './voices.js';

export type TtsMime = 'audio/mpeg' | 'audio/wav';

const FAIL_MSG = 'Không tạo được giọng đọc, thử lại hoặc bỏ lời nhắn';
const PREVIEW_LIMIT = 10; // lần nghe thử
const PREVIEW_WINDOW_MS = 60_000; // / 1 phút / IP

// Giọng vi-VN của Edge hay ngắt kết nối khi gặp câu MỚI (đo 24/12/2026, thư viện Python edge-tts cũng bị),
// phải thử 3–5 lần / 10–25 s mới ra ⇒ chỉ thử 2 lần rồi chuyển sang giọng Google Dịch cho nhanh.
export const EDGE_RETRY_DELAYS_MS = [1000];

const GT_ENDPOINT = 'https://translate.google.com/translate_tts';
const GT_MAX_CHUNK = 200; // Google Dịch nhận tối đa ~200 ký tự mỗi lần

// msedge-tts nhét chữ vào SSML ⇒ escape, không thì "<", "&" trong lời nhắn làm hỏng request
export function escapeXml(s: string): string {
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

// Cắt theo khoảng trắng, mỗi đoạn ≤ max ký tự; từ dài hơn max thì cắt cứng
export function splitText(text: string, max = GT_MAX_CHUNK): string[] {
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

// WAV PCM 16-bit mono 16 kHz tiếng bíp 440 Hz, dài min(1 + len/30, 8) giây — chạy offline / test
export function mockWav(text: string): Buffer {
  const sampleRate = 16_000;
  const durationSec = Math.min(1 + text.length / 30, 8);
  const numSamples = Math.floor(sampleRate * durationSec);
  const dataSize = numSamples * 2;
  const buf = Buffer.alloc(44 + dataSize);

  buf.write('RIFF', 0, 4, 'ascii');
  buf.writeUInt32LE(36 + dataSize, 4);
  buf.write('WAVE', 8, 4, 'ascii');
  buf.write('fmt ', 12, 4, 'ascii');
  buf.writeUInt32LE(16, 16); // PCM subchunk size
  buf.writeUInt16LE(1, 20); // AudioFormat = 1 (PCM)
  buf.writeUInt16LE(1, 22); // mono
  buf.writeUInt32LE(sampleRate, 24);
  buf.writeUInt32LE(sampleRate * 2, 28); // byte rate
  buf.writeUInt16LE(2, 32); // block align
  buf.writeUInt16LE(16, 34); // bits per sample
  buf.write('data', 36, 4, 'ascii');
  buf.writeUInt32LE(dataSize, 40);

  for (let i = 0; i < numSamples; i++) {
    const sample = Math.round(
      Math.sin((2 * Math.PI * 440 * i) / sampleRate) * 8000,
    );
    buf.writeInt16LE(sample, 44 + i * 2);
  }
  return buf;
}

@Injectable()
export class TtsService {
  private readonly logger = new Logger(TtsService.name);
  private readonly previewHits = new Map<string, number[]>();

  constructor(private readonly config: ConfigService) {}

  /**
   * Chữ → audio. TTS_PROVIDER=mock ⇒ tiếng bíp. Mặc định: Edge (giọng đã chọn),
   * Edge lỗi ⇒ giọng Google Dịch (giọng có thể khác giọng đã chọn). Cả hai lỗi ⇒ 502.
   */
  async synthesize(
    text: string,
    voiceId: string,
    edgeDelaysMs: readonly number[] = EDGE_RETRY_DELAYS_MS,
  ): Promise<{ audio: Buffer; mime: TtsMime }> {
    if (!findVoice(voiceId)) {
      throw new BadRequestException('Giọng đọc không hợp lệ');
    }
    if (this.config.get<string>('TTS_PROVIDER') === 'mock') {
      return { audio: mockWav(text), mime: 'audio/wav' };
    }

    try {
      const audio = await this.edgeWithRetry(text, voiceId, edgeDelaysMs);
      return { audio, mime: 'audio/mpeg' };
    } catch (err) {
      this.logger.warn(`Edge lỗi ⇒ dùng giọng Google Dịch: ${errMsg(err)}`);
    }

    try {
      return { audio: await this.googleTranslate(text), mime: 'audio/mpeg' };
    } catch (err) {
      this.logger.error(`Google Dịch cũng lỗi: ${errMsg(err)}`);
      throw new BadGatewayException(FAIL_MSG);
    }
  }

  /** true = còn lượt nghe thử. Cửa sổ trượt PREVIEW_LIMIT lần / PREVIEW_WINDOW_MS cho mỗi key (IP), lưu trong RAM */
  hitPreview(key: string, now = Date.now()): boolean {
    const recent = (this.previewHits.get(key) ?? []).filter(
      (t) => now - t < PREVIEW_WINDOW_MS,
    );
    if (recent.length >= PREVIEW_LIMIT) {
      this.previewHits.set(key, recent);
      return false;
    }
    recent.push(now);
    this.previewHits.set(key, recent);
    return true;
  }

  private async edgeWithRetry(
    text: string,
    voiceId: string,
    delaysMs: readonly number[],
  ): Promise<Buffer> {
    const ssmlText = escapeXml(text);
    for (let attempt = 0; ; attempt++) {
      try {
        return await this.edgeOnce(ssmlText, voiceId);
      } catch (err) {
        if (attempt >= delaysMs.length) throw err;
        this.logger.warn(`Edge lần ${attempt + 1} lỗi, thử lại: ${errMsg(err)}`);
        await new Promise((r) => setTimeout(r, delaysMs[attempt]));
      }
    }
  }

  // Microsoft Edge "Read Aloud" (miễn phí, không key) — API không chính thức, có thể đổi bất cứ lúc nào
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
      if (audio.length === 0) throw new Error('Edge TTS trả audio rỗng');
      return audio;
    } finally {
      tts.close();
    }
  }

  // Giọng Google Dịch (translate_tts, client=tw-ob) — miễn phí, không key, KHÔNG chính thức; 1 giọng tiếng Việt
  private async googleTranslate(text: string): Promise<Buffer> {
    const chunks = splitText(text);
    const parts: Buffer[] = [];
    for (const [idx, q] of chunks.entries()) {
      const url = new URL(GT_ENDPOINT);
      url.search = new URLSearchParams({
        ie: 'UTF-8',
        client: 'tw-ob',
        tl: 'vi',
        q,
        total: String(chunks.length),
        idx: String(idx),
        textlen: String(q.length),
      }).toString();
      const res = await fetch(url, {
        headers: { 'User-Agent': 'Mozilla/5.0' },
        signal: AbortSignal.timeout(8_000),
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const buf = Buffer.from(await res.arrayBuffer());
      if (buf.length === 0) throw new Error('audio rỗng');
      parts.push(buf);
    }
    if (parts.length === 0) throw new Error('lời nhắn rỗng');
    // MP3 là chuỗi frame độc lập ⇒ nối thẳng các đoạn là phát liền được
    return Buffer.concat(parts);
  }
}

function errMsg(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}
