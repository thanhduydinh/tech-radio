import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { In, MoreThanOrEqual, Repository } from 'typeorm';
import { PlayerState } from './player-state.entity.js';
import { Song, SongStatus } from './song.entity.js';
import { findVoice } from './voices.js';

function startOfTodayVn(): Date {
  const vnOffsetMs = 7 * 60 * 60 * 1000;
  const nowVn = new Date(Date.now() + vnOffsetMs);
  nowVn.setUTCHours(0, 0, 0, 0);
  return new Date(nowVn.getTime() - vnOffsetMs);
}

@Injectable()
export class StateService {
  constructor(
    @InjectRepository(Song) private readonly songs: Repository<Song>,
    @InjectRepository(PlayerState)
    private readonly playerStates: Repository<PlayerState>,
  ) {}

  toSongDto(s: Song) {
    const {
      podcastAudio,
      podcastMime,
      ipHash,
      updatedAt,
      createdAt,
      playedAt,
      ...rest
    } = s;
    void podcastAudio;
    void ipHash;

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

  async getState() {
    const [playerState, queueRows, playedRows] = await Promise.all([
      this.playerStates.findOne({
        where: { id: 1 },
        relations: { currentSong: true },
      }),
      this.songs.find({
        where: { status: SongStatus.QUEUED },
        order: { position: 'ASC', createdAt: 'ASC' },
      }),
      this.songs.find({
        where: {
          status: In([SongStatus.PLAYED, SongStatus.SKIPPED, SongStatus.ERROR]),
          playedAt: MoreThanOrEqual(startOfTodayVn()),
        },
        order: { playedAt: 'DESC' },
        take: 50,
      }),
    ]);

    return {
      version: playerState?.version ?? 0,
      player: {
        mode: playerState?.mode ?? 'STOPPED',
        currentSongId: playerState?.currentSongId ?? null,
        startedAt: playerState?.startedAt
          ? playerState.startedAt.toISOString()
          : null,
      },
      current: playerState?.currentSong
        ? this.toSongDto(playerState.currentSong)
        : null,
      queue: queueRows.map((s) => this.toSongDto(s)),
      played: playedRows.map((s) => this.toSongDto(s)),
    };
  }
}
