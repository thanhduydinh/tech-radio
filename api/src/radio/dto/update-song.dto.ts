import { Transform } from 'class-transformer';
import { IsIn, IsOptional, IsString, Length, MaxLength } from 'class-validator';
import { VOICES } from '../voices.js';

const VOICE_IDS = VOICES.map((v) => v.id);

const trim = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim() : value;

export class UpdateSongDto {
  @IsOptional()
  @Transform(trim)
  @IsString({ message: 'Tên người gửi từ 1 đến 40 ký tự' })
  @Length(1, 40, { message: 'Tên người gửi từ 1 đến 40 ký tự' })
  requesterName?: string;

  @IsOptional() // bỏ qua cả null: gửi null (hoặc "") = xoá lời nhắn
  @Transform(trim)
  @IsString({ message: 'Lời nhắn tối đa 300 ký tự' })
  @MaxLength(300, { message: 'Lời nhắn tối đa 300 ký tự' })
  podcastText?: string | null;

  @IsOptional()
  @IsIn(VOICE_IDS, { message: 'Giọng đọc không hợp lệ' })
  voiceId?: string;
}
