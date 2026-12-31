import type { PlayPhase, SongDTO } from '../../../shared/types';
import { DEFAULT_VOCAL_START_SEC, planTalkOver } from '../../../shared/talkover';

declare global {
  interface Window {
    YT: any;
    onYouTubeIframeAPIReady?: () => void;
  }
}

export type PlayerPhase = 'idle' | PlayPhase;
export type FinishedCallback = (
  songId: string,
  result: 'PLAYED' | 'ERROR',
  errorReason?: string,
) => void;

interface PlayerProgress {
  songId: string;
  phase: PlayPhase;
  positionSec: number;
  durationSec: number | null;
}

const VOICE_VOL_KEY = 'techRadioPodVol';
const SONG_VOL_KEY = 'techRadioSongVol';
const YT_ERROR_CODES = new Set([2, 5, 100, 101, 150]);
const YT_ENDED = 0;
const YT_PLAYING = 1;

const DUCK_RATIO = 0.18; // nhạc nền nhỏ còn chừng này khi AI đang đọc
const FADE_UP_MS = 1500;
const FADE_OUT_SEC = 3; // cuối bài nhỏ dần để giao sang bài sau
const FADE_OUT_MIN_DURATION_SEC = 20;
const FADE_STEP_MS = 50;
const WATCH_MS = 500;
const METADATA_TIMEOUT_MS = 3000;
const MUSIC_START_TIMEOUT_MS = 4000;
const DRIFT_SEC = 2;
const VOICE_BOOST = 1.6;

function clampVolume(value: number): number {
  return Math.max(0, Math.min(100, Math.round(value)));
}

function readVolume(key: string, fallback: number): number {
  const raw = localStorage.getItem(key);
  const num = Number(raw);
  return raw === null || !Number.isFinite(num) ? fallback : clampVolume(num);
}

export class RadioPlayer {
  private yt: any = null;
  private ytReady = false;
  private ytInitStarted = false;
  private pendingVideoId: string | null = null;

  private currentSong: SongDTO | null = null;
  private phase: PlayerPhase = 'idle';
  private paused = false;
  private voiceVolume = readVolume(VOICE_VOL_KEY, 80);
  private songVolume = readVolume(SONG_VOL_KEY, 100);
  private audioContext: AudioContext | null = null;

  // Trạng thái của lượt phát hiện tại, đặt lại trong resetRun()
  private run = 0; // tăng mỗi lần đổi bài ⇒ callback của bài cũ tự bỏ qua
  private musicLoaded = false;
  private musicPlaying = false;
  private musicEnded = false;
  private voiceStarted = false;
  private voiceDelayMs = 0;
  private voiceTimer: number | undefined;
  private fadeTimer: number | undefined;
  private level = 1; // 0–1, nhân với songVolume
  private fadingOut = false;
  private reported: { at: number; positionSec: number } | null = null;

  constructor(
    private audio: HTMLAudioElement,
    private onFinished: FinishedCallback,
    private onMusicLoad?: () => void, // vừa ra lệnh tải video
    private onMusicStart?: () => void, // video bắt đầu chạy
    private onProgress?: (progress: PlayerProgress) => void,
  ) {
    this.audio.volume = this.voiceVolume / 100;
    this.initYouTube();
    window.setInterval(() => this.watchEnding(), WATCH_MS);
  }

  private setPhase(phase: PlayerPhase): void {
    this.phase = phase;
  }

  // Gọi ngay trong lúc người dùng bấm nút: trình duyệt chỉ cho phép mở âm thanh lúc đó.
  // Giọng đọc đi qua bộ nén để to và đều hơn, không bị nhạc nền lấn
  unlock(): void {
    if (!this.audioContext && typeof AudioContext !== 'undefined') {
      const context = new AudioContext();
      const compressor = new DynamicsCompressorNode(context, {
        threshold: -24,
        ratio: 4,
        attack: 0.005,
        release: 0.2,
      });
      const gain = new GainNode(context, { gain: VOICE_BOOST });
      context.createMediaElementSource(this.audio).connect(compressor).connect(gain).connect(context.destination);
      this.audioContext = context;
    }
    void this.audioContext?.resume();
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
            if (this.pendingVideoId) this.loadVideo(this.pendingVideoId);
          },
          onStateChange: (event: { data: number }) => this.handleYouTubeState(event.data),
          onError: (event: { data: number }) => {
            if (YT_ERROR_CODES.has(event.data) && this.musicLoaded) {
              this.finish('ERROR', `YouTube lỗi ${event.data}`);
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

  private handleYouTubeState(state: number): void {
    if (!this.currentSong || !this.musicLoaded) return;
    if (state === YT_PLAYING) {
      if (this.paused) {
        this.yt.pauseVideo(); // video tải xong sau khi đã bấm Tạm dừng
        return;
      }
      this.applyMusicVolume();
      const first = !this.musicPlaying;
      this.musicPlaying = true;
      if (first) this.onMusicStart?.();
      if (this.phase === 'podcast' && !this.voiceStarted) this.scheduleVoice(this.voiceDelayMs);
      if (first || this.hasDrifted()) this.report();
    } else if (state === YT_ENDED && this.musicPlaying) {
      this.musicEnded = true;
      // Bài quá ngắn, hết trước khi AI đọc xong ⇒ chờ đọc xong
      if (this.phase === 'song') this.finish('PLAYED');
    }
  }

  // Báo đúng một lần cho mỗi lượt phát
  private finish(result: 'PLAYED' | 'ERROR', errorReason?: string): void {
    const songId = this.currentSong?.id;
    if (!songId) return;
    this.resetRun(); // currentSong giữ tới khi có bài kế, để lần hỏi server xen giữa không phát lại bài vừa hết
    this.onFinished(songId, result, errorReason);
  }

  private resetRun(): void {
    this.run += 1;
    window.clearTimeout(this.voiceTimer);
    this.stopFade();
    this.audio.pause();
    this.audio.onended = null;
    this.audio.onerror = null;
    this.audio.ontimeupdate = null;
    this.audio.onloadedmetadata = null;
    if (this.audio.hasAttribute('src')) {
      this.audio.removeAttribute('src');
      this.audio.load();
    }
    this.pendingVideoId = null;
    this.paused = false;
    this.musicLoaded = false;
    this.musicPlaying = false;
    this.musicEnded = false;
    this.voiceStarted = false;
    this.voiceDelayMs = 0;
    this.fadingOut = false;
    this.reported = null;
  }

  private stopVideo(): void {
    if (!this.ytReady) return;
    try {
      this.yt.stopVideo();
    } catch {
      // trình phát chưa có video thì bỏ qua
    }
  }

  // ---- Âm lượng nhạc ----

  private applyMusicVolume(): void {
    if (this.ytReady) this.yt.setVolume(Math.round(this.songVolume * this.level));
  }

  private stopFade(): void {
    window.clearInterval(this.fadeTimer);
    this.fadeTimer = undefined;
  }

  private setLevel(level: number): void {
    this.stopFade();
    this.level = level;
    this.applyMusicVolume();
  }

  private fadeTo(target: number, ms: number): void {
    this.stopFade();
    const from = this.level;
    const startedAt = performance.now();
    this.fadeTimer = window.setInterval(() => {
      const progress = Math.min(1, (performance.now() - startedAt) / ms);
      this.level = from + (target - from) * progress;
      this.applyMusicVolume();
      if (progress === 1) this.stopFade();
    }, FADE_STEP_MS);
  }

  private watchEnding(): void {
    if (this.phase !== 'song' || !this.musicPlaying || this.paused || !this.ytReady) return;
    const duration = this.yt.getDuration();
    const left = duration - this.yt.getCurrentTime();
    if (this.fadingOut && left > FADE_OUT_SEC + 1) {
      this.fadingOut = false; // vừa tua ngược lại
      this.fadeTo(1, FADE_STEP_MS);
    } else if (!this.fadingOut && duration > FADE_OUT_MIN_DURATION_SEC && left <= FADE_OUT_SEC) {
      this.fadingOut = true;
      this.fadeTo(0, Math.max(FADE_STEP_MS, left * 1000));
    }
  }

  // ---- Báo tiến độ cho trang chung ----

  private position(): { positionSec: number; durationSec: number | null } {
    if (!this.musicPlaying) return { positionSec: 0, durationSec: null };
    const duration = this.yt.getDuration();
    return { positionSec: Math.max(0, this.yt.getCurrentTime() || 0), durationSec: duration >= 1 ? duration : null };
  }

  private hasDrifted(): boolean {
    if (!this.reported) return true;
    const expected = this.reported.positionSec + (Date.now() - this.reported.at) / 1000;
    return Math.abs(this.position().positionSec - expected) > DRIFT_SEC;
  }

  private report(): void {
    if (!this.currentSong || this.phase === 'idle') return;
    const progress = this.position();
    this.reported = { at: Date.now(), positionSec: progress.positionSec };
    this.onProgress?.({ songId: this.currentSong.id, phase: this.phase, ...progress });
  }

  // ---- Phát ----

  private loadVideo(youtubeId: string): void {
    this.musicLoaded = true;
    if (!this.ytReady) {
      this.pendingVideoId = youtubeId;
      return;
    }
    this.pendingVideoId = null;
    this.applyMusicVolume();
    this.yt.loadVideoById(youtubeId);
    this.onMusicLoad?.();
  }

  private startSongPhase(): void {
    if (!this.currentSong || this.phase !== 'podcast') return;
    window.clearTimeout(this.voiceTimer);
    this.audio.ontimeupdate = null;
    if (this.musicEnded) {
      this.finish('PLAYED');
      return;
    }
    this.setPhase('song');
    if (this.musicLoaded) {
      this.fadeTo(1, FADE_UP_MS);
    } else {
      this.setLevel(1);
      this.loadVideo(this.currentSong.youtubeId);
    }
    if (this.musicPlaying) this.report();
  }

  private scheduleVoice(delayMs: number): void {
    window.clearTimeout(this.voiceTimer);
    this.voiceTimer = window.setTimeout(() => this.startVoice(), delayMs);
  }

  private startVoice(): void {
    if (this.phase !== 'podcast' || this.paused) return;
    const run = this.run;
    const first = !this.voiceStarted;
    this.voiceStarted = true;
    if (first && !this.musicPlaying) this.report();
    void this.audio.play().catch((err: unknown) => {
      // Trình duyệt chặn tự phát (NotAllowedError) hoặc không đọc được file (NotSupportedError) ⇒ bỏ lời nhắn,
      // phát luôn bài nhạc. AbortError (do bấm Tạm dừng / đổi bài) thì bỏ qua.
      const name = err instanceof DOMException ? err.name : '';
      if (run === this.run && (name === 'NotAllowedError' || name === 'NotSupportedError')) this.startSongPhase();
    });
  }

  // Đã biết lời nhắn dài bao lâu ⇒ canh nhạc và giọng để đọc xong đúng lúc vào lời
  private beginTalkOver(song: SongDTO, voiceSec: number): void {
    const { musicDelaySec, voiceDelaySec } = planTalkOver(voiceSec, song.vocalStartSec);
    this.setLevel(DUCK_RATIO);
    if (musicDelaySec > 0) {
      this.audio.ontimeupdate = () => {
        if (this.audio.currentTime < musicDelaySec) return;
        this.audio.ontimeupdate = null;
        this.loadVideo(song.youtubeId);
      };
      this.startVoice();
      return;
    }
    this.voiceDelayMs = voiceDelaySec * 1000;
    this.loadVideo(song.youtubeId);
    this.scheduleVoice(MUSIC_START_TIMEOUT_MS); // nhạc tải chậm thì vẫn đọc
  }

  play(song: SongDTO): void {
    this.resetRun();
    this.stopVideo();
    this.currentSong = song;
    const run = this.run;

    if (!song.podcastUrl) {
      this.setLevel(1);
      this.setPhase('song');
      this.loadVideo(song.youtubeId);
      return;
    }

    this.setPhase('podcast');
    this.audio.volume = this.voiceVolume / 100;
    this.audio.onended = () => this.startSongPhase();
    this.audio.onerror = () => this.startSongPhase();

    let begun = false;
    const begin = () => {
      if (begun || run !== this.run || this.phase !== 'podcast') return;
      begun = true;
      const { duration } = this.audio;
      this.beginTalkOver(song, Number.isFinite(duration) && duration > 0 ? duration : DEFAULT_VOCAL_START_SEC);
    };
    this.audio.onloadedmetadata = begin;
    window.setTimeout(begin, METADATA_TIMEOUT_MS);
    this.audio.src = song.podcastUrl;
  }

  pause(): void {
    if (this.phase === 'idle' || this.paused) return;
    this.paused = true;
    window.clearTimeout(this.voiceTimer);
    this.audio.pause();
    if (this.musicLoaded && this.ytReady) this.yt.pauseVideo();
  }

  resume(): void {
    if (this.phase === 'idle' || !this.paused) return;
    this.paused = false;
    this.reported = null; // vị trí cũ không còn đúng ⇒ báo lại khi nhạc chạy
    if (this.musicLoaded && this.ytReady && !this.musicEnded) this.yt.playVideo();
    if (this.phase !== 'podcast') return;
    if (this.voiceStarted || !this.musicLoaded) this.startVoice();
    else this.scheduleVoice(this.musicPlaying ? this.voiceDelayMs : MUSIC_START_TIMEOUT_MS);
  }

  canSeek(): boolean {
    return this.phase === 'song' && this.musicPlaying && this.ytReady;
  }

  // Tua khi đang tạm dừng thì vẫn dừng, bấm phát mới chạy tiếp từ chỗ mới
  seek(sec: number): number | null {
    if (!this.canSeek() || !this.currentSong) return null;
    const durationSec: number = this.yt.getDuration();
    if (!(durationSec > 1)) return null;
    const positionSec = Math.max(0, Math.min(durationSec - 1, sec));
    this.yt.seekTo(positionSec, true);
    this.reported = { at: Date.now(), positionSec };
    this.onProgress?.({ songId: this.currentSong.id, phase: 'song', positionSec, durationSec });
    return positionSec;
  }

  stop(): void {
    this.resetRun();
    this.stopVideo();
    this.currentSong = null;
    this.setPhase('idle');
  }

  getCurrentId(): string | null {
    return this.currentSong?.id ?? null;
  }

  getPodcastVolume(): number {
    return this.voiceVolume;
  }

  setPodcastVolume(volume: number): void {
    this.voiceVolume = clampVolume(volume);
    localStorage.setItem(VOICE_VOL_KEY, String(this.voiceVolume));
    this.audio.volume = this.voiceVolume / 100;
  }

  getSongVolume(): number {
    return this.songVolume;
  }

  setSongVolume(volume: number): void {
    this.songVolume = clampVolume(volume);
    localStorage.setItem(SONG_VOL_KEY, String(this.songVolume));
    this.applyMusicVolume();
  }
}
