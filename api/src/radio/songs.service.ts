import {
  BadRequestException,
  ConflictException,
  HttpException,
  HttpStatus,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { DataSource, In, MoreThanOrEqual } from 'typeorm';
import { AddSongDto } from './dto/add-song.dto.js';
import { lockPlayerState } from './player-lock.js';
import { PlayerMode } from './player-state.entity.js';
import { Song, SongStatus } from './song.entity.js';
import { toSongDto } from './song.dto.js';
import { DEFAULT_VOICE_ID, findVoice } from './voices.js';
import { YoutubeService } from './youtube.service.js';
import { parseYoutubeId } from './youtube.util.js';
import { StateService } from './state.service.js';
import { ConfigService } from '@nestjs/config';
import { hashIp } from '../common/hash-ip.js';
import { logBuoc } from '../common/log-buoc.js';
import { TTS_PROVIDER, type TtsProvider } from '../tts/tts.interface.js';
import { UpdateSongDto } from './dto/update-song.dto.js';

const RATE_LIMIT = 3; // bài
const RATE_WINDOW_MS = 10 * 60 * 1000; // 10 phút

@Injectable()
export class SongsService {
  constructor(
    private readonly ds: DataSource,
    private readonly youtubeService: YoutubeService,
    private readonly stateService: StateService,
    private readonly config: ConfigService,
    @Inject(TTS_PROVIDER) private readonly tts: TtsProvider,
  ) {}

  async addSong(dto: AddSongDto, ip: string) {
    // ---- NGOÀI transaction: việc chậm / không đụng DB ----
    // 1. Tách youtubeId trước (sai → 400 ngay, không gọi YouTube)
    const youtubeId = parseYoutubeId(dto.url);
    logBuoc('Service', 'addSong 1: mã video =', youtubeId);
    if (!youtubeId) {
      throw new BadRequestException('Link YouTube không hợp lệ');
    }

    // 2. Chặn spam TRƯỚC khi gọi YouTube: tối đa RATE_LIMIT bài / RATE_WINDOW_MS / IP
    const ipHash = hashIp(ip, this.config.getOrThrow<string>('IP_SALT'));
    const since = new Date(Date.now() - RATE_WINDOW_MS);
    const recent = await this.ds.manager.count(Song, {
      where: { ipHash, createdAt: MoreThanOrEqual(since) },
    });
    logBuoc('Service', 'addSong 2: IP này gửi', recent, 'bài trong 10 phút');
    if (recent >= RATE_LIMIT) {
      throw new HttpException(
        'Bạn gửi nhanh quá, thử lại sau ít phút',
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }

    // 3. Gọi oEmbed TRƯỚC khi chạm transaction (lỗi mạng/video tự ném 422 / 502)
    logBuoc('Service', 'addSong 3: hỏi YouTube tên bài');
    const oembed = await this.youtubeService.fetchOembed(youtubeId);

    const podcastText = dto.podcastText?.trim() || null;
    const voiceId = podcastText
      ? dto.voiceId?.trim() || DEFAULT_VOICE_ID
      : null;

    // 4. Tạo giọng đọc, cũng TRƯỚC transaction (có thể mất vài giây)
    logBuoc(
      'Service',
      'addSong 4:',
      podcastText ? 'tạo giọng đọc' : 'không có lời nhắn, bỏ qua giọng đọc',
    );
    const tts =
      podcastText && voiceId
        ? await this.tts.synthesize(podcastText, voiceId)
        : null;

    logBuoc('Service', 'addSong 5: mở transaction');
    // ---- TRONG transaction: nhanh, có khoá ----
    return this.ds.transaction(async (manager) => {
      // 5. Khoá dòng player_state đầu tiên
      const ps = await lockPlayerState(manager);

      // 6. Kiểm trùng trên các bài đang QUEUED hoặc PLAYING
      const dup = await manager.exists(Song, {
        where: {
          youtubeId,
          status: In([SongStatus.QUEUED, SongStatus.PLAYING]),
        },
      });
      logBuoc('Service', 'addSong 6: bài trùng?', dup);
      if (dup) {
        throw new ConflictException('Bài này đã có trong hàng chờ');
      }

      // 7. Đang phát mà chưa có bài ⇒ phát luôn bài này
      const autoPlay =
        ps.mode === PlayerMode.PLAYING && ps.currentSongId === null;

      logBuoc('Service', 'addSong 7: loa đang rảnh, phát luôn?', autoPlay);

      // 8. position = MAX(position của các bài QUEUED) + 1
      const max = await manager.maximum(Song, 'position', {
        status: SongStatus.QUEUED,
      });

      // 9. Lưu bài (Object.assign vì DeepPartial của create() không nhận null)
      const song = Object.assign(manager.create(Song), {
        youtubeId,
        title: oembed.title,
        channel: oembed.channel,
        thumbnailUrl: oembed.thumbnailUrl,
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
      logBuoc('Database', 'addSong 9: đã lưu bài, số thứ tự', saved.position);

      // 10. Cập nhật player_state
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
    const song = await this.ds.manager.findOne(Song, {
      where: { id },
      // podcastAudio có select: false ⇒ phải chọn tường minh mới đọc được
      select: { id: true, podcastAudio: true, podcastMime: true },
    });
    if (!song?.podcastAudio || !song.podcastMime) {
      throw new NotFoundException('Không có lời nhắn');
    }
    return { audio: song.podcastAudio, mime: song.podcastMime };
  }

  async updateSong(id: string, dto: UpdateSongDto) {
    // ---- NGOÀI transaction: quyết định lời nhắn / giọng, tạo tiếng nếu cần ----
    const old = await this.ds.manager.findOne(Song, { where: { id } });
    if (!old) throw new NotFoundException('Không tìm thấy bài hát');

    // undefined = không gửi ⇒ giữ cũ; null hoặc "" ⇒ xoá lời nhắn
    const text =
      dto.podcastText === undefined ? old.podcastText : dto.podcastText || null;
    // Bài cũ có thể mang id giọng đã bỏ ⇒ findVoice không thấy thì về giọng mặc định
    const voiceId = text
      ? (dto.voiceId ?? findVoice(old.voiceId)?.id ?? DEFAULT_VOICE_ID)
      : null;

    const audioOutdated =
      text !== old.podcastText || voiceId !== old.voiceId || !old.podcastMime;
    const tts =
      text && voiceId && audioOutdated
        ? await this.tts.synthesize(text, voiceId)
        : null;

    logBuoc('Service', 'cần tạo lại giọng đọc?', tts !== null);

    // ---- TRONG transaction: chỉ ghi DB ----
    return this.ds.transaction(async (manager) => {
      const ps = await lockPlayerState(manager);
      const song = await manager.findOne(Song, { where: { id } });
      // Có thể vừa bị xoá trong lúc tạo tiếng
      if (!song) throw new NotFoundException('Không tìm thấy bài hát');

      if (dto.requesterName) song.requesterName = dto.requesterName;
      song.podcastText = text;
      song.voiceId = voiceId;
      if (!text) {
        song.podcastAudio = null;
        song.podcastMime = null;
      } else if (tts) {
        song.podcastAudio = tts.audio;
        song.podcastMime = tts.mime;
      }
      await manager.save(song); // updatedAt đổi ⇒ podcastUrl có ?v= mới

      ps.version += 1;
      await manager.save(ps);
      return toSongDto(song);
    });
  }

  async removeSong(id: string) {
    await this.ds.transaction(async (manager) => {
      const ps = await lockPlayerState(manager); // khoá TRƯỚC khi đọc status
      const song = await manager.findOne(Song, { where: { id } });
      if (!song) throw new NotFoundException('Không tìm thấy bài hát');
      if (song.status === SongStatus.PLAYING) {
        throw new ConflictException('Bài đang phát — bấm Bỏ qua trước');
      }
      logBuoc('Database', 'xoá bài');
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
      logBuoc('Service', 'danh sách gửi lên khớp hàng chờ?', valid);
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
