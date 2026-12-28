// Tên "ổ cắm": interface biến mất khi biên dịch nên Nest cần một token thật
export const TTS_PROVIDER = Symbol('TTS_PROVIDER');

export interface TtsResult {
  audio: Buffer; // byte âm thanh
  mime: string; // 'audio/wav' hoặc 'audio/mpeg'
}

export interface TtsProvider {
  synthesize(text: string, voiceId: string): Promise<TtsResult>;
}
