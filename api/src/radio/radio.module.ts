import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { PlayerState } from './player-state.entity.js';
import { RadioController } from './radio.controller.js';
import { Song } from './song.entity.js';
import { StateService } from './state.service.js';

@Module({
  imports: [TypeOrmModule.forFeature([Song, PlayerState])],
  controllers: [RadioController],
  providers: [StateService],
  exports: [StateService],
})
export class RadioModule {}
