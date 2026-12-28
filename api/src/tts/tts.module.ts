import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { EdgeTtsProvider } from './edge-tts.provider.js';
import { MockTtsProvider } from './mock-tts.provider.js';
import { TtsController } from './tts.controller.js';
import { TTS_PROVIDER, type TtsProvider } from './tts.interface.js';

@Module({
  controllers: [TtsController],
  providers: [
    {
      provide: TTS_PROVIDER,
      inject: [ConfigService],
      // Chạy 1 lần lúc khởi động: .env quyết định cắm máy đọc nào
      useFactory: (config: ConfigService): TtsProvider =>
        config.get<string>('TTS_ENGINE')?.trim() === 'edge'
          ? new EdgeTtsProvider()
          : new MockTtsProvider(),
    },
  ],
  exports: [TTS_PROVIDER],
})
export class TtsModule {}
