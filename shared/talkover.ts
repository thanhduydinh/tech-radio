import type { StateDTO } from './types';

// Chưa biết lúc nào vào lời thì coi như nhạc dạo dài chừng này
export const DEFAULT_VOCAL_START_SEC = 8;
const GAP_SEC = 0.5; // đọc xong trước khi vào lời một nhịp
const MAX_VOICE_DELAY_SEC = 1;

// Canh để AI đọc xong ngay trước khi ca sĩ bắt đầu hát.
// musicDelaySec: nhạc vào sau khi giọng đã đọc bao lâu (0 = nhạc vào trước)
// voiceDelaySec: giọng vào sau khi nhạc chạy bao lâu
export function planTalkOver(
  voiceSec: number,
  vocalStartSec: number | null,
): { musicDelaySec: number; voiceDelaySec: number } {
  const spare = (vocalStartSec ?? DEFAULT_VOCAL_START_SEC) - GAP_SEC - voiceSec;
  return {
    musicDelaySec: Math.max(0, -spare),
    voiceDelaySec: Math.min(MAX_VOICE_DELAY_SEC, Math.max(0, spare)),
  };
}

// Bài đang ở giây thứ mấy, null = máy loa chưa báo
export function currentPosition(player: StateDTO['player'], now = Date.now()): number | null {
  const { mode, positionSec, positionAt } = player;
  if (positionSec === null || positionAt === null) return null;
  if (mode !== 'PLAYING') return positionSec;
  const elapsed = (now - new Date(positionAt).getTime()) / 1000;
  return positionSec + Math.max(0, elapsed);
}
