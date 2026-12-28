import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { PlayerState } from './player-state.entity.js';
import { PlayerController } from './player.controller.js';
import { PlayerService } from './player.service.js';
import { RadioController } from './radio.controller.js';
import { Song } from './song.entity.js';
import { SongsService } from './songs.service.js';
import { StateService } from './state.service.js';
import { YoutubeService } from './youtube.service.js';
import { AdminSongsController } from './admin-songs.controller.js';
import { TtsModule } from '../tts/tts.module.js';
import { AuthModule } from '../auth/auth.module.js';

@Module({
  imports: [
    TypeOrmModule.forFeature([Song, PlayerState]),
    AuthModule,
    TtsModule,
  ],
  controllers: [RadioController, PlayerController, AdminSongsController],
  providers: [StateService, YoutubeService, SongsService, PlayerService],
})
export class RadioModule {}
