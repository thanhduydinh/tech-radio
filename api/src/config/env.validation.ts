import { plainToInstance, Type } from 'class-transformer';
import {
  IsIn,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  Max,
  Min,
  validateSync,
} from 'class-validator';

// Các biến app CẦN để chạy. Thiếu hoặc sai ⇒ không cho khởi động
class EnvVars {
  @IsString()
  @IsNotEmpty()
  DB_HOST!: string;

  @Type(() => Number) // biến môi trường luôn là chuỗi: ép số trước khi kiểm
  @IsInt()
  @Min(1)
  @Max(65535)
  DB_PORT!: number;

  @IsString()
  @IsNotEmpty()
  DB_USER!: string;

  @IsString()
  @IsNotEmpty()
  DB_PASSWORD!: string;

  @IsString()
  @IsNotEmpty()
  DB_NAME!: string;

  @IsString()
  @IsNotEmpty()
  ADMIN_PASSWORD!: string;

  @IsString()
  @IsNotEmpty()
  JWT_SECRET!: string;

  @IsString()
  @IsNotEmpty()
  IP_SALT!: string;

  @IsOptional() // không có hoặc để trống ⇒ tiếng bíp giả
  @IsIn(['', 'edge', 'mock'])
  TTS_ENGINE?: string;
}

export function validate(config: Record<string, unknown>) {
  const env = plainToInstance(EnvVars, config);
  const errors = validateSync(env);
  if (errors.length > 0) {
    const names = errors.map((e) => e.property).join(', ');
    throw new Error('Thiếu hoặc sai biến môi trường: ' + names);
  }
  return env; // ConfigService đọc từ object này
}
