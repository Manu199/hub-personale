import credentials from './test-credentials.json' with { type: 'json' };

/**
 * Test-only credentials (see test-credentials.json). They are NOT the owner's: they exist only in
 * tests, in the e2e servers started by Playwright and in `pnpm preview`, always on localhost.
 */
export const TEST_PASSWORD = credentials.password;
export const TEST_PASSWORD_HASH = credentials.passwordHash;
export const TEST_SECRET_KEY = credentials.secretKey;

/** Minimal valid environment for loadConfig() in tests. */
export const TEST_ENV = {
  NODE_ENV: 'test',
  QG_PASSWORD_HASH: TEST_PASSWORD_HASH,
  QG_SECRET_KEY: TEST_SECRET_KEY,
} as const;
