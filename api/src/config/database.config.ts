import { registerAs } from '@nestjs/config';

// đọc cấu hình DB từ .env (biến môi trường luôn là chuỗi: ép kiểu ở đây)
export const databaseConfig = registerAs('database', () => ({
  host: process.env.DB_HOST ?? '127.0.0.1',
  port: Number(process.env.DB_PORT ?? 5432),
  username: process.env.DB_USER ?? 'postgres',
  password: process.env.DB_PASSWORD ?? '',
  database: process.env.DB_NAME ?? 'tech_radio_hoc',
  logging: process.env.DB_LOGGING === 'true',
}));

export type DatabaseConfig = ReturnType<typeof databaseConfig>;
