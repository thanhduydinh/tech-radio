import { env } from '../env.js';
import { HttpError } from '../lib/youtube.js';
import { edgeSynthesize } from './edge.js';
import { geminiSynthesize } from './gemini.js';
import { googleTranslateSynthesize } from './gtranslate.js';
import { mockSynthesize } from './mock.js';
import { edgeVoiceFor, findVoice, geminiVoiceName } from './voices.js';

interface Speech {
  audio: Buffer;
  mime: 'audio/mpeg' | 'audio/wav';
}

// Nhớ tạm audio Gemini (~1 MB/đoạn): nghe thử rồi gửi không phải chờ và tốn lượt miễn phí lần nữa
const CACHE_MAX = 20;
const geminiCache = new Map<string, Speech>();

export async function synthesize(text: string, voiceId: string): Promise<Speech> {
  const voice = findVoice(voiceId);
  if (!voice) {
    throw new HttpError(400, 'Giọng đọc không hợp lệ');
  }

  if (env.TTS_PROVIDER === 'mock') {
    return { audio: mockSynthesize(text), mime: 'audio/wav' };
  }

  const geminiName = geminiVoiceName(voice);
  if (geminiName && env.GEMINI_API_KEY) {
    const key = `${geminiName}\n${text}`;
    const cached = geminiCache.get(key);
    if (cached) return cached;
    try {
      const speech: Speech = {
        audio: await geminiSynthesize(text, geminiName, env.GEMINI_API_KEY),
        mime: 'audio/wav',
      };
      if (geminiCache.size >= CACHE_MAX) geminiCache.delete(geminiCache.keys().next().value!);
      geminiCache.set(key, speech);
      return speech;
    } catch (err) {
      console.warn('[tts] Gemini lỗi ⇒ dùng giọng Edge:', err instanceof Error ? err.message : err);
    }
  }

  try {
    // Thay cho Gemini thì chỉ thử Edge 1 lần, để cả chuỗi dự phòng không vượt 60 giây của Vercel
    const audio = geminiName
      ? await edgeSynthesize(text, edgeVoiceFor(voice.gender), [])
      : await edgeSynthesize(text, voice.id);
    return { audio, mime: 'audio/mpeg' };
  } catch {
    // Edge lỗi ⇒ dự phòng giọng Google Dịch, để lời nhắn vẫn có tiếng (giọng có thể khác giọng đã chọn)
    console.warn('[tts] Edge lỗi ⇒ dùng giọng Google Dịch');
    return { audio: await googleTranslateSynthesize(text), mime: 'audio/mpeg' };
  }
}
