import { HttpError } from '../lib/youtube.js';

interface GoogleTtsResponse {
  audioContent?: string;
}

export async function googleSynthesize(
  text: string,
  voiceId: string,
  apiKey: string,
): Promise<Buffer> {
  const endpoint = `https://texttospeech.googleapis.com/v1/text:synthesize?key=${encodeURIComponent(apiKey)}`;

  let res: Response;
  try {
    res = await fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        input: { text },
        voice: { languageCode: 'vi-VN', name: voiceId },
        audioConfig: { audioEncoding: 'MP3', speakingRate: 1.0 },
      }),
      signal: AbortSignal.timeout(10_000),
    });
  } catch (err) {
    // Không log URL/apiKey, chỉ log nguyên nhân kết nối
    console.error('[google-tts] network/timeout error:', err instanceof Error ? err.message : err);
    throw new HttpError(502, 'Không tạo được giọng đọc, thử lại hoặc bỏ lời nhắn');
  }

  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    console.error(`[google-tts] HTTP ${res.status}:`, errText);
    throw new HttpError(502, 'Không tạo được giọng đọc, thử lại hoặc bỏ lời nhắn');
  }

  const json = (await res.json()) as GoogleTtsResponse;
  if (!json.audioContent) {
    console.error('[google-tts] missing audioContent in response');
    throw new HttpError(502, 'Không tạo được giọng đọc, thử lại hoặc bỏ lời nhắn');
  }

  return Buffer.from(json.audioContent, 'base64');
}
