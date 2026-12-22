import { Controller, Get } from '@nestjs/common';
import { StateService } from './state.service.js';
import { VOICES } from './voices.js';

@Controller()
export class RadioController {
  constructor(private readonly stateService: StateService) {}

  @Get('voices')
  getVoices() {
    return VOICES;
  }

  @Get('state')
  getState() {
    return this.stateService.getState();
  }
}
