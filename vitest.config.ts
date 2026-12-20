import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['tests/**/*.test.ts'],
    // Several tests play many full campaigns. On a busy machine they can take longer than Vitest's default 5 seconds.
    testTimeout: 30_000,
  },
});
