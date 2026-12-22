// TypeORM CLI chạy ngoài Nest nên tự nạp .env
import 'dotenv/config';
import { DataSource } from 'typeorm';
import { databaseConfig } from '../config/database.config.js';
import { buildTypeOrmOptions } from './typeorm.options.js';

export default new DataSource(buildTypeOrmOptions(databaseConfig()));
