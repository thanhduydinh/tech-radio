import type { Voice } from '../../shared/types.js';
import { env } from '../env.js';

const GEMINI_PREFIX = 'gemini-';

// Phần sau "gemini-" trong id là tên giọng của Google, `name` là tên hiển thị
const GEMINI_VOICES: Voice[] = (
  [
    { id: 'gemini-Sulafat', name: 'Thu Hà', desc: 'Nữ · ấm', gender: 'female', featured: true },
    { id: 'gemini-Vindemiatrix', name: 'Mai Anh', desc: 'Nữ · dịu', gender: 'female', featured: true },
    { id: 'gemini-Achird', name: 'Quang Huy', desc: 'Nam · thân thiện', gender: 'male', featured: true },
    { id: 'gemini-Charon', name: 'Đức Long', desc: 'Nam · dẫn chương trình', gender: 'male', featured: true },
    { id: 'gemini-Achernar', name: 'Ngọc Lan', desc: 'Nữ · mềm', gender: 'female' },
    { id: 'gemini-Algieba', name: 'Minh Quân', desc: 'Nam · mượt', gender: 'male' },
  ] satisfies Voice[]
).map((v) => ({ ...v, sampleUrl: `/voices/${v.id.slice(GEMINI_PREFIX.length)}.wav` }));

const EDGE_VOICES: Voice[] = [
  { id: 'vi-VN-HoaiMyNeural', name: 'Hoài My', desc: 'Nữ · cơ bản', gender: 'female' },
  { id: 'vi-VN-NamMinhNeural', name: 'Nam Minh', desc: 'Nam · cơ bản', gender: 'male' },
];

// Giọng dự phòng cuối cùng, không cho chọn; lưu theo bài để trang hiện đúng giọng đã đọc
export const GOOGLE_VOICE: Voice = {
  id: 'google-vi',
  name: 'Google Dịch',
  desc: 'Nữ · dự phòng',
  gender: 'female',
};

// Giọng cho người dùng chọn: chưa có khoá Gemini thì chỉ còn giọng Edge
export const VOICES: Voice[] = env.GEMINI_API_KEY ? [...GEMINI_VOICES, ...EDGE_VOICES] : EDGE_VOICES;

export const DEFAULT_VOICE_ID = VOICES[0].id;

export function findVoice(id: string | null | undefined): Voice | undefined {
  if (!id) return undefined;
  return [...GEMINI_VOICES, ...EDGE_VOICES, GOOGLE_VOICE].find((v) => v.id === id);
}

// Tên giọng của Google, null nếu không phải giọng Gemini
export function geminiVoiceName(voice: Voice): string | null {
  return voice.id.startsWith(GEMINI_PREFIX) ? voice.id.slice(GEMINI_PREFIX.length) : null;
}

export function edgeVoiceFor(gender: Voice['gender']): string {
  return (EDGE_VOICES.find((v) => v.gender === gender) ?? EDGE_VOICES[0]).id;
}
