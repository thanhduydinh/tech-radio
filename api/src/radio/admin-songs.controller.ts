import {
  Body,
  Controller,
  Delete,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Post,
  UseGuards,
} from '@nestjs/common';
import { SongsService } from './songs.service.js';
import { ReorderDto } from './dto/reorder.dto.js';
import { AdminGuard } from '../auth/admin.guard.js';

// 'admin/songs' + prefix toàn cục 'api' (main.ts) ⇒ /api/admin/songs/...
@UseGuards(AdminGuard)
@Controller('admin/songs')
export class AdminSongsController {
  constructor(private readonly songsService: SongsService) {}

  @Delete(':id')
  @HttpCode(200)
  remove(@Param('id', ParseUUIDPipe) id: string) {
    return this.songsService.removeSong(id);
  }

  @Post('reorder')
  @HttpCode(200)
  reorder(@Body() dto: ReorderDto) {
    return this.songsService.reorder(dto.ids);
  }
}
