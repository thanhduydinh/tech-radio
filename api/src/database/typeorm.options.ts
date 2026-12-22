import { join } from 'node:path';
import type { DataSourceOptions } from 'typeorm';
import type { DatabaseConfig } from '../config/database.config.js';

// dùng chung cho app (DatabaseModule) và TypeORM CLI (data-source.ts)
export function buildTypeOrmOptions(cfg: DatabaseConfig): DataSourceOptions {
  return {
    type: 'postgres',
    host: cfg.host,
    port: cfg.port,
    username: cfg.username,
    password: cfg.password,
    database: cfg.database,
    logging: cfg.logging,
    synchronize: false, // bảng chỉ tạo bằng migration
    entities: [join(import.meta.dirname, '..', '**', '*.entity.js')],
    migrations: [join(import.meta.dirname, 'migrations', '*.js')],
  };
}
