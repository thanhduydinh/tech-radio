export interface Voice {
  id: string;
  name: string;
  desc: string;
  gender: 'female' | 'male';
}

export const VOICES: Voice[] = [
  {
    id: 'vi-VN-Wavenet-A',
    name: 'Nữ 1',
    desc: 'Wavenet · trẻ trung',
    gender: 'female',
  },
  {
    id: 'vi-VN-Wavenet-B',
    name: 'Nam 1',
    desc: 'Wavenet · trầm ấm',
    gender: 'male',
  },
  {
    id: 'vi-VN-Wavenet-C',
    name: 'Nữ 2',
    desc: 'Wavenet · nhẹ nhàng',
    gender: 'female',
  },
  {
    id: 'vi-VN-Wavenet-D',
    name: 'Nam 2',
    desc: 'Wavenet · rõ ràng',
    gender: 'male',
  },
  {
    id: 'vi-VN-Neural2-A',
    name: 'Nữ 3',
    desc: 'Neural2 · tự nhiên',
    gender: 'female',
  },
  {
    id: 'vi-VN-Neural2-D',
    name: 'Nam 3',
    desc: 'Neural2 · tự nhiên',
    gender: 'male',
  },
];

export const DEFAULT_VOICE_ID = 'vi-VN-Wavenet-A';

export function findVoice(id: string | null | undefined): Voice | undefined {
  if (!id) return undefined;
  return VOICES.find((v) => v.id === id);
}
