import { createHash } from 'node:crypto';
import {
  BadRequestException,
  ConflictException,
  Injectable,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { In, Repository } from 'typeorm';
import { AddSongDto } from './dto/add-song.dto.js';
import { Song } from './song.entity.js';
import { toSongDto } from './song.dto.js';
import { DEFAULT_VOICE_ID } from './voices.js';
import { YoutubeService } from './youtube.service.js';
import { parseYoutubeId } from './youtube.util.js';

@Injectable()
export class SongsService {
  constructor(
    @InjectRepository(Song)
    private readonly songRepo: Repository<Song>,
    private readonly youtubeService: YoutubeService,
  ) {}

  async addSong(dto: AddSongDto, ip: string) {
    // 1. Tách youtubeId trước (sai → 400 ngay, không gọi YouTube)
    const youtubeId = parseYoutubeId(dto.url);
    if (!youtubeId) {
      throw new BadRequestException('Link YouTube không hợp lệ');
    }

    // 2. Gọi oEmbed TRƯỚC khi chạm DB (lỗi mạng/video tự ném 422 / 502)
    const oembed = await this.youtubeService.fetchOembed(youtubeId);

    // 3. Kiểm trùng chỉ trên các bài đang QUEUED hoặc PLAYING
    const exists = await this.songRepo.exists({
      where: {
        youtubeId,
        status: In(['QUEUED', 'PLAYING']),
      },
    });
    if (exists) {
      throw new ConflictException('Bài này đã có trong hàng chờ');
    }

    // 4. Tính position = MAX(position của các bài QUEUED) + 1
    const raw = await this.songRepo
      .createQueryBuilder('s')
      .select('COALESCE(MAX(s.position), 0)', 'max')
      .where('s.status = :status', { status: 'QUEUED' })
      .getRawOne<{ max: string }>();
    const position = Number(raw?.max ?? 0) + 1;

    // 5. Xử lý podcastText, voiceId và ipHash
    const podcastText = dto.podcastText?.trim() || null;
    const voiceId = podcastText
      ? dto.voiceId?.trim() || DEFAULT_VOICE_ID
      : null;
    const ipHash = createHash('sha256')
      .update(ip || 'unknown')
      .digest('hex')
      .slice(0, 32);

    // 6. Lưu vào DB và trả về SongDTO
    const song = Object.assign(this.songRepo.create(), {
      youtubeId,
      title: oembed.title,
      requesterName: dto.requesterName.trim(),
      podcastText,
      voiceId,
      status: 'QUEUED',
      position,
      ipHash,
    });

    const saved = await this.songRepo.save(song);
    return toSongDto(saved);
  }
}
