import { describe, expect, it } from 'vitest';
import { mockSynthesize } from './mock.js';

describe('mockSynthesize', () => {
  it.each([
    '',
    'Chúc mọi người buổi sáng vui vẻ!',
    'a'.repeat(500), // vượt ngưỡng tối đa 8 giây
  ])('tạo file WAV hợp lệ với độ dài đúng công thức (len=%s)', (text) => {
    const wav = mockSynthesize(text);

    expect(wav.subarray(0, 4).toString('ascii')).toBe('RIFF');
    expect(wav.subarray(8, 12).toString('ascii')).toBe('WAVE');

    const expectedDuration = Math.min(1 + text.length / 30, 8);
    const expectedDataSize = Math.floor(16_000 * expectedDuration) * 2;
    expect(wav.length).toBe(44 + expectedDataSize);
    expect(wav.readUInt32LE(40)).toBe(expectedDataSize);
  });
});
