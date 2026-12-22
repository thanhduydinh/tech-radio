import { env } from '../env';
import { HttpError } from '../lib/youtube';
import { googleSynthesize } from './google';
import { mockSynthesize } from './mock';
import { findVoice } from './voices';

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
