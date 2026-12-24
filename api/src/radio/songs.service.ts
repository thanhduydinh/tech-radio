import { createHash } from 'node:crypto';
import {
  BadRequestException,
  ConflictException,
  HttpException,
  HttpStatus,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { DataSource, In, MoreThanOrEqual } from 'typeorm';
import { AddSongDto } from './dto/add-song.dto.js';
import { lockPlayerState } from './player-lock.js';
import { PlayerMode } from './player-state.entity.js';
import { Song, SongStatus } from './song.entity.js';
import { toSongDto } from './song.dto.js';
import { DEFAULT_VOICE_ID } from './voices.js';
import { YoutubeService } from './youtube.service.js';
import { parseYoutubeId } from './youtube.util.js';
import { StateService } from './state.service.js';
import { ConfigService } from '@nestjs/config';
import { TtsService } from './tts.service.js';

const RATE_LIMIT = 3; // bài
const RATE_WINDOW_MS = 10 * 60 * 1000; // 10 phút

@Injectable()
export class SongsService {
  constructor(
    private readonly ds: DataSource,
    private readonly youtubeService: YoutubeService,
    private readonly stateService: StateService,
    private readonly config: ConfigService,
    private readonly ttsService: TtsService,
  ) {}

  private hashIp(ip: string): string {
    const salt = this.config.getOrThrow<string>('IP_SALT');
    return createHash('sha256')
      .update(salt + ':' + ip)
      .digest('hex')
      .slice(0, 32);
  }

  async addSong(dto: AddSongDto, ip: string) {
    // ---- NGOÀI transaction: việc chậm / không đụng DB ----
    // 1. Tách youtubeId trước (sai → 400 ngay, không gọi YouTube)
    const youtubeId = parseYoutubeId(dto.url);
    if (!youtubeId) {
      throw new BadRequestException('Link YouTube không hợp lệ');
    }

    // 2. Chặn spam TRƯỚC khi gọi YouTube: tối đa RATE_LIMIT bài / RATE_WINDOW_MS / IP
    const ipHash = this.hashIp(ip || 'unknown');
    const since = new Date(Date.now() - RATE_WINDOW_MS);
    const recent = await this.ds.manager.count(Song, {
      where: { ipHash, createdAt: MoreThanOrEqual(since) },
    });
    if (recent >= RATE_LIMIT) {
      throw new HttpException(
        'Bạn gửi nhanh quá, thử lại sau ít phút',
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }

    // 3. Gọi oEmbed TRƯỚC khi chạm transaction (lỗi mạng/video tự ném 422 / 502)
    const oembed = await this.youtubeService.fetchOembed(youtubeId);

    const podcastText = dto.podcastText?.trim() || null;
    const voiceId = podcastText
      ? dto.voiceId?.trim() || DEFAULT_VOICE_ID
      : null;

    // 3b. Tạo giọng đọc NGOÀI transaction (gọi mạng vài giây, không giữ khoá DB).
    //     Lỗi ⇒ 502, bài không được thêm (người gửi bỏ lời nhắn là gửi được)
    const tts =
      podcastText && voiceId
        ? await this.ttsService.synthesize(podcastText, voiceId)
        : null;

    // ---- TRONG transaction: nhanh, có khoá ----
    return this.ds.transaction(async (manager) => {
      // 3. Khoá dòng player_state đầu tiên
      const ps = await lockPlayerState(manager);

      // 4. Kiểm trùng trên các bài đang QUEUED hoặc PLAYING
      const dup = await manager.exists(Song, {
        where: {
          youtubeId,
          status: In([SongStatus.QUEUED, SongStatus.PLAYING]),
        },
      });
      if (dup) {
        throw new ConflictException('Bài này đã có trong hàng chờ');
      }

      // 5. Đang phát mà chưa có bài ⇒ phát luôn bài này
      const autoPlay =
        ps.mode === PlayerMode.PLAYING && ps.currentSongId === null;

      // 6. position = MAX(position của các bài QUEUED) + 1
      const max = await manager.maximum(Song, 'position', {
        status: SongStatus.QUEUED,
      });

      // 7. Lưu bài (Object.assign vì DeepPartial của create() không nhận null)
      const song = Object.assign(manager.create(Song), {
        youtubeId,
        title: oembed.title,
        requesterName: dto.requesterName.trim(),
        podcastText,
        voiceId,
        podcastAudio: tts?.audio ?? null,
        podcastMime: tts?.mime ?? null,
        status: autoPlay ? SongStatus.PLAYING : SongStatus.QUEUED,
        position: (max ?? 0) + 1,
        ipHash,
      });
      const saved = await manager.save(song);

      // 8. Cập nhật player_state
      if (autoPlay) {
        ps.currentSongId = saved.id;
        ps.startedAt = new Date();
      }
      ps.version += 1;
      await manager.save(ps);

      return toSongDto(saved);
    });
  }

  async getPodcast(id: string) {
    // podcastAudio có select: false ⇒ phải select tường minh
    const song = await this.ds.manager.findOne(Song, {
      where: { id },
      select: { id: true, podcastAudio: true, podcastMime: true },
    });
    if (!song?.podcastAudio || !song.podcastMime) {
      throw new NotFoundException('Bài này không có lời nhắn');
    }
    return { audio: song.podcastAudio, mime: song.podcastMime };
  }

  async removeSong(id: string) {
    await this.ds.transaction(async (manager) => {
      const ps = await lockPlayerState(manager); // khoá TRƯỚC khi đọc status
      const song = await manager.findOne(Song, { where: { id } });
      if (!song) throw new NotFoundException('Không tìm thấy bài hát');
      if (song.status === SongStatus.PLAYING) {
        throw new ConflictException('Bài đang phát — bấm Bỏ qua trước');
      }
      await manager.remove(song);
      ps.version += 1;
      await manager.save(ps);
    });
    return this.stateService.getState();
  }

  async reorder(ids: string[]) {
    await this.ds.transaction(async (manager) => {
      const ps = await lockPlayerState(manager);
      const queued = await manager.find(Song, {
        where: { status: SongStatus.QUEUED },
      });
      const current = new Set(queued.map((s) => s.id));
      const valid =
        ids.length === queued.length && // không thiếu, không thừa
        new Set(ids).size === ids.length && // không trùng
        ids.every((id) => current.has(id)); // không có id lạ
      if (!valid) {
        throw new BadRequestException(
          'Danh sách sắp xếp không khớp hàng chờ hiện tại',
        );
      }
      for (const [i, id] of ids.entries()) {
        await manager.update(Song, { id }, { position: i + 1 });
      }
      ps.version += 1;
      await manager.save(ps);
    });
    return this.stateService.getState();
  }
}
