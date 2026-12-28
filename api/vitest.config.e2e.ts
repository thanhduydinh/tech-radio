import { readFileSync } from 'node:fs';
import { parseEnv } from 'node:util';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  resolve: { tsconfigPaths: true },
  test: {
    globals: true,
    root: './',
    include: ['**/*.e2e-spec.ts'],
    env: parseEnv(readFileSync('.env.test', 'utf8')), // app trong test trỏ vào DB test
    fileParallelism: false, // các file e2e dùng chung 1 DB ⇒ chạy lần lượt
    testTimeout: 20_000,
    hookTimeout: 30_000,
  },
});
