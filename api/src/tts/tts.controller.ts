import {
  Body,
  Controller,
  HttpCode,
  HttpException,
  HttpStatus,
  Inject,
  Post,
  Req,
  StreamableFile,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { FastifyRequest } from 'fastify';
import { hashIp } from '../common/hash-ip.js';
import { logBuoc } from '../common/log-buoc.js';
import { PreviewTtsDto } from './dto/preview-tts.dto.js';
import { TTS_PROVIDER, type TtsProvider } from './tts.interface.js';

const MAX_PER_WINDOW = 10; // lần nghe thử
const WINDOW_MS = 60_000; // 1 phút

@Controller('tts')
export class TtsController {
  // ip_hash ⇒ các mốc ms đã nghe thử. Nằm trong RAM: restart là mất, chấp nhận được
  private readonly hits = new Map<string, number[]>();

  constructor(
    @Inject(TTS_PROVIDER) private readonly tts: TtsProvider,
    private readonly config: ConfigService,
  ) {}

  @Post('preview')
  @HttpCode(200)
  async preview(@Body() dto: PreviewTtsDto, @Req() req: FastifyRequest) {
    const key = hashIp(req.ip, this.config.getOrThrow<string>('IP_SALT'));
    const now = Date.now();
    const recent = (this.hits.get(key) ?? []).filter(
      (t) => now - t < WINDOW_MS,
    );
    if (recent.length >= MAX_PER_WINDOW) {
      throw new HttpException(
        'Nghe thử quá nhanh, chờ chút nhé',
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }
    recent.push(now);
    this.hits.set(key, recent);

    logBuoc('Controller', 'nghe thử giọng', dto.voiceId);
    const { audio, mime } = await this.tts.synthesize(dto.text, dto.voiceId);
    return new StreamableFile(audio, { type: mime, length: audio.length });
  }
}
