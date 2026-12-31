import { currentPosition } from './talkover';
import type { StateDTO } from './types';

const SECOND = 1000;
const MINUTE = 60 * SECOND;
const HOUR = 60 * MINUTE;

export const POLL_PLAYING_MS = 10 * SECOND;
export const POLL_INTRO_MS = 3 * SECOND;
export const POLL_IDLE_MS = 30 * SECOND;
export const POLL_QUIET_MS = HOUR;

// Máy loa bị tắt giữa chừng thì server vẫn ghi "đang phát" ⇒ quá lâu thì coi như không còn phát
const STALE_PLAYING_MS = 3 * HOUR;

// Đoạn đọc lời nhắn chỉ dài vài chục giây; quá mức này mà máy loa chưa báo gì thì về nhịp thường
const INTRO_MAX_MS = MINUTE;

// Ngoài giờ làm (giờ VN): 20h–7h và cuối tuần
export function isQuietTime(now: number): boolean {
  const vn = new Date(now + 7 * HOUR);
  const day = vn.getUTCDay();
  const hour = vn.getUTCHours();
  return day === 0 || day === 6 || hour < 7 || hour >= 20;
}

// Bao lâu thì hỏi server một lần. Neon miễn phí chỉ ngủ khi 5 phút không có truy vấn, và mỗi tháng có hạn giờ chạy
// ⇒ ngoài giờ làm mà không phát gì thì gần như ngừng hỏi, để tab bỏ quên qua đêm không ăn hết hạn mức.
export function pollDelayMs(state: StateDTO | null, now = Date.now()): number {
  if (!state) return POLL_IDLE_MS;
  const { mode, startedAt } = state.player;
  const playing =
    mode === 'PLAYING' &&
    state.current !== null &&
    startedAt !== null &&
    now - new Date(startedAt).getTime() < STALE_PLAYING_MS;
  if (playing) return playingDelayMs(state, now);
  return isQuietTime(now) ? POLL_QUIET_MS : POLL_IDLE_MS;
}

// Lúc chuyển bài thì hỏi nhanh hơn để kịp hiện lời nhắn đang đọc, và hỏi ngay sau khi bài kết thúc
function playingDelayMs({ player, current }: StateDTO, now: number): number {
  const age = now - new Date(player.startedAt ?? now).getTime();
  if (current?.podcastUrl && player.phase !== 'song' && age < INTRO_MAX_MS) return POLL_INTRO_MS;
  const position = currentPosition(player, now);
  if (position === null || !current?.durationSec) return POLL_PLAYING_MS;
  const leftMs = (current.durationSec - position) * SECOND;
  // Quá giờ mà chưa sang bài (máy loa kẹt mạng) thì về nhịp thường
  return leftMs < -5 * SECOND ? POLL_PLAYING_MS : Math.min(POLL_PLAYING_MS, Math.max(0, leftMs) + 1500);
}
