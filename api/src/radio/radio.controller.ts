import {
  BadRequestException,
  Body,
  Controller,
  Get,
  HttpCode,
  HttpException,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
  Req,
  Res,
  StreamableFile,
  UnprocessableEntityException,
} from '@nestjs/common';
import type { FastifyReply, FastifyRequest } from 'fastify';
import { AddSongDto } from './dto/add-song.dto.js';
import { TtsPreviewDto } from './dto/tts-preview.dto.js';
import { SongsService } from './songs.service.js';
import { StateService } from './state.service.js';
import { TtsService } from './tts.service.js';
import { VOICES } from './voices.js';
import { YoutubeService } from './youtube.service.js';
import { parseYoutubeId } from './youtube.util.js';

@Controller()
export class RadioController {
  constructor(
    private readonly stateService: StateService,
    private readonly youtubeService: YoutubeService,
    private readonly songsService: SongsService,
    private readonly ttsService: TtsService,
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
    return this.songsService.addSong(dto, req.ip);
  }

  @Post('tts/preview')
  @HttpCode(200)
  async previewTts(@Body() dto: TtsPreviewDto, @Req() req: FastifyRequest) {
    if (!this.ttsService.hitPreview(req.ip || 'unknown')) {
      throw new HttpException(
        'Nghe thử quá nhanh, chờ chút nhé',
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }
    const { audio, mime } = await this.ttsService.synthesize(
      dto.text,
      dto.voiceId,
    );
    return new StreamableFile(audio, { type: mime });
  }

  @Get('songs/:id/podcast')
  async getPodcast(
    @Param('id', ParseUUIDPipe) id: string,
    @Res({ passthrough: true }) reply: FastifyReply,
  ) {
    const { audio, mime } = await this.songsService.getPodcast(id);
    // URL có ?v=<updatedAt> ⇒ cache lâu được, sửa lời nhắn thì URL đổi
    reply.header('Cache-Control', 'public, max-age=86400');
    return new StreamableFile(audio, { type: mime });
  }
}
