import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: { include: ['test/**/*.test.ts'] },
  resolve: {
    alias: {
      '@': fileURLToPath(new URL('./src', import.meta.url)),
      // Next resolves this marker package itself; outside Next it only throws.
      'server-only': fileURLToPath(new URL('./test/empty.ts', import.meta.url)),
    },
  },
});
