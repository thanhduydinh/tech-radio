import { Injectable } from '@nestjs/common';
import { DataSource } from 'typeorm';

@Injectable()
export class AppService {
  constructor(private readonly ds: DataSource) {}

  getHello(): string {
    return 'Hello World!';
  }

  // app còn sống thì luôn 200; DB chết chỉ báo trong body
  async health() {
    try {
      await this.ds.query('SELECT 1');
      return { status: 'ok', db: 'up' };
    } catch {
      return { status: 'ok', db: 'down' };
    }
  }
}
