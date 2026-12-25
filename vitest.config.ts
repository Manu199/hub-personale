import { defineConfig } from 'vitest/config';

// One `vitest run` at the root runs every workspace project (each has its own vitest.config.ts).
export default defineConfig({
  test: {
    projects: ['packages/*', 'apps/*', 'infra/n8n', 'infra/iphone-widget'],
  },
});
