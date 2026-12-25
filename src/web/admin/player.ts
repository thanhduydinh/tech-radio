import type { SongDTO } from '../../../shared/types';

declare global {
  interface Window {
    YT: any;
    onYouTubeIframeAPIReady?: () => void;
  }
}

export type PlayerPhase = 'idle' | 'podcast' | 'song';
export type FinishedCallback = (
  songId: string,
  result: 'PLAYED' | 'ERROR',
  errorReason?: string,
) => void;

const POD_VOL_KEY = 'techRadioPodVol';
const YT_ERROR_CODES = new Set([2, 5, 100, 101, 150]);

function readStoredVolume(): number {
  const raw = localStorage.getItem(POD_VOL_KEY);
  if (raw === null) return 80;
  const num = Number(raw);
  if (!Number.isFinite(num)) return 80;
  return Math.max(0, Math.min(100, Math.round(num)));
}

export class RadioPlayer {
  private audio: HTMLAudioElement;
  private onFinished: FinishedCallback;
  private onPhaseChange?: (phase: PlayerPhase) => void;

  private yt: any = null;
  private ytReady = false;
  private ytInitStarted = false;
  private pendingVideoId: string | null = null;

  private currentSong: SongDTO | null = null;
  private phase: PlayerPhase = 'idle';
  private volume: number;

  constructor(
    audio: HTMLAudioElement,
    onFinished: FinishedCallback,
    onPhaseChange?: (phase: PlayerPhase) => void,
  ) {
    this.audio = audio;
    this.onFinished = onFinished;
    this.onPhaseChange = onPhaseChange;
    this.volume = readStoredVolume();
    this.audio.volume = this.volume / 100;
    this.initYouTube();
  }

  private setPhase(phase: PlayerPhase): void {
    this.phase = phase;
    this.onPhaseChange?.(phase);
  }

  private initYouTube(): void {
    if (this.ytInitStarted) return;
    this.ytInitStarted = true;

    const createPlayer = () => {
      if (this.yt || !window.YT?.Player) return;
      this.yt = new window.YT.Player('yt', {
        width: '100%',
        height: '100%',
        playerVars: { autoplay: 0, controls: 1, playsinline: 1 },
        events: {
          onReady: () => {
            this.ytReady = true;
            if (this.pendingVideoId) {
              const id = this.pendingVideoId;
              this.pendingVideoId = null;
              this.yt.loadVideoById(id);
            }
          },
          onStateChange: (event: { data: number }) => {
            if (event.data === 0 && this.phase === 'song' && this.currentSong) {
              const songId = this.currentSong.id;
              this.onFinished(songId, 'PLAYED');
            }
          },
          onError: (event: { data: number }) => {
            if (YT_ERROR_CODES.has(event.data) && this.currentSong) {
              const songId = this.currentSong.id;
              this.onFinished(songId, 'ERROR', `YouTube lỗi ${event.data}`);
            }
          },
        },
      });
    };

    if (window.YT?.Player) {
      createPlayer();
      return;
    }

    const prevReady = window.onYouTubeIframeAPIReady;
    window.onYouTubeIframeAPIReady = () => {
      prevReady?.();
      createPlayer();
    };

    const existing = document.querySelector<HTMLScriptElement>(
      'script[src="https://www.youtube.com/iframe_api"]',
    );
    if (!existing) {
      const script = document.createElement('script');
      script.src = 'https://www.youtube.com/iframe_api';
      document.head.appendChild(script);
    }
  }

  private loadYouTubeVideo(youtubeId: string): void {
    if (this.yt && this.ytReady) {
      this.pendingVideoId = null;
      this.yt.loadVideoById(youtubeId);
    } else {
      this.pendingVideoId = youtubeId;
    }
  }

  private clearAudio(): void {
    this.audio.pause();
    this.audio.onended = null;
    this.audio.onerror = null;
    if (this.audio.hasAttribute('src')) {
      this.audio.removeAttribute('src');
      this.audio.load();
    }
  }

  getCurrentId(): string | null {
    return this.currentSong?.id ?? null;
  }

  getPhase(): PlayerPhase {
    return this.phase;
  }

  getPodcastVolume(): number {
    return this.volume;
  }

  setPodcastVolume(vol: number): void {
    const clamped = Math.max(0, Math.min(100, Math.round(vol)));
    this.volume = clamped;
    localStorage.setItem(POD_VOL_KEY, String(clamped));
    this.audio.volume = clamped / 100;
  }

  play(song: SongDTO): void {
    this.currentSong = song;
    this.pendingVideoId = null;
    this.clearAudio();

    if (song.podcastUrl) {
      if (this.yt && this.ytReady) {
        try {
          this.yt.stopVideo();
        } catch {
          // ignore if player not active
        }
      }
      this.setPhase('podcast');
      this.audio.src = song.podcastUrl;
      this.audio.volume = this.volume / 100;

      const startSongPhase = () => {
        if (this.currentSong?.id !== song.id || this.phase !== 'podcast') return;
        this.audio.onended = null;
        this.audio.onerror = null;
        this.setPhase('song');
        this.loadYouTubeVideo(song.youtubeId);
      };

      this.audio.onended = startSongPhase;
      this.audio.onerror = startSongPhase;
      void this.audio.play().catch((err: unknown) => {
        // Trình duyệt chặn tự phát (NotAllowedError) hoặc không đọc được file (NotSupportedError) ⇒ bỏ podcast,
        // phát luôn bài nhạc thay vì kẹt ở phần podcast. AbortError (do bấm Tạm dừng / đổi bài) thì bỏ qua.
        const name = err instanceof DOMException ? err.name : '';
        if (name === 'NotAllowedError' || name === 'NotSupportedError') startSongPhase();
      });
      return;
    }

    this.setPhase('song');
    this.loadYouTubeVideo(song.youtubeId);
  }

  pause(): void {
    if (this.phase === 'podcast') {
      this.audio.pause();
    } else if (this.phase === 'song' && this.yt && this.ytReady) {
      this.yt.pauseVideo();
    }
  }

  resume(): void {
    if (this.phase === 'podcast') {
      void this.audio.play().catch(() => {});
    } else if (this.phase === 'song' && this.yt && this.ytReady) {
      this.yt.playVideo();
    }
  }

  stop(): void {
    this.clearAudio();
    this.pendingVideoId = null;
    if (this.yt && this.ytReady) {
      try {
        this.yt.stopVideo();
      } catch {
        // ignore
      }
    }
    this.currentSong = null;
    this.setPhase('idle');
  }
}
