import type { Voice } from '../../shared/types.js';

export const VOICES: Voice[] = [
  { id: 'vi-VN-HoaiMyNeural', name: 'Hoài My', desc: 'Nữ · Edge neural', gender: 'female' },
  { id: 'vi-VN-NamMinhNeural', name: 'Nam Minh', desc: 'Nam · Edge neural', gender: 'male' },
];

export const DEFAULT_VOICE_ID = 'vi-VN-HoaiMyNeural';

export function findVoice(id: string | null | undefined): Voice | undefined {
  if (!id) return undefined;
  return VOICES.find((v) => v.id === id);
}
