import 'reflect-metadata';
import { validate } from './env.validation.js';

const full = {
  DB_HOST: '127.0.0.1',
  DB_PORT: '5432',
  DB_USER: 'u',
  DB_PASSWORD: 'p',
  DB_NAME: 'd',
  ADMIN_PASSWORD: 'a',
  JWT_SECRET: 'j',
  IP_SALT: 's',
};

describe('validate', () => {
  it('đủ biến ⇒ trả object, DB_PORT thành số', () => {
    expect(validate(full)).toMatchObject({ DB_PORT: 5432, JWT_SECRET: 'j' });
    expect(() => validate({ ...full, TTS_ENGINE: '' })).not.toThrow();
  });

  it('thiếu hoặc sai ⇒ báo đủ tên trong một lần', () => {
    expect(() =>
      validate({ ...full, DB_PORT: 'abc', JWT_SECRET: '', IP_SALT: undefined }),
    ).toThrow('Thiếu hoặc sai biến môi trường: DB_PORT, JWT_SECRET, IP_SALT');
  });
});
