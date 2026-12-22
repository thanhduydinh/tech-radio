import { ArgumentsHost, BadRequestException } from '@nestjs/common';
import { vi } from 'vitest';
import { HttpExceptionFilter } from './http-exception.filter.js';

function run(exception: unknown) {
  const reply = { status: vi.fn(), send: vi.fn() };
  reply.status.mockReturnValue(reply);
  const host = {
    switchToHttp: () => ({ getResponse: () => reply }),
  } as unknown as ArgumentsHost;
  new HttpExceptionFilter().catch(exception, host);
  return {
    status: reply.status.mock.calls[0][0],
    body: reply.send.mock.calls[0][0],
  };
}

describe('HttpExceptionFilter', () => {
  it('gộp mảng lỗi của ValidationPipe thành 1 chuỗi', () => {
    expect(run(new BadRequestException(['Lỗi A', 'Lỗi B']))).toEqual({
      status: 400,
      body: { error: 'Lỗi A. Lỗi B' },
    });
  });

  it('giữ status 4xx của lỗi Fastify (JSON hỏng) với câu chung chung', () => {
    const err = Object.assign(new SyntaxError('Unexpected token'), {
      statusCode: 400,
    });
    expect(run(err)).toEqual({
      status: 400,
      body: { error: 'Yêu cầu không hợp lệ' },
    });
  });

  it('lỗi lạ (không có statusCode 4xx) trả 500 và không lộ chi tiết', () => {
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {});
    expect(
      run(Object.assign(new Error('db down'), { statusCode: 503 })),
    ).toEqual({
      status: 500,
      body: { error: 'Lỗi máy chủ' },
    });
    spy.mockRestore();
  });
});
