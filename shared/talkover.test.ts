import { describe, expect, it } from 'vitest';
import { currentPosition, planTalkOver } from './talkover';
import type { StateDTO } from './types';

describe('planTalkOver', () => {
  it('lời nhắn ngắn hơn nhạc dạo ⇒ nhạc vào trước, giọng vào sau tối đa 1 giây', () => {
    expect(planTalkOver(8, 18.5)).toEqual({ musicDelaySec: 0, voiceDelaySec: 1 });
    expect(planTalkOver(10, 11)).toEqual({ musicDelaySec: 0, voiceDelaySec: 0.5 });
  });

  it('lời nhắn dài hơn nhạc dạo ⇒ giọng đọc trước, nhạc vào sau', () => {
    expect(planTalkOver(20, 12.5)).toEqual({ musicDelaySec: 8, voiceDelaySec: 0 });
  });

  it('chưa biết lúc vào lời ⇒ coi nhạc dạo dài 8 giây', () => {
    expect(planTalkOver(10, null)).toEqual({ musicDelaySec: 2.5, voiceDelaySec: 0 });
  });
});

describe('currentPosition', () => {
  const player: StateDTO['player'] = {
    mode: 'PLAYING',
    currentSongId: 'a',
    startedAt: null,
    phase: 'song',
    positionSec: 30,
    positionAt: '2026-12-31T03:00:00.000Z',
  };
  const later = new Date('2026-12-31T03:00:12.000Z').getTime();

  it('đang phát thì chạy tiếp, tạm dừng thì đứng yên', () => {
    expect(currentPosition(player, later)).toBe(42);
    expect(currentPosition({ ...player, mode: 'PAUSED' }, later)).toBe(30);
  });

  it('đồng hồ máy chậm hơn server thì không lùi; chưa báo thì null', () => {
    expect(currentPosition(player, later - 60_000)).toBe(30);
    expect(currentPosition({ ...player, positionAt: null }, later)).toBeNull();
  });
});
