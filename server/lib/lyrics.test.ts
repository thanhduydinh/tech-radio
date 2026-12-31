import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fetchVocalStart, firstLyricSec } from './lyrics.js';

const fetchMock = vi.fn();
const song = (trackName: string, start: string) => ({ trackName, syncedLyrics: `[${start}] Lời đầu\n[01:00.00] Lời sau` });
const reply = (results: unknown) => fetchMock.mockResolvedValue(new Response(JSON.stringify(results)));

beforeEach(() => {
  vi.resetAllMocks();
  vi.stubGlobal('fetch', fetchMock);
  vi.spyOn(console, 'warn').mockImplementation(() => {});
});

describe('firstLyricSec', () => {
  it('bỏ dòng trống và dòng chỉ có nốt nhạc', () => {
    expect(firstLyricSec('[00:01.00]\n[00:05.20] ♪\n[01:02.50] Lời')).toBe(62.5);
    expect(firstLyricSec('không có mốc')).toBeNull();
  });
});

describe('fetchVocalStart', () => {
  it('lấy trung vị, bỏ bài khác tên và mốc quá sớm', async () => {
    reply([
      song('Lạ Lùng', '00:18.10'),
      song('lạ lùng', '00:18.24'),
      song('Lạ Lùng', '00:40.00'),
      song('Lạ Lùng', '00:00.30'),
      song('Bài Khác', '00:10.00'),
    ]);
    expect(await fetchVocalStart('Vũ. - Lạ Lùng (Official MV)')).toBe(18.2);
    const url = new URL(fetchMock.mock.calls[0][0]);
    expect(url.searchParams.get('q')).not.toContain('Official');
  });

  it('không có kết quả hoặc lỗi mạng ⇒ null, không ném lỗi', async () => {
    reply([]);
    expect(await fetchVocalStart('a')).toBeNull();
    fetchMock.mockRejectedValue(new Error('đứt'));
    expect(await fetchVocalStart('a')).toBeNull();
    fetchMock.mockResolvedValue(new Response('', { status: 500 }));
    expect(await fetchVocalStart('a')).toBeNull();
  });
});
