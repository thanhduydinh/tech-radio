import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { TypeOrmModule } from '@nestjs/typeorm';
import type { DatabaseConfig } from '../config/database.config.js';
import { buildTypeOrmOptions } from './typeorm.options.js';

@Module({
  imports: [
    TypeOrmModule.forRootAsync({
      inject: [ConfigService],
      useFactory: (cs: ConfigService) => ({
        ...buildTypeOrmOptions(cs.getOrThrow<DatabaseConfig>('database')),
        // Lấy entity từ forFeature của từng module: đường dẫn *.entity.js chỉ khớp
        // khi chạy từ dist/, còn test e2e chạy thẳng file .ts trong src/
        autoLoadEntities: true,
      }),
    }),
  ],
})
export class DatabaseModule {}
