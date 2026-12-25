import type { StateDTO } from './types';

const SECOND = 1000;
const MINUTE = 60 * SECOND;
const HOUR = 60 * MINUTE;

export const POLL_PLAYING_MS = 10 * SECOND;
export const POLL_IDLE_MS = 30 * SECOND;
export const POLL_QUIET_MS = HOUR;

// Máy loa bị tắt giữa chừng thì server vẫn ghi "đang phát" ⇒ quá lâu thì coi như không còn phát
const STALE_PLAYING_MS = 3 * HOUR;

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
  if (playing) return POLL_PLAYING_MS;
  return isQuietTime(now) ? POLL_QUIET_MS : POLL_IDLE_MS;
}
