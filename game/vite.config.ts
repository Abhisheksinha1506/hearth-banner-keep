import { defineConfig } from 'vite';

export default defineConfig({
  // Data files live at repo root, outside game/ — import via relative path.
  // JSON is bundled at build time so the output works over file://.
  server: { port: 5173 },
  test: {
    environment: 'node',
    include: ['tests/**/*.test.ts'],
  },
} as Parameters<typeof defineConfig>[0] & { test?: object });
