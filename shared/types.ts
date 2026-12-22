export type SongStatus = 'QUEUED' | 'PLAYING' | 'PLAYED' | 'SKIPPED' | 'ERROR';
export type PlayerMode = 'STOPPED' | 'PLAYING' | 'PAUSED';

export interface Voice {
  id: string;
  name: string;
  desc: string;
  gender: 'female' | 'male';
}

export interface SongDTO {
  id: string;
  youtubeId: string;
  title: string;
  channel: string | null;
  thumbnailUrl: string | null;
  requesterName: string;
  podcastText: string | null;
  voiceId: string | null;
  voiceName: string | null;
  podcastUrl: string | null; // `/api/songs/<id>/podcast?v=<updatedAt ms>` hoặc null
  status: SongStatus;
  position: number;
  errorReason: string | null;
  createdAt: string;
  playedAt: string | null;
}

export interface StateDTO {
  version: number;
  player: {
    mode: PlayerMode;
    currentSongId: string | null;
    startedAt: string | null;
  };
  current: SongDTO | null;
  queue: SongDTO[];
  played: SongDTO[]; // played = hôm nay (giờ VN), mới nhất trước, tối đa 50
}

export interface AddSongBody {
  url: string;
  requesterName: string;
  podcastText?: string;
  voiceId?: string;
}

export interface YoutubePreviewDTO {
  youtubeId: string;
  title: string;
  channel: string | null;
  thumbnailUrl: string | null;
}

export interface NextBody {
  currentSongId: string;
  result: 'PLAYED' | 'SKIPPED' | 'ERROR';
  errorReason?: string;
}

export interface UpdateSongBody {
  requesterName?: string;
  podcastText?: string | null;
  voiceId?: string;
}

export interface ApiError {
  error: string;
}

export const LIMITS = {
  podcastText: 300,
  requesterName: 40,
  songsPerIpPer10Min: 3,
  previewPerIpPerMin: 10,
} as const;
