// Gemini TTS (gói miễn phí của Google AI Studio, cần GEMINI_API_KEY). Trả WAV 24 kHz mono.
// Hết lượt miễn phí thì Google trả 429 ⇒ ném lỗi để tts/index.ts chuyển sang giọng dự phòng.
const ENDPOINT = 'https://generativelanguage.googleapis.com/v1beta/interactions';
const MODEL = 'gemini-3.8-flash-tts';
const STYLE =
  'warm, intimate late-night podcast host, natural conversational Vietnamese, relaxed pace, gentle smile';

interface InteractionResponse {
  steps?: { content?: { data?: string }[] }[];
}

export async function geminiSynthesize(text: string, voice: string, apiKey: string): Promise<Buffer> {
  const res = await fetch(ENDPOINT, {
    method: 'POST',
    headers: { 'x-goog-api-key': apiKey, 'content-type': 'application/json' },
    body: JSON.stringify({
      model: MODEL,
      input: [
        {
          type: 'user_input',
          content: [{ type: 'text', text, annotations: [{ type: 'speech_metadata', style: STYLE }] }],
        },
      ],
      response_format: { type: 'audio' },
      generation_config: { speech_config: [{ voice }] },
    }),
    signal: AbortSignal.timeout(25_000),
  });
  if (!res.ok) throw new Error(`Gemini HTTP ${res.status}`);

  const body = (await res.json()) as InteractionResponse;
  const data = body.steps
    ?.flatMap((step) => step.content ?? [])
    .filter((part) => part.data)
    .at(-1)?.data;
  if (!data) throw new Error('Gemini không trả audio');
  return Buffer.from(data, 'base64');
}
