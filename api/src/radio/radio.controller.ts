import {
  BadRequestException,
  Body,
  Controller,
  Get,
  Header,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
  Req,
  StreamableFile,
  UnprocessableEntityException,
} from '@nestjs/common';
import type { FastifyRequest } from 'fastify';
import { logBuoc } from '../common/log-buoc.js';
import { AddSongDto } from './dto/add-song.dto.js';
import { SongsService } from './songs.service.js';
import { StateService } from './state.service.js';
import { VOICES } from './voices.js';
import { YoutubeService } from './youtube.service.js';
import { parseYoutubeId } from './youtube.util.js';

@Controller()
export class RadioController {
  constructor(
    private readonly stateService: StateService,
    private readonly youtubeService: YoutubeService,
    private readonly songsService: SongsService,
  ) {}

  @Get('voices')
  getVoices() {
    return VOICES;
  }

  @Get('state')
  getState() {
    return this.stateService.getState();
  }

  @Get('youtube/preview')
  previewYoutube(@Query('url') url?: string) {
    if (!url?.trim()) {
      throw new BadRequestException('Thiếu tham số url');
    }

    const youtubeId = parseYoutubeId(url);
    if (!youtubeId) {
      throw new UnprocessableEntityException('Link YouTube không hợp lệ');
    }

    return this.youtubeService.fetchOembed(youtubeId);
  }

  @Post('songs')
  addSong(@Body() dto: AddSongDto, @Req() req: FastifyRequest) {
    logBuoc('Controller', 'POST /songs, DTO đã đúng → gọi addSong()');
    return this.songsService.addSong(dto, req.ip);
  }

  // Công khai: thẻ <audio> không gửi được header Authorization
  @Get('songs/:id/podcast')
  @Header('Cache-Control', 'public, max-age=86400') // URL có ?v= nên sửa xong vẫn tải bản mới
  async getPodcast(@Param('id', ParseUUIDPipe) id: string) {
    const { audio, mime } = await this.songsService.getPodcast(id);
    return new StreamableFile(audio, { type: mime, length: audio.length });
  }
}
