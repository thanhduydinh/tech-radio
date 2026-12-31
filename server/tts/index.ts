import type { ReadStyle } from '../../shared/types.js';
import { env } from '../env.js';
import { HttpError } from '../lib/youtube.js';
import { edgeSynthesize } from './edge.js';
import { geminiSynthesize } from './gemini.js';
import { googleTranslateSynthesize } from './gtranslate.js';
import { mockSynthesize } from './mock.js';
import { edgeVoiceFor, findVoice, geminiVoiceName, GOOGLE_VOICE } from './voices.js';

export const DEFAULT_READ_STYLE: ReadStyle = 'vui';

interface Speech {
  audio: Buffer;
  mime: 'audio/mpeg' | 'audio/wav';
  voiceId: string; // giọng THẬT SỰ đã đọc, khác giọng được chọn khi phải dùng dự phòng
}

function requireVoice(voiceId: string) {
  const voice = findVoice(voiceId);
  if (!voice) {
    throw new HttpError(400, 'Giọng đọc không hợp lệ');
  }
  return voice;
}

export async function synthesize(
  text: string,
  voiceId: string,
  style: ReadStyle = DEFAULT_READ_STYLE,
): Promise<Speech> {
  const voice = requireVoice(voiceId);

  if (env.TTS_PROVIDER === 'mock') {
    return { audio: mockSynthesize(text), mime: 'audio/wav', voiceId };
  }

  const geminiName = geminiVoiceName(voice);
  if (geminiName && env.GEMINI_API_KEY) {
    try {
      const audio = await geminiSynthesize(text, geminiName, env.GEMINI_API_KEY, style);
      return { audio, mime: 'audio/wav', voiceId };
    } catch (err) {
      console.warn('[tts] Gemini lỗi ⇒ dùng giọng Edge:', err instanceof Error ? err.message : err);
    }
  }

  if (voice.id !== GOOGLE_VOICE.id) {
    const edgeId = geminiName ? edgeVoiceFor(voice.gender) : voice.id;
    try {
      return { audio: await edgeSynthesize(text, edgeId), mime: 'audio/mpeg', voiceId: edgeId };
    } catch {
      console.warn('[tts] Edge lỗi ⇒ dùng giọng Google Dịch');
    }
  }

  return {
    audio: await googleTranslateSynthesize(text),
    mime: 'audio/mpeg',
    voiceId: GOOGLE_VOICE.id,
  };
}

// Nghe thử giọng Edge. Lỗi thì báo lỗi, không đổi giọng; giọng Gemini có mẫu thu sẵn để không tốn lượt miễn phí
export async function previewSpeech(text: string, voiceId: string): Promise<Omit<Speech, 'voiceId'>> {
  const voice = requireVoice(voiceId);
  if (voice.sampleUrl) {
    throw new HttpError(400, 'Giọng này nghe thử bằng mẫu thu sẵn');
  }
  if (env.TTS_PROVIDER === 'mock') {
    return { audio: mockSynthesize(text), mime: 'audio/wav' };
  }
  try {
    return { audio: await edgeSynthesize(text, voice.id), mime: 'audio/mpeg' };
  } catch {
    throw new HttpError(502, 'Giọng này đang bận, thử lại sau hoặc chọn giọng khác');
  }
}
