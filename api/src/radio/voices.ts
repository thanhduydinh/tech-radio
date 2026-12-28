export interface Voice {
  id: string;
  name: string;
  desc: string;
  gender: 'female' | 'male';
}

// Giọng tiếng Việt của Microsoft Edge (src/tts/edge-tts.provider.ts)
export const VOICES: Voice[] = [
  {
    id: 'vi-VN-HoaiMyNeural',
    name: 'Hoài My',
    desc: 'Nữ · Edge neural',
    gender: 'female',
  },
  {
    id: 'vi-VN-NamMinhNeural',
    name: 'Nam Minh',
    desc: 'Nam · Edge neural',
    gender: 'male',
  },
];

export const DEFAULT_VOICE_ID = 'vi-VN-HoaiMyNeural';

export function findVoice(id: string | null | undefined): Voice | undefined {
  if (!id) return undefined;
  return VOICES.find((v) => v.id === id);
}
