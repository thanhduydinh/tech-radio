export type SongStatus = 'QUEUED' | 'PLAYING' | 'PLAYED' | 'SKIPPED' | 'ERROR';
export type PlayerMode = 'STOPPED' | 'PLAYING' | 'PAUSED';
export type ReadStyle = 'vui' | 'am' | 'tin'; // kiểu đọc lời nhắn: vui · ấm áp · bản tin
export type PlayPhase = 'podcast' | 'song';

export interface Voice {
  id: string;
  name: string;
  desc: string;
  gender: 'female' | 'male';
  featured?: boolean; // hiện trước, giọng còn lại nằm trong «Xem thêm»
  sampleUrl?: string; // mẫu thu sẵn để nghe thử; không có thì tạo tiếng trực tiếp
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
  readStyle: ReadStyle | null;
  durationSec: number | null;
  vocalStartSec: number | null; // giây ca sĩ bắt đầu hát, null = chưa biết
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
    phase: PlayPhase | null; // null = máy loa chưa báo
    positionSec: number | null; // vị trí NHẠC tại thời điểm positionAt
    positionAt: string | null;
  };
  current: SongDTO | null;
  queue: SongDTO[];
  played: SongDTO[]; // played = hôm nay (giờ VN), mới nhất trước, tối đa 50, trừ bài đang chờ / đang phát lại
}

export interface AddSongBody {
  url: string;
  requesterName?: string; // để trống ⇒ 'Ẩn danh'
  podcastText?: string;
  voiceId?: string;
  readStyle?: ReadStyle;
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
  readStyle?: ReadStyle;
  vocalStartSec?: number | null; // null = tự tính
}

export interface ProgressBody {
  currentSongId: string;
  phase: PlayPhase;
  positionSec: number;
  durationSec: number | null;
}

export interface ApiError {
  error: string;
}

export const LIMITS = {
  podcastText: 300,
  requesterName: 40,
  // Cả văn phòng thường ra Internet bằng 1 IP ⇒ giới hạn chính tính theo IP + tên người gửi,
  // giới hạn theo IP chỉ để chặn spam (đổi tên liên tục)
  songsPerSenderPer10Min: 3,
  songsPerIpPer10Min: 30,
  previewPerIpPerMin: 30,
  loginMaxFailures: 5,
  loginLockMinutes: 15,
} as const;
