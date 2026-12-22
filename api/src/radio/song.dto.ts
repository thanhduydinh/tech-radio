import { Song } from './song.entity.js';
import { findVoice } from './voices.js';

export function toSongDto(s: Song) {
  // podcastAudio, ipHash có select: false nên GET không nạp, nhưng entity vừa
  // save() vẫn mang ipHash do ta gán ⇒ bỏ hẳn ra để không bao giờ lộ ra JSON
  const {
    podcastMime,
    updatedAt,
    createdAt,
    playedAt,
    ipHash: _ipHash,
    podcastAudio: _podcastAudio,
    ...rest
  } = s;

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
