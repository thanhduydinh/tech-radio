import { cleanTitle } from '../../shared/title.js';

// LRCLIB: kho lời bài hát có mốc thời gian, miễn phí, không cần khoá. Chỉ gửi tên bài, không gửi lời nhắn hay tên người.
const ENDPOINT = 'https://lrclib.net/api/search';
const TIMEOUT_MS = 4_000;
// Mốc quá sớm thường là dòng ghi tên bài / nhạc sĩ, quá muộn thường là file lời bị lệch
const MIN_START_SEC = 3;
const MAX_START_SEC = 90;

interface LyricsResult {
  trackName?: string | null;
  syncedLyrics?: string | null;
}

function simplify(text: string): string {
  return text
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .replace(/đ/gi, 'd')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();
}

export function firstLyricSec(syncedLyrics: string): number | null {
  for (const line of syncedLyrics.split('\n')) {
    const match = /^\s*\[(\d+):(\d+(?:\.\d+)?)\](.*)$/.exec(line);
    if (match && /\p{L}/u.test(match[3])) return Number(match[1]) * 60 + Number(match[2]);
  }
  return null;
}

// Giây ca sĩ bắt đầu hát, null = không biết. Không bao giờ ném lỗi: thiếu mốc thì vẫn phát được bài
export async function fetchVocalStart(title: string): Promise<number | null> {
  try {
    const query = cleanTitle(title);
    const url = `${ENDPOINT}?${new URLSearchParams({ q: query.replace(/[|–—-]+/g, ' ') })}`;
    const res = await fetch(url, {
      headers: { 'User-Agent': 'tech-radio' },
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (!res.ok) return null;

    const wanted = ` ${simplify(query)} `;
    const starts = ((await res.json()) as LyricsResult[])
      .filter((r) => r.syncedLyrics && r.trackName && wanted.includes(` ${simplify(cleanTitle(r.trackName))} `))
      .map((r) => firstLyricSec(r.syncedLyrics ?? ''))
      .filter((sec) => sec !== null)
      .filter((sec) => sec >= MIN_START_SEC && sec <= MAX_START_SEC)
      .sort((a, b) => a - b);
    // Nhiều người đóng góp mốc khác nhau ⇒ lấy trung vị
    const middle = starts.at(Math.floor((starts.length - 1) / 2));
    return starts.length > 0 && middle !== undefined ? Math.round(middle * 10) / 10 : null;
  } catch (err) {
    console.warn('[lyrics] không tra được mốc vào lời:', err instanceof Error ? err.message : err);
    return null;
  }
}
