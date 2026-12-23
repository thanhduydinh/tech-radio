import { Transform } from 'class-transformer';
import { IsIn, IsOptional, IsString, IsUUID, MaxLength } from 'class-validator';

const trim = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim() : value;

export class NextDto {
  @IsUUID()
  currentSongId!: string;

  @IsIn(['PLAYED', 'SKIPPED', 'ERROR'])
  result!: 'PLAYED' | 'SKIPPED' | 'ERROR';

  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(200)
  errorReason?: string;
}
