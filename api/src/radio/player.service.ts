import { Injectable } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { logBuoc } from '../common/log-buoc.js';
import { StateService } from './state.service.js';
import { PlayerMode } from './player-state.entity.js';
import { Song, SongStatus } from './song.entity.js';
import { NextDto } from './dto/next.dto.js';
import { lockPlayerState } from './player-lock.js';

// PlayerService: chỉ GHI (start / pause / next), luôn chạy trong transaction có khoá.
// Phần ĐỌC (gom state cho FE polling) đã có ở StateService — không viết lại ở đây.
@Injectable()
export class PlayerService {
  constructor(
    // DataSource: "cổng" tới DB, dùng để mở transaction: this.ds.transaction(...)
    private readonly ds: DataSource,
    // StateService: ghi xong thì gọi getState() để trả StateDTO mới nhất cho FE
    private readonly stateService: StateService,
  ) {}

  async start() {
    await this.ds.transaction(async (manager) => {
      const ps = await lockPlayerState(manager);

      if (ps.currentSongId === null) {
        const song = await manager.findOne(Song, {
          where: { status: SongStatus.QUEUED },
          order: { position: 'ASC', createdAt: 'ASC' },
        });

        logBuoc('Service', song ? 'lấy bài đầu hàng chờ' : 'hàng chờ trống');
        if (song) {
          song.status = SongStatus.PLAYING;
          ps.currentSongId = song.id;
          ps.startedAt = new Date();
          await manager.save(song);
        }
      }

      ps.mode = PlayerMode.PLAYING;
      ps.version++;
      await manager.save(ps);
    });
    return this.stateService.getState();
  }

  async pause() {
    await this.ds.transaction(async (manager) => {
      const ps = await lockPlayerState(manager);
      ps.mode = PlayerMode.PAUSED;
      ps.version++;
      await manager.save(ps);
    });
    return this.stateService.getState();
  }

  async next(dto: NextDto) {
    await this.ds.transaction(async (manager) => {
      const ps = await lockPlayerState(manager);

      if (ps.currentSongId !== dto.currentSongId) {
        logBuoc('Service', 'bài này đã được chuyển rồi → không làm gì');
        return; // FE gửi nhầm songId, bỏ qua
      }

      logBuoc('Database', 'bài hiện tại →', dto.result);
      const old = await manager.findOneOrFail(Song, {
        where: { id: dto.currentSongId },
      });
      old.status = dto.result as SongStatus;
      old.playedAt = new Date();
      old.errorReason =
        dto.result === 'ERROR' ? dto.errorReason?.trim() || 'Lỗi phát' : null;
      await manager.save(old);

      const nextSong = await manager.findOne(Song, {
        where: { status: SongStatus.QUEUED },
        order: { position: 'ASC', createdAt: 'ASC' },
      });

      logBuoc('Service', nextSong ? 'phát bài kế tiếp' : 'hết bài, loa chờ');
      if (nextSong) {
        nextSong.status = SongStatus.PLAYING;
        ps.currentSongId = nextSong.id;
        ps.startedAt = new Date();
        await manager.save(nextSong);
      } else {
        ps.currentSongId = null;
        ps.startedAt = null;
        // Giữ mode = PLAYING: máy vẫn bật, bài gửi sau sẽ tự phát (autoPlay trong addSong)
      }

      ps.version++;
      await manager.save(ps);
    });

    return this.stateService.getState();
  }
}
