import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';

export enum SongStatus {
  QUEUED = 'QUEUED',
  PLAYING = 'PLAYING',
  PLAYED = 'PLAYED',
  SKIPPED = 'SKIPPED',
  ERROR = 'ERROR',
}

@Entity('songs')
@Index(['status', 'position'])
@Index(['ipHash', 'createdAt'])
export class Song {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ name: 'youtube_id', type: 'varchar', length: 11 })
  youtubeId!: string;

  @Column({ type: 'varchar', length: 200 })
  title!: string;

  @Column({ type: 'varchar', length: 120, nullable: true })
  channel!: string | null;

  @Column({ name: 'thumbnail_url', type: 'text', nullable: true })
  thumbnailUrl!: string | null;

  @Column({ name: 'requester_name', type: 'varchar', length: 40 })
  requesterName!: string;

  @Column({
    name: 'podcast_text',
    type: 'varchar',
    length: 300,
    nullable: true,
  })
  podcastText!: string | null;

  @Column({ name: 'voice_id', type: 'varchar', length: 40, nullable: true })
  voiceId!: string | null;

  @Column({
    name: 'podcast_audio',
    type: 'bytea',
    nullable: true,
    select: false,
  })
  podcastAudio!: Buffer | null;

  @Column({ name: 'podcast_mime', type: 'varchar', length: 20, nullable: true })
  podcastMime!: string | null;

  @Column({
    type: 'enum',
    enum: SongStatus,
    enumName: 'song_status',
    default: SongStatus.QUEUED,
  })
  status!: SongStatus;

  @Column({ type: 'int' })
  position!: number;

  @Column({ name: 'ip_hash', type: 'char', length: 32, select: false })
  ipHash!: string;

  @Column({
    name: 'error_reason',
    type: 'varchar',
    length: 200,
    nullable: true,
  })
  errorReason!: string | null;

  @Column({ name: 'played_at', type: 'timestamptz', nullable: true })
  playedAt!: Date | null;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt!: Date;

  @UpdateDateColumn({ name: 'updated_at', type: 'timestamptz' })
  updatedAt!: Date;
}
