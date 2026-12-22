import { env } from '../env.js';
import { HttpError } from '../lib/youtube.js';
import { googleSynthesize } from './google.js';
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

  if (env.GOOGLE_TTS_API_KEY) {
    const audio = await googleSynthesize(text, voice.id, env.GOOGLE_TTS_API_KEY);
    return { audio, mime: 'audio/mpeg' };
  }

  return { audio: mockSynthesize(text), mime: 'audio/wav' };
}
