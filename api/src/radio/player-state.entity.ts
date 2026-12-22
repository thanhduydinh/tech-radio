import {
  Column,
  Entity,
  JoinColumn,
  ManyToOne,
  PrimaryColumn,
  type Relation,
  UpdateDateColumn,
} from 'typeorm';
import { Song } from './song.entity.js';

export enum PlayerMode {
  STOPPED = 'STOPPED',
  PLAYING = 'PLAYING',
  PAUSED = 'PAUSED',
}

@Entity('player_state')
export class PlayerState {
  @PrimaryColumn({ type: 'smallint' })
  id!: number;

  @Column({
    type: 'enum',
    enum: PlayerMode,
    enumName: 'player_mode',
    default: PlayerMode.STOPPED,
  })
  mode!: PlayerMode;

  @Column({ name: 'current_song_id', type: 'uuid', nullable: true })
  currentSongId!: string | null;

  @ManyToOne(() => Song, { nullable: true, onDelete: 'SET NULL' })
  @JoinColumn({ name: 'current_song_id' })
  currentSong!: Relation<Song> | null;

  @Column({ name: 'started_at', type: 'timestamptz', nullable: true })
  startedAt!: Date | null;

  @Column({ type: 'int', default: 0 })
  version!: number;

  @UpdateDateColumn({ name: 'updated_at', type: 'timestamptz' })
  updatedAt!: Date;
}
