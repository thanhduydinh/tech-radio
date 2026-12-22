import { Transform } from 'class-transformer';
import {
  IsIn,
  IsNotEmpty,
  IsOptional,
  IsString,
  Length,
  MaxLength,
} from 'class-validator';

// Nếu bạn đã khai báo danh sách VOICES ở file khác (vd src/radio/voices.ts),
// hãy xoá mảng dưới và import vào (nhớ đuôi .js vì dự án dùng ESM):
// import { VOICES } from '../voices.js';
export const VOICES = ['vi-VN-HoaiMyNeural', 'vi-VN-NamMinhNeural'] as const;

const trim = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim() : value;

export class AddSongDto {
  @Transform(trim)
  @IsString({ message: 'Vui lòng nhập link YouTube' })
  @IsNotEmpty({ message: 'Vui lòng nhập link YouTube' })
  url!: string;

  @Transform(trim)
  @IsString({ message: 'Tên người gửi từ 1 đến 40 ký tự' })
  @Length(1, 40, { message: 'Tên người gửi từ 1 đến 40 ký tự' })
  requesterName!: string;

  @IsOptional()
  @Transform(trim)
  @IsString({ message: 'Lời nhắn tối đa 300 ký tự' })
  @MaxLength(300, { message: 'Lời nhắn tối đa 300 ký tự' })
  podcastText?: string;

  @IsOptional()
  @IsIn(VOICES, { message: 'Giọng đọc không hợp lệ' })
  voiceId?: string;
}
