import { describe, expect, it } from 'vitest';
import { isQuietTime, POLL_IDLE_MS, POLL_INTRO_MS, POLL_PLAYING_MS, POLL_QUIET_MS, pollDelayMs } from './poll';
import type { SongDTO, StateDTO } from './types';

const at = (iso: string) => new Date(iso).getTime();
const WORK = at('2026-12-25T10:00:00+07:00'); // thứ Sáu
const NIGHT = at('2026-12-25T23:00:00+07:00');

function state(mode: StateDTO['player']['mode'], startedAt: number | null): StateDTO {
  const current = startedAt === null ? null : ({ id: 'a' } as SongDTO);
  return {
    version: 1,
    player: {
      mode,
      currentSongId: current?.id ?? null,
      startedAt: startedAt === null ? null : new Date(startedAt).toISOString(),
      phase: null,
      positionSec: null,
      positionAt: null,
    },
    current,
    queue: [],
    played: [],
  };
}

describe('isQuietTime', () => {
  it('tính theo giờ Việt Nam, gồm cả cuối tuần', () => {
    expect(isQuietTime(at('2026-12-25T06:59:00+07:00'))).toBe(true);
    expect(isQuietTime(at('2026-12-25T07:00:00+07:00'))).toBe(false);
    expect(isQuietTime(at('2026-12-25T19:59:00+07:00'))).toBe(false);
    expect(isQuietTime(at('2026-12-25T20:00:00+07:00'))).toBe(true);
    expect(isQuietTime(at('2026-12-26T10:00:00+07:00'))).toBe(true);
  });
});

describe('pollDelayMs', () => {
  it('đang phát thì hỏi nhanh, kể cả ngoài giờ', () => {
    expect(pollDelayMs(state('PLAYING', WORK - 60_000), WORK)).toBe(POLL_PLAYING_MS);
    expect(pollDelayMs(state('PLAYING', NIGHT - 60_000), NIGHT)).toBe(POLL_PLAYING_MS);
  });

  it('không phát gì thì chậm lại, ngoài giờ gần như ngừng', () => {
    expect(pollDelayMs(state('PLAYING', null), WORK)).toBe(POLL_IDLE_MS);
    expect(pollDelayMs(state('PAUSED', WORK - 60_000), WORK)).toBe(POLL_IDLE_MS);
    expect(pollDelayMs(state('STOPPED', null), NIGHT)).toBe(POLL_QUIET_MS);
  });

  it('bài "đang phát" từ quá lâu (máy loa đã tắt) không giữ nhịp nhanh', () => {
    expect(pollDelayMs(state('PLAYING', WORK), NIGHT)).toBe(POLL_QUIET_MS);
  });

  it('chưa có dữ liệu thì thử lại sau 30 giây', () => {
    expect(pollDelayMs(null, NIGHT)).toBe(POLL_IDLE_MS);
  });

  it('đang đọc lời nhắn thì hỏi nhanh hơn, quá 1 phút không thấy máy loa báo thì thôi', () => {
    const intro = state('PLAYING', WORK - 5_000);
    intro.current!.podcastUrl = '/api/songs/a/podcast';
    expect(pollDelayMs(intro, WORK)).toBe(POLL_INTRO_MS);
    expect(pollDelayMs(intro, WORK + 120_000)).toBe(POLL_PLAYING_MS);
    intro.player.phase = 'song';
    expect(pollDelayMs(intro, WORK)).toBe(POLL_PLAYING_MS);
  });

  it('sắp hết bài thì hỏi ngay sau khi bài kết thúc', () => {
    const song = state('PLAYING', WORK - 200_000);
    song.current!.durationSec = 200;
    Object.assign(song.player, { phase: 'song', positionSec: 196, positionAt: new Date(WORK).toISOString() });
    expect(pollDelayMs(song, WORK)).toBe(5_500);
    expect(pollDelayMs(song, WORK + 60_000)).toBe(POLL_PLAYING_MS);
  });
});
