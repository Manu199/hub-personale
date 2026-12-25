import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { afterEach, describe, expect, it } from 'vitest';
import { z } from 'zod';
import { apiErrorSchema, healthSchema, systemStatusSchema } from '@qg/shared';
import { AppError } from '../src/lib/errors';
import { CSRF, createFakeWebDist, createTestApp, login, type TestContext } from './helpers';

let ctx: TestContext | undefined;
const tempDirs: string[] = [];

afterEach(async () => {
  await ctx?.close();
  ctx = undefined;
  for (const dir of tempDirs.splice(0)) fs.rmSync(dir, { recursive: true, force: true });
});

describe('GET /api/health', () => {
  it('answers ok when the database is reachable', async () => {
    ctx = await createTestApp();
    const res = await ctx.app.inject({ method: 'GET', url: '/api/health' });
    expect(res.statusCode).toBe(200);
    expect(healthSchema.parse(res.json())).toEqual({ status: 'ok' });
  });

  it('answers 503 with an Italian message when the database is down', async () => {
    ctx = await createTestApp();
    ctx.database.sqlite.close();
    const res = await ctx.app.inject({ method: 'GET', url: '/api/health' });
    expect(res.statusCode).toBe(503);
    expect(apiErrorSchema.parse(res.json()).error).toEqual({
      code: 'SERVICE_UNAVAILABLE',
      message: 'Il database non risponde.',
    });
  });
});

describe('GET /api/system/status', () => {
  it('requires a session', async () => {
    ctx = await createTestApp();
    const res = await ctx.app.inject({ method: 'GET', url: '/api/system/status' });
    expect(res.statusCode).toBe(401);
  });

  it('returns a status that matches the shared schema', async () => {
    ctx = await createTestApp();
    const cookies = await login(ctx.app);
    const res = await ctx.app.inject({ method: 'GET', url: '/api/system/status', cookies });
    expect(res.statusCode).toBe(200);
    const status = systemStatusSchema.parse(res.json());
    expect(status.app).toMatchObject({
      name: 'QG · Quartier Generale',
      version: '0.0.0-test',
      environment: 'test',
    });
    expect(status.database.ok).toBe(true);
    expect(status.database.migrations.applied).toBeGreaterThanOrEqual(1);
    expect(status.database.migrations.latest).toMatch(/^\d{4}_/);
    expect(status.database.sizeBytes).toBeGreaterThan(0);
    expect(status.time.timezone).toBe('Europe/Rome');
  });
});

describe('error handling', () => {
  it('returns a JSON 404 for unknown API routes, even without the SPA', async () => {
    ctx = await createTestApp();
    const cookies = await login(ctx.app);
    const res = await ctx.app.inject({ method: 'GET', url: '/api/does-not-exist', cookies });
    expect(res.statusCode).toBe(404);
    expect(res.json()).toEqual({ error: { code: 'NOT_FOUND', message: 'Risorsa non trovata.' } });
  });

  it('turns unexpected errors into a generic 500 without leaking details', async () => {
    ctx = await createTestApp({
      routes: (app) => {
        app.get('/api/boom', { config: { public: true } }, async () => {
          throw new Error('SQLITE_CORRUPT: secret internal detail');
        });
      },
    });
    const res = await ctx.app.inject({ method: 'GET', url: '/api/boom' });
    expect(res.statusCode).toBe(500);
    expect(res.body).not.toContain('secret internal detail');
    expect(apiErrorSchema.parse(res.json()).error.code).toBe('INTERNAL_ERROR');
  });

  it('passes AppError messages through unchanged', async () => {
    ctx = await createTestApp({
      routes: (app) => {
        app.get('/api/conflict', { config: { public: true } }, async () => {
          throw new AppError(
            409,
            'CONFLICT',
            'La voce è stata modificata da un altro dispositivo.',
          );
        });
      },
    });
    const res = await ctx.app.inject({ method: 'GET', url: '/api/conflict' });
    expect(res.statusCode).toBe(409);
    expect(res.json()).toEqual({
      error: { code: 'CONFLICT', message: 'La voce è stata modificata da un altro dispositivo.' },
    });
  });

  it('reports invalid input as VALIDATION_FAILED with Italian field messages', async () => {
    ctx = await createTestApp({
      routes: (app) => {
        app.post(
          '/api/echo',
          { config: { public: true }, schema: { body: z.object({ title: z.string().min(3) }) } },
          async (request) => request.body,
        );
      },
    });
    const res = await ctx.app.inject({
      method: 'POST',
      url: '/api/echo',
      headers: CSRF,
      payload: { title: 'a' },
    });
    expect(res.statusCode).toBe(400);
    const body = apiErrorSchema.parse(res.json());
    expect(body.error.code).toBe('VALIDATION_FAILED');
    expect(body.error.issues?.[0]?.path).toBe('title');
    expect(body.error.issues?.[0]?.message).toMatch(/Troppo piccolo/);
  });

  it('rejects malformed JSON with BAD_REQUEST', async () => {
    ctx = await createTestApp({
      routes: (app) => {
        app.post('/api/echo', { config: { public: true } }, async (request) => request.body);
      },
    });
    const res = await ctx.app.inject({
      method: 'POST',
      url: '/api/echo',
      headers: { ...CSRF, 'content-type': 'application/json' },
      payload: '{"broken": ',
    });
    expect(res.statusCode).toBe(400);
    expect(apiErrorSchema.parse(res.json()).error.code).toBe('BAD_REQUEST');
  });
});

describe('security headers', () => {
  it('sends a strict CSP and anti-framing, referrer and indexing headers', async () => {
    ctx = await createTestApp();
    const res = await ctx.app.inject({ method: 'GET', url: '/api/health' });
    const csp = String(res.headers['content-security-policy']);
    expect(csp).toContain("default-src 'self'");
    expect(csp).toContain("script-src 'self'");
    expect(csp).not.toMatch(/script-src[^;]*unsafe-inline/);
    expect(csp).toContain("frame-ancestors 'none'");
    expect(csp).toContain("object-src 'none'");
    expect(res.headers['x-frame-options']).toBe('DENY');
    expect(res.headers['referrer-policy']).toBe('no-referrer');
    expect(res.headers['x-content-type-options']).toBe('nosniff');
    expect(res.headers['x-robots-tag']).toBe('noindex, nofollow, noarchive');
    expect(res.headers['permissions-policy']).toContain('camera=()');
    expect(res.headers['cache-control']).toBe('no-store');
    expect(res.headers['x-powered-by']).toBeUndefined();
  });

  it('adds HSTS and upgrade-insecure-requests only when served over HTTPS', async () => {
    ctx = await createTestApp();
    let res = await ctx.app.inject({ method: 'GET', url: '/api/health' });
    expect(res.headers['strict-transport-security']).toBeUndefined();
    expect(String(res.headers['content-security-policy'])).not.toContain(
      'upgrade-insecure-requests',
    );
    await ctx.close();

    ctx = await createTestApp({
      env: { NODE_ENV: 'production', LOG_LEVEL: 'silent', PUBLIC_URL: 'http://localhost:4173' },
    });
    res = await ctx.app.inject({ method: 'GET', url: '/api/health' });
    expect(res.headers['strict-transport-security']).toBeUndefined();
    await ctx.close();

    ctx = await createTestApp({
      env: { NODE_ENV: 'production', LOG_LEVEL: 'silent', PUBLIC_URL: 'https://qg.example.org' },
    });
    res = await ctx.app.inject({ method: 'GET', url: '/api/health' });
    expect(res.headers['strict-transport-security']).toContain('max-age=31536000');
    expect(String(res.headers['content-security-policy'])).toContain('upgrade-insecure-requests');
  });
});

describe('SPA hosting', () => {
  async function withSpa() {
    const dir = createFakeWebDist();
    tempDirs.push(dir);
    ctx = await createTestApp({ env: { WEB_DIST_DIR: dir } });
    return ctx;
  }

  it('serves index.html at the root and for client-side routes', async () => {
    const { app } = await withSpa();
    for (const url of ['/', '/diario', '/diario/42?tab=preview']) {
      const res = await app.inject({ method: 'GET', url });
      expect(res.statusCode, url).toBe(200);
      expect(res.headers['content-type']).toContain('text/html');
      expect(res.body).toContain('<div id="root">');
      expect(res.headers['cache-control']).toBe('no-cache');
    }
  });

  it('opens pages whose address contains a dot when the browser asks for a page', async () => {
    const { app } = await withSpa();
    const page = await app.inject({
      method: 'GET',
      url: '/mercati/ENI.MI',
      headers: { accept: 'text/html,application/xhtml+xml,*/*;q=0.8' },
    });
    expect(page.statusCode).toBe(200);
    expect(page.headers['content-type']).toContain('text/html');

    const script = await app.inject({
      method: 'GET',
      url: '/missing.js',
      headers: { accept: '*/*' },
    });
    expect(script.statusCode).toBe(404);
  });

  it('caches hashed assets forever and keeps missing assets as 404', async () => {
    const { app } = await withSpa();
    const asset = await app.inject({ method: 'GET', url: '/assets/index-abc123.js' });
    expect(asset.statusCode).toBe(200);
    expect(asset.headers['cache-control']).toBe('public, max-age=31536000, immutable');

    const missing = await app.inject({ method: 'GET', url: '/assets/missing-999.js' });
    expect(missing.statusCode).toBe(404);
    expect(missing.headers['content-type']).toContain('application/json');
  });

  it('sends the copy compressed by the build, when the browser understands it', async () => {
    const dir = createFakeWebDist();
    tempDirs.push(dir);
    const file = path.join(dir, 'assets', 'index-abc123.js');
    fs.writeFileSync(`${file}.br`, zlib.brotliCompressSync('/* from the build */'));
    const { app } = (ctx = await createTestApp({ env: { WEB_DIST_DIR: dir } }));
    const get = (encoding: string) =>
      app.inject({
        method: 'GET',
        url: '/assets/index-abc123.js',
        headers: { 'accept-encoding': encoding },
      });
    const compressed = await get('gzip, deflate, br, zstd');
    expect(compressed.headers['content-encoding']).toBe('br');
    expect(compressed.headers['content-type']).toContain('javascript');
    expect(compressed.headers['cache-control']).toBe('public, max-age=31536000, immutable');
    expect(zlib.brotliDecompressSync(compressed.rawPayload).toString()).toBe(
      '/* from the build */',
    );
    const plain = await get('identity');
    expect(plain.headers['content-encoding']).toBeUndefined();
    expect(plain.body).toBe(fs.readFileSync(file, 'utf8'));
  });

  it('never answers API routes or non-GET requests with the SPA', async () => {
    const { app } = await withSpa();
    const cookies = await login(app);
    const api = await app.inject({ method: 'GET', url: '/api/unknown', cookies });
    expect(api.statusCode).toBe(404);
    expect(apiErrorSchema.parse(api.json()).error.code).toBe('NOT_FOUND');

    const post = await app.inject({ method: 'POST', url: '/diario' });
    expect(post.statusCode).toBe(404);
  });

  it('serves robots.txt that blocks every crawler', async () => {
    const { app } = await withSpa();
    const res = await app.inject({ method: 'GET', url: '/robots.txt' });
    expect(res.statusCode).toBe(200);
    expect(res.body).toContain('Disallow: /');
  });
});
