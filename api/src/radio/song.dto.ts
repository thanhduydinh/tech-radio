import { Song } from './song.entity.js';
import { findVoice } from './voices.js';

export function toSongDto(s: Song) {
  // podcastAudio, ipHash có select: false nên không được nạp từ DB
  const { podcastMime, updatedAt, createdAt, playedAt, ...rest } = s;

  const voice = s.voiceId ? findVoice(s.voiceId) : undefined;

  return {
    ...rest,
    voiceName: voice?.name ?? null,
    podcastUrl: podcastMime
      ? `/api/songs/${s.id}/podcast?v=${updatedAt.getTime()}`
      : null,
    createdAt: createdAt.toISOString(),
    playedAt: playedAt ? playedAt.toISOString() : null,
  };
}

export type SongDto = ReturnType<typeof toSongDto>;
