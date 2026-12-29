import { logBuoc } from '../common/log-buoc.js';
import type { TtsProvider, TtsResult } from './tts.interface.js';

const SAMPLE_RATE = 16000; // 16 kHz
const BYTES_PER_SAMPLE = 2; // 16 bit, 1 kênh
const BEEP_HZ = 440;
const AMPLITUDE = 8000; // < 32767 để không tràn Int16

// Không gọi mạng: tự tạo WAV PCM 16-bit mono 16 kHz, tiếng bíp dài theo lời nhắn
export class MockTtsProvider implements TtsProvider {
  async synthesize(text: string): Promise<TtsResult> {
    logBuoc('Giọng đọc', 'tạo tiếng bíp giả (TTS_ENGINE để trống)');
    const seconds = Math.min(1 + text.length / 30, 8);
    const samples = Math.floor(SAMPLE_RATE * seconds);
    const dataSize = samples * BYTES_PER_SAMPLE;
    const buf = Buffer.alloc(44 + dataSize);

    // ---- header 44 byte ----
    buf.write('RIFF', 0);
    buf.writeUInt32LE(36 + dataSize, 4); // cỡ file − 8
    buf.write('WAVE', 8);
    buf.write('fmt ', 12);
    buf.writeUInt32LE(16, 16); // cỡ khối fmt
    buf.writeUInt16LE(1, 20); // 1 = PCM
    buf.writeUInt16LE(1, 22); // 1 kênh (mono)
    buf.writeUInt32LE(SAMPLE_RATE, 24);
    buf.writeUInt32LE(SAMPLE_RATE * BYTES_PER_SAMPLE, 28); // số byte mỗi giây
    buf.writeUInt16LE(BYTES_PER_SAMPLE, 32); // blockAlign
    buf.writeUInt16LE(16, 34); // bit mỗi mẫu
    buf.write('data', 36);
    buf.writeUInt32LE(dataSize, 40);

    // ---- dữ liệu: sóng sin 440 Hz ----
    for (let i = 0; i < samples; i++) {
      const sample = Math.round(
        Math.sin((2 * Math.PI * BEEP_HZ * i) / SAMPLE_RATE) * AMPLITUDE,
      );
      buf.writeInt16LE(sample, 44 + i * 2);
    }

    return { audio: buf, mime: 'audio/wav' };
  }
}
