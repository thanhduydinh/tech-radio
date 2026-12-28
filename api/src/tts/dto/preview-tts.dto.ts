import { Transform } from 'class-transformer';
import { IsIn, IsNotEmpty, IsString, MaxLength } from 'class-validator';
import { VOICES } from '../../radio/voices.js';

const VOICE_IDS = VOICES.map((v) => v.id);

export class PreviewTtsDto {
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim() : value,
  )
  @IsString({ message: 'Lời nhắn không được để trống' })
  @IsNotEmpty({ message: 'Lời nhắn không được để trống' })
  @MaxLength(300, { message: 'Lời nhắn tối đa 300 ký tự' })
  text!: string;

  @IsIn(VOICE_IDS, { message: 'Giọng đọc không hợp lệ' })
  voiceId!: string;
}
