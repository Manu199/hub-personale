/**
 * Test-only credentials. They are NOT the owner's: they exist only in tests and in the e2e
 * server started by Playwright on localhost.
 */
export const TEST_PASSWORD = 'qg-test-password-2026';
export const TEST_PASSWORD_HASH =
  '$argon2id$v=19$m=19456,t=2,p=1$v69YkioweyCZLUUgF29oxQ$dz6gvEuyGKRbc+yG+R9Gnsm+qebc1VHjgQVRuKirlG4';
/** Random key used only by tests; real keys come from `pnpm generate-secret`. */
export const TEST_SECRET_KEY = 'FqV8kRJl8cpetbd1xuF0MgoGyak1OXjSvM5QhKXnKJQ=';

/** Minimal valid environment for loadConfig() in tests. */
export const TEST_ENV = {
  NODE_ENV: 'test',
  QG_PASSWORD_HASH: TEST_PASSWORD_HASH,
  QG_SECRET_KEY: TEST_SECRET_KEY,
} as const;
