import { env } from '../env.js';
import { HttpError } from '../lib/youtube.js';
import { edgeSynthesize } from './edge.js';
import { googleTranslateSynthesize } from './gtranslate.js';
import { mockSynthesize } from './mock.js';
import { findVoice } from './voices.js';

export async function synthesize(
  text: string,
  voiceId: string,
): Promise<{ audio: Buffer; mime: 'audio/mpeg' | 'audio/wav' }> {
  const voice = findVoice(voiceId);
  if (!voice) {
    throw new HttpError(400, 'Giọng đọc không hợp lệ');
  }

  if (env.TTS_PROVIDER === 'mock') {
    return { audio: mockSynthesize(text), mime: 'audio/wav' };
  }

  try {
    return { audio: await edgeSynthesize(text, voice.id), mime: 'audio/mpeg' };
  } catch {
    // Edge (giọng đã chọn) lỗi ⇒ dự phòng giọng Google Dịch, để lời nhắn vẫn có tiếng (giọng có thể khác giọng đã chọn)
    console.warn('[tts] Edge lỗi ⇒ dùng giọng Google Dịch');
    return { audio: await googleTranslateSynthesize(text), mime: 'audio/mpeg' };
  }
}
