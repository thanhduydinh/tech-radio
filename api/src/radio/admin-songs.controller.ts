import {
  Body,
  Controller,
  Delete,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  UseGuards,
} from '@nestjs/common';
import { logBuoc } from '../common/log-buoc.js';
import { SongsService } from './songs.service.js';
import { ReorderDto } from './dto/reorder.dto.js';
import { UpdateSongDto } from './dto/update-song.dto.js';
import { AdminGuard } from '../auth/admin.guard.js';

// 'admin/songs' + prefix toàn cục 'api' (main.ts) ⇒ /api/admin/songs/...
@UseGuards(AdminGuard)
@Controller('admin/songs')
export class AdminSongsController {
  constructor(private readonly songsService: SongsService) {}

  @Patch(':id')
  update(@Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateSongDto) {
    logBuoc('Controller', 'gọi updateSong()');
    return this.songsService.updateSong(id, dto);
  }

  @Delete(':id')
  @HttpCode(200)
  remove(@Param('id', ParseUUIDPipe) id: string) {
    logBuoc('Controller', 'gọi removeSong()');
    return this.songsService.removeSong(id);
  }

  @Post('reorder')
  @HttpCode(200)
  reorder(@Body() dto: ReorderDto) {
    logBuoc('Controller', 'gọi reorder()');
    return this.songsService.reorder(dto.ids);
  }
}
