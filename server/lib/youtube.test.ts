import { describe, expect, it } from 'vitest';
import { parseYoutubeId } from './youtube.js';

describe('parseYoutubeId', () => {
  const validCases: Array<[string, string]> = [
    ['https://www.youtube.com/watch?v=dQw4w9WgXcQ', 'dQw4w9WgXcQ'],
    ['https://www.youtube.com/watch?v=dQw4w9WgXcQ&list=PL12345&t=42s', 'dQw4w9WgXcQ'],
    ['https://youtu.be/dQw4w9WgXcQ?si=share123&t=15', 'dQw4w9WgXcQ'],
    ['https://m.youtube.com/watch?v=dQw4w9WgXcQ', 'dQw4w9WgXcQ'],
    ['https://music.youtube.com/watch?v=dQw4w9WgXcQ&si=abc', 'dQw4w9WgXcQ'],
    ['https://www.youtube.com/shorts/dQw4w9WgXcQ', 'dQw4w9WgXcQ'],
    ['https://www.youtube.com/embed/dQw4w9WgXcQ?autoplay=1', 'dQw4w9WgXcQ'],
    ['https://www.youtube.com/live/dQw4w9WgXcQ?feature=share', 'dQw4w9WgXcQ'],
    ['dQw4w9WgXcQ', 'dQw4w9WgXcQ'],
    ['  https://youtu.be/abc_123-XYZ  ', 'abc_123-XYZ'],
  ];

  it.each(validCases)('trích xuất đúng id từ %s', (input, expected) => {
    expect(parseYoutubeId(input)).toBe(expected);
  });

  const invalidCases = [
    'https://google.com',
    'abc',
    'dQw4w9WgXc', // 10 ký tự
    '',
    '   ',
    'https://www.youtube.com/watch?v=too_short',
    'https://notyoutube.com/watch?v=dQw4w9WgXcQ',
    'https://www.youtube.com/channel/dQw4w9WgXcQ',
  ];

  it.each(invalidCases)('trả về null với input không hợp lệ: %j', (input) => {
    expect(parseYoutubeId(input)).toBeNull();
  });
});
