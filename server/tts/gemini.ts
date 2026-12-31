import type { ReadStyle } from '../../shared/types.js';

// Gemini TTS (gói miễn phí của Google AI Studio, cần GEMINI_API_KEY). Trả WAV 24 kHz mono.
// Đo 25/12/2026: gói miễn phí chỉ cho 10 lượt / ngày / mô hình ⇒ mô hình này hết lượt hoặc lỗi thì thử mô hình kế tiếp,
// giọng vẫn giữ nguyên. Hết cả 3 thì ném lỗi để tts/index.ts chuyển sang giọng dự phòng.
const ENDPOINT = 'https://generativelanguage.googleapis.com/v1beta/interactions';
// style: chỉ dòng 3.8 nhận chỉ dẫn phong cách đọc, dòng cũ trả 400 nếu gửi kèm
const MODELS = [
  { id: 'gemini-3.8-flash-tts', style: true },
  { id: 'gemini-3.8-flash-lite-tts', style: true },
  { id: 'gemini-3.1-flash-tts-preview', style: false },
];
const STYLES: Record<ReadStyle, string> = {
  vui: 'cheerful, playful daytime radio host, natural conversational Vietnamese, lively pace, bright smile',
  am: 'warm, gentle radio host, natural conversational Vietnamese, relaxed pace, soft smile',
  tin: 'clear, confident news presenter, natural conversational Vietnamese, steady pace',
};

// Hàm Vercel chạy tối đa 60 giây ⇒ chừa thời gian cho giọng dự phòng
const REQUEST_TIMEOUT_MS = 15_000;
const TOTAL_TIMEOUT_MS = 30_000;

interface InteractionResponse {
  steps?: { content?: { data?: string }[] }[];
}

// Mô hình 3.1 trả PCM thô (24 kHz, 16-bit, mono), trình duyệt không phát được nếu thiếu phần đầu WAV
function addWavHeader(pcm: Buffer): Buffer {
  const header = Buffer.alloc(44);
  header.write('RIFF', 0);
  header.writeUInt32LE(36 + pcm.length, 4);
  header.write('WAVEfmt ', 8);
  header.writeUInt32LE(16, 16);
  header.writeUInt16LE(1, 20); // PCM
  header.writeUInt16LE(1, 22); // mono
  header.writeUInt32LE(24_000, 24);
  header.writeUInt32LE(48_000, 28); // byte mỗi giây
  header.writeUInt16LE(2, 32);
  header.writeUInt16LE(16, 34);
  header.write('data', 36);
  header.writeUInt32LE(pcm.length, 40);
  return Buffer.concat([header, pcm]);
}

function request(
  model: (typeof MODELS)[number],
  text: string,
  voice: string,
  apiKey: string,
  style: ReadStyle,
  timeoutMs: number,
): Promise<Response> {
  const annotations = model.style ? [{ type: 'speech_metadata', style: STYLES[style] }] : undefined;
  return fetch(ENDPOINT, {
    method: 'POST',
    headers: { 'x-goog-api-key': apiKey, 'content-type': 'application/json' },
    body: JSON.stringify({
      model: model.id,
      input: [{ type: 'user_input', content: [{ type: 'text', text, annotations }] }],
      response_format: { type: 'audio' },
      generation_config: { speech_config: [{ voice }] },
    }),
    signal: AbortSignal.timeout(timeoutMs),
  });
}

async function readAudio(res: Response): Promise<Buffer> {
  const body = (await res.json()) as InteractionResponse;
  const data = body.steps
    ?.flatMap((step) => step.content ?? [])
    .filter((part) => part.data)
    .at(-1)?.data;
  if (!data) throw new Error('Gemini không trả audio');
  const audio = Buffer.from(data, 'base64');
  return audio.toString('latin1', 0, 4) === 'RIFF' ? audio : addWavHeader(audio);
}

export async function geminiSynthesize(
  text: string,
  voice: string,
  apiKey: string,
  style: ReadStyle,
): Promise<Buffer> {
  const deadline = Date.now() + TOTAL_TIMEOUT_MS;
  let lastError: unknown;
  for (const model of MODELS) {
    const left = deadline - Date.now();
    if (left <= 0) break;
    try {
      const res = await request(model, text, voice, apiKey, style, Math.min(REQUEST_TIMEOUT_MS, left));
      if (res.ok) return await readAudio(res);
      lastError = new Error(`Gemini HTTP ${res.status}`);
      if (res.status === 401 || res.status === 403) break; // sai khoá thì mô hình nào cũng vậy
    } catch (err) {
      lastError = err;
    }
  }
  throw lastError ?? new Error('Gemini quá thời gian');
}
