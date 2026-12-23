import { Body, Controller, HttpCode, Post } from '@nestjs/common';
import { PlayerService } from './player.service.js';
import { start } from 'repl';
import { NextDto } from './dto/next.dto.js';

// PlayerController: nhận request điều khiển máy phát, gọi PlayerService, trả StateDTO mới nhất.
// 'admin/player' + prefix toàn cục 'api' (main.ts) ⇒ /api/admin/player/...
// Chưa gắn guard — Phần 4 sẽ thêm AdminGuard.
@Controller('admin/player')
export class PlayerController {
  constructor(private readonly playerService: PlayerService) {}

  @Post('start')
  @HttpCode(200)
  start() {
    return this.playerService.start();
  }

  @Post('pause')
  @HttpCode(200)
  async pause() {
    return this.playerService.pause();
  }

  @Post('next')
  @HttpCode(200)
  async next(@Body() dto: NextDto) {
    return this.playerService.next(dto);
  }
}
