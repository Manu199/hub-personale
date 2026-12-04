import { defineProject } from 'vitest/config';

export default defineProject({
  test: {
    name: 'n8n',
    environment: 'node',
    include: ['test/**/*.test.ts'],
  },
});
