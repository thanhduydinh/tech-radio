import { Body, Controller, HttpCode, Post, UseGuards } from '@nestjs/common';
import { logBuoc } from '../common/log-buoc.js';
import { PlayerService } from './player.service.js';
import { NextDto } from './dto/next.dto.js';
import { AdminGuard } from '../auth/admin.guard.js';

// PlayerController: nhận request điều khiển máy phát, gọi PlayerService, trả StateDTO mới nhất.
// 'admin/player' + prefix toàn cục 'api' (main.ts) ⇒ /api/admin/player/...
// Gắn AdminGuard: chỉ admin có vé JWT mới gọi được.

@UseGuards(AdminGuard)
@Controller('admin/player')
export class PlayerController {
  constructor(private readonly playerService: PlayerService) {}

  @Post('start')
  @HttpCode(200)
  start() {
    logBuoc('Controller', 'gọi playerService.start()');
    return this.playerService.start();
  }

  @Post('pause')
  @HttpCode(200)
  async pause() {
    logBuoc('Controller', 'gọi playerService.pause()');
    return this.playerService.pause();
  }

  @Post('next')
  @HttpCode(200)
  async next(@Body() dto: NextDto) {
    logBuoc('Controller', 'gọi playerService.next()');
    return this.playerService.next(dto);
  }
}
