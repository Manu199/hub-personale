import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { FastifyInstance, LightMyRequestResponse } from 'fastify';
import { CSRF_HEADER } from '@qg/shared';
import { buildApp } from '../src/app';
import { loadConfig, type AppConfig } from '../src/config/env';
import { openDatabase, type DatabaseHandle } from '../src/db/client';
import { runMigrations } from '../src/db/migrate';
import type { ProxmoxTransport } from '../src/integrations/proxmox/client';
import type { CheckResult, CheckTarget } from '../src/modules/homelab/checker';
import { FakeMarketProvider, FakeSocket } from './fake-market';
import { FAKE_NAVIDROME, FakeNavidrome } from './fake-navidrome';
import { FAKE_WORK_HOURS, FakeWorkHours } from './fake-work-hours';
import { FAKE_SOGI, FakeSogi } from './fake-sogi';
import { FAKE_WALLET, FakeWallet } from './fake-wallet';
import { FAKE_NEXTCLOUD, FakeNextcloud } from './fake-nextcloud';
import { TEST_ENV, TEST_PASSWORD } from './fixtures';

/** A controllable clock: tests move time forward instead of sleeping. */
export class TestClock {
  constructor(public current = Date.UTC(2026, 11, 1, 20, 0, 0)) {}
  now = (): number => this.current;
  advance(ms: number): void {
    this.current += ms;
  }
}

export interface RecordedRequest {
  url: string;
  method: string;
  headers: Record<string, string>;
  body: Uint8Array | string | null;
}

/**
 * Stands in for the network (Web Push services, ntfy): records every request and answers with
 * the status set for its host (201 by default).
 */
export class FakeHttp {
  readonly requests: RecordedRequest[] = [];
  /** Requests to nextcloud.test go to this in-memory Nextcloud (not recorded in `requests`). */
  readonly nextcloud = new FakeNextcloud();
  /** Requests to navidrome.test go to this in-memory Navidrome (not recorded in `requests`). */
  readonly navidrome = new FakeNavidrome();
  /** Requests to script.test go to this «Work hours» Apps Script (not recorded in `requests`). */
  readonly workHours = new FakeWorkHours();
  /** Requests to sogi.test go to this school register (not recorded in `requests`). */
  readonly sogi = new FakeSogi();
  /** Requests to wallet.test go to this Wallet REST API (not recorded in `requests`). */
  readonly wallet = new FakeWallet();
  private readonly statuses = new Map<string, number>();
  private readonly bodies = new Map<string, unknown>();
  private readonly failing = new Set<string>();
  /** Full URL → canned response (web pages for bookmark previews). */
  private readonly pages = new Map<string, () => Response>();

  /** Answers GET `url` with this body and headers (status 200 unless given). */
  page(
    url: string,
    body: string | Uint8Array,
    headers: Record<string, string>,
    status = 200,
  ): void {
    this.pages.set(url, () => new Response(body, { status, headers }));
  }

  respond(host: string, status: number): void {
    this.statuses.set(host, status);
  }

  /** Answers requests to this host with JSON. */
  json(host: string, body: unknown): void {
    this.bodies.set(host, body);
  }

  /** Requests to this host fail at the network level. */
  unreachable(host: string): void {
    this.failing.add(host);
  }

  reachable(host: string): void {
    this.failing.delete(host);
  }

  fetch = (async (input: string | URL | Request, init?: RequestInit): Promise<Response> => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
    const host = new URL(url).host;
    if (host === new URL(FAKE_NEXTCLOUD.url).host) return this.nextcloud.fetch(input, init);
    if (host === new URL(FAKE_NAVIDROME.url).host) return this.navidrome.fetch(input, init);
    if (host === new URL(FAKE_WORK_HOURS.url).host) return this.workHours.fetch(input, init);
    if (host === new URL(FAKE_SOGI.loginUrl).host) return this.sogi.fetch(input, init);
    if (host === new URL(FAKE_WALLET.url).host) return this.wallet.fetch(input, init);
    const body = init?.body;
    this.requests.push({
      url,
      method: init?.method ?? 'GET',
      headers: Object.fromEntries(new Headers(init?.headers).entries()),
      body: typeof body === 'string' || body instanceof Uint8Array ? body : null,
    });
    if (this.failing.has(host)) throw new TypeError('fetch failed');
    const page = this.pages.get(url);
    if (page) return page();
    if (this.bodies.has(host)) {
      return new Response(JSON.stringify(this.bodies.get(host)), {
        status: this.statuses.get(host) ?? 200,
        headers: { 'Content-Type': 'application/json' },
      });
    }
    return new Response(null, { status: this.statuses.get(host) ?? 201 });
  }) as typeof fetch;

  to(host: string): RecordedRequest[] {
    return this.requests.filter((request) => new URL(request.url).host === host);
  }
}

/** Homelab checks: every URL answers as set here (up, 12 ms, by default). */
export class FakeChecker {
  readonly calls: CheckTarget[] = [];
  private readonly results = new Map<string, CheckResult>();

  set(url: string, result: Partial<CheckResult> & { ok: boolean }): void {
    this.results.set(url, { latencyMs: result.ok ? 12 : null, error: null, ...result });
  }

  check = (target: CheckTarget): Promise<CheckResult> => {
    this.calls.push(target);
    return Promise.resolve(
      this.results.get(target.url) ?? { ok: true, latencyMs: 12, error: null },
    );
  };
}

/** Proxmox API: path → `data`, or an Error to throw. */
export class FakeProxmox {
  readonly paths: string[] = [];
  readonly responses = new Map<string, unknown>();
  failure: Error | null = null;

  transport: ProxmoxTransport = (path) => {
    this.paths.push(path);
    if (this.failure) return Promise.reject(this.failure);
    return Promise.resolve(this.responses.get(path) ?? []);
  };
}

export interface TestContext {
  app: FastifyInstance;
  database: DatabaseHandle;
  config: AppConfig;
  clock: TestClock;
  http: FakeHttp;
  market: FakeMarketProvider;
  /** Finnhub WebSockets opened by the app (with FINNHUB_API_KEY set). */
  sockets: FakeSocket[];
  checker: FakeChecker;
  proxmox: FakeProxmox;
  /** DNS for bookmark previews: hostname → addresses (default: a public address). */
  dns: Map<string, string[]>;
  close(): Promise<void>;
}

export interface TestAppOptions {
  /** Environment overrides, e.g. `{ NODE_ENV: 'production' }`. */
  env?: Record<string, string>;
  /** Extra routes registered before the app is ready (to exercise error handling). */
  routes?: (app: FastifyInstance) => void;
  /** Reuse a database (to simulate a restart). */
  database?: DatabaseHandle;
  /** Start the clock at this instant (ms) instead of the default test date. */
  clockStart?: number;
  /** Leave the Drive unconfigured (no NEXTCLOUD_* variables). */
  withoutNextcloud?: boolean;
  /** Configure the Music page with the fake Navidrome (NAVIDROME_* variables). */
  withNavidrome?: boolean;
  /** Connect the work-hours sheet to the fake Apps Script (WORK_HOURS_* variables). */
  withWorkHours?: boolean;
  /** Connect Wallet to the fake REST API (WALLET_API_TOKEN, WALLET_API_URL). */
  withWallet?: boolean;
  /** Read the school register agenda from this JSON file (SOGI_SOURCE=file). */
  schoolFile?: string;
  /** Read the school register from the fake SOGI with its account (SOGI_SOURCE=http). */
  withSogi?: boolean;
}

/** A fully migrated app on an in-memory database, ready for `app.inject()`. */
export async function createTestApp(options: TestAppOptions = {}): Promise<TestContext> {
  const nextcloudEnv = options.withoutNextcloud
    ? {}
    : {
        NEXTCLOUD_URL: FAKE_NEXTCLOUD.url,
        NEXTCLOUD_USER: FAKE_NEXTCLOUD.user,
        NEXTCLOUD_APP_PASSWORD: FAKE_NEXTCLOUD.password,
      };
  const navidromeEnv = options.withNavidrome
    ? {
        NAVIDROME_URL: FAKE_NAVIDROME.url,
        NAVIDROME_USER: FAKE_NAVIDROME.user,
        NAVIDROME_PASSWORD: FAKE_NAVIDROME.password,
      }
    : {};
  const workEnv = options.withWorkHours
    ? {
        WORK_HOURS_URL: FAKE_WORK_HOURS.url,
        WORK_HOURS_SECRET: FAKE_WORK_HOURS.secret,
        WORK_HOURS_DOCUMENTS: `2026=${FAKE_WORK_HOURS.documentId}`,
      }
    : {};
  const walletEnv = options.withWallet
    ? { WALLET_API_URL: FAKE_WALLET.url, WALLET_API_TOKEN: FAKE_WALLET.token }
    : {};
  const schoolEnv = options.schoolFile
    ? { SOGI_SOURCE: 'file', SOGI_FILE: options.schoolFile }
    : options.withSogi
      ? {
          SOGI_SOURCE: 'http',
          SOGI_LOGIN_URL: FAKE_SOGI.loginUrl,
          SOGI_USERNAME: FAKE_SOGI.username,
          SOGI_PASSWORD: FAKE_SOGI.password,
          SOGI_CLASS_ID: FAKE_SOGI.classId,
          SOGI_SUBJECT_IDS: FAKE_SOGI.subjectIds.join(', '),
        }
      : {};
  const config = loadConfig({
    ...TEST_ENV,
    ...nextcloudEnv,
    ...navidromeEnv,
    ...workEnv,
    ...walletEnv,
    ...schoolEnv,
    ...options.env,
  });
  const database = options.database ?? openDatabase(':memory:');
  runMigrations(database);
  const clock = new TestClock(options.clockStart);
  const http = new FakeHttp();
  const market = new FakeMarketProvider();
  const sockets: FakeSocket[] = [];
  const checker = new FakeChecker();
  const proxmox = new FakeProxmox();
  const dns = new Map<string, string[]>();
  const app = await buildApp({
    config,
    database,
    version: '0.0.0-test',
    now: clock.now,
    globalBrakeDelayMs: 0,
    fetch: http.fetch,
    // Scheduled jobs would run on the real clock: tests call the services instead.
    jobs: false,
    marketProvider: market,
    createSocket: (url) => {
      const socket = new FakeSocket(url);
      sockets.push(socket);
      return socket;
    },
    hostLookup: (hostname) => Promise.resolve(dns.get(hostname) ?? ['93.184.215.14']),
    serviceChecker: checker.check,
    proxmoxTransport: proxmox.transport,
  });
  options.routes?.(app);
  await app.ready();
  return {
    app,
    database,
    config,
    clock,
    http,
    market,
    sockets,
    checker,
    proxmox,
    dns,
    async close() {
      await app.close();
      if (!options.database) database.close();
    },
  };
}

/** Headers every state-changing request from the web app carries. */
export const CSRF = { [CSRF_HEADER]: '1' } as const;

/** Extracts `name=value` pairs from Set-Cookie headers, ready for the `cookies` inject option. */
export function cookiesFrom(response: LightMyRequestResponse): Record<string, string> {
  const jar: Record<string, string> = {};
  for (const cookie of response.cookies) jar[cookie.name] = cookie.value;
  return jar;
}

export interface LoginOptions {
  password?: string;
  remember?: boolean;
  ip?: string;
}

export function postLogin(app: FastifyInstance, options: LoginOptions = {}) {
  return app.inject({
    method: 'POST',
    url: '/api/auth/login',
    headers: { ...CSRF, 'user-agent': 'vitest' },
    remoteAddress: options.ip ?? '127.0.0.1',
    payload: { password: options.password ?? TEST_PASSWORD, remember: options.remember ?? false },
  });
}

/** Logs in with the test password and returns the session cookies. */
export async function login(app: FastifyInstance, options: LoginOptions = {}) {
  const response = await postLogin(app, options);
  if (response.statusCode !== 200) {
    throw new Error(`login failed: ${String(response.statusCode)} ${response.body}`);
  }
  return cookiesFrom(response);
}

/** Creates a throw-away directory that looks like a Vite build output. */
export function createFakeWebDist(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'qg-web-'));
  fs.mkdirSync(path.join(dir, 'assets'));
  fs.writeFileSync(
    path.join(dir, 'index.html'),
    '<!doctype html><title>QG</title><div id="root"></div>',
  );
  fs.writeFileSync(path.join(dir, 'assets', 'index-abc123.js'), 'console.log("qg")');
  fs.writeFileSync(path.join(dir, 'robots.txt'), 'User-agent: *\nDisallow: /\n');
  return dir;
}
