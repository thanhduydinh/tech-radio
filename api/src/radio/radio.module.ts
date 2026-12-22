import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { PlayerState } from './player-state.entity.js';
import { RadioController } from './radio.controller.js';
import { Song } from './song.entity.js';
import { SongsService } from './songs.service.js';
import { StateService } from './state.service.js';
import { YoutubeService } from './youtube.service.js';

@Module({
  imports: [TypeOrmModule.forFeature([Song, PlayerState])],
  controllers: [RadioController],
  providers: [StateService, YoutubeService, SongsService],
})
export class RadioModule {}
