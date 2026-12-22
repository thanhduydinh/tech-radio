import { Test, TestingModule } from '@nestjs/testing';
import { DataSource } from 'typeorm';
import { AppController } from './app.controller.js';
import { AppService } from './app.service.js';

describe('AppController', () => {
  let appController: AppController;
  const ds = { query: vi.fn() };

  beforeEach(async () => {
    ds.query.mockReset();
    const app: TestingModule = await Test.createTestingModule({
      controllers: [AppController],
      providers: [AppService, { provide: DataSource, useValue: ds }],
    }).compile();

    appController = app.get<AppController>(AppController);
  });

  it('should return "Hello World!"', () => {
    expect(appController.getHello()).toBe('Hello World!');
  });

  it('health: DB trả lời → db up', async () => {
    ds.query.mockResolvedValue([{ '?column?': 1 }]);
    await expect(appController.health()).resolves.toEqual({ status: 'ok', db: 'up' });
  });

  it('health: DB lỗi → db down, không ném lỗi', async () => {
    ds.query.mockRejectedValue(new Error('ECONNREFUSED'));
    await expect(appController.health()).resolves.toEqual({ status: 'ok', db: 'down' });
  });
});
