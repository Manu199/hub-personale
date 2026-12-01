import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { TEST_ENV } from '../../test/fixtures';
import { ConfigError, loadConfig as loadConfigRaw } from './env';

/** Every case starts from the minimal valid environment (secret key + password hash). */
const loadConfig = (env: Record<string, string>) =>
  loadConfigRaw({ ...TEST_ENV, NODE_ENV: 'development', ...env });

describe('loadConfig', () => {
  it('applies safe defaults for local development', () => {
    const config = loadConfig({});
    expect(config).toMatchObject({
      env: 'development',
      host: '0.0.0.0',
      port: 3000,
      logLevel: 'info',
      trustProxy: false,
      webDistDir: null,
    });
    expect(config.dataDir).toBe(path.resolve('./data'));
    expect(config.databasePath).toBe(path.join(path.resolve('./data'), 'qg.db'));
  });

  it('coerces PORT and resolves directories to absolute paths', () => {
    const config = loadConfig({ PORT: '8080', DATA_DIR: '/data', WEB_DIST_DIR: '/app/web' });
    expect(config.port).toBe(8080);
    expect(config.dataDir).toBe(path.resolve('/data'));
    expect(config.webDistDir).toBe(path.resolve('/app/web'));
  });

  it.each([
    ['', false],
    ['false', false],
    ['172.18.0.0/16', ['172.18.0.0/16']],
    ['10.0.0.2, 192.168.1.0/24', ['10.0.0.2', '192.168.1.0/24']],
    ['fd00::/8', ['fd00::/8']],
  ])('parses TRUST_PROXY=%j', (value, expected) => {
    expect(loadConfig({ TRUST_PROXY: value }).trustProxy).toEqual(expected);
  });

  it('derives the public origin and HTTPS flag from PUBLIC_URL', () => {
    expect(loadConfig({ PORT: '8080' })).toMatchObject({
      publicOrigin: 'http://localhost:8080',
      https: false,
    });
    expect(loadConfig({ PUBLIC_URL: 'https://qg.example.org/' })).toMatchObject({
      publicOrigin: 'https://qg.example.org',
      https: true,
    });
  });

  it('treats localhost, 127.0.0.1 and [::1] as the same site for the CSRF check', () => {
    expect(loadConfig({ PUBLIC_URL: 'http://localhost:3000' }).allowedOrigins).toEqual(
      expect.arrayContaining([
        'http://localhost:3000',
        'http://127.0.0.1:3000',
        'http://[::1]:3000',
        'http://localhost:5173', // development: Vite dev server
      ]),
    );
    const production = loadConfig({
      NODE_ENV: 'production',
      PUBLIC_URL: 'https://qg.example.org',
    }).allowedOrigins;
    expect(production).toEqual(['https://qg.example.org']);
  });

  it('requires PUBLIC_URL in production and rejects non-http URLs', () => {
    expect(() => loadConfig({ NODE_ENV: 'production' })).toThrow(/PUBLIC_URL/);
    expect(() => loadConfig({ PUBLIC_URL: 'ftp://qg.example.org' })).toThrow(ConfigError);
    expect(() => loadConfig({ PUBLIC_URL: 'qg.example.org' })).toThrow(ConfigError);
  });

  it('refuses TRUST_PROXY=true, which would let anyone spoof their IP', () => {
    expect(() => loadConfig({ TRUST_PROXY: 'true' })).toThrow(/TRUST_PROXY=true non è ammesso/);
  });

  it.each(['300.1.1.1', '10.0.0.0/33', 'proxy.local', '10.0.0.1/8/1'])(
    'rejects malformed TRUST_PROXY entry %j',
    (value) => {
      expect(() => loadConfig({ TRUST_PROXY: value })).toThrow(ConfigError);
    },
  );

  it('reports every invalid variable at once', () => {
    try {
      loadConfig({ PORT: '99999', NODE_ENV: 'staging', LOG_LEVEL: 'verbose' });
      expect.unreachable('loadConfig should have thrown');
    } catch (error) {
      expect(error).toBeInstanceOf(ConfigError);
      const problems = (error as ConfigError).problems.join('\n');
      expect(problems).toContain('PORT');
      expect(problems).toContain('NODE_ENV');
      expect(problems).toContain('LOG_LEVEL');
    }
  });
});
