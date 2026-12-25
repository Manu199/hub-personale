import { defineProject } from 'vitest/config';

export default defineProject({
  test: { name: 'iphone-widget', environment: 'node', include: ['*.test.mjs'] },
});
