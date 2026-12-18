import path from 'node:path';
import { z } from 'zod';
import { normalizeFingerprint, type ProxmoxConfig } from '../integrations/proxmox/client';

const LOG_LEVELS = ['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent'] as const;

/**
 * Accepted forms for TRUST_PROXY:
 * - empty / "false"  → do not trust any proxy (direct exposure, local dev)
 * - list of IPs/CIDRs → trust only those hops, e.g. "172.18.0.0/16" for the Docker network of NPM
 *
 * `true` (trust everyone) is rejected on purpose: anyone reaching the port directly could then
 * spoof X-Forwarded-For and bypass the login rate limit.
 */
const trustProxySchema = z
  .string()
  .trim()
  .default('')
  .transform((value, ctx): false | string[] => {
    if (value === '' || value.toLowerCase() === 'false') return false;
    if (value.toLowerCase() === 'true') {
      ctx.addIssue({
        code: 'custom',
        message:
          "TRUST_PROXY=true non è ammesso: indica l'IP o la subnet di Nginx Proxy Manager (es. 172.18.0.0/16)",
      });
      return z.NEVER;
    }
    const entries = value
      .split(',')
      .map((entry) => entry.trim())
      .filter(Boolean);
    const invalid = entries.filter((entry) => !isIpOrCidr(entry));
    if (invalid.length > 0) {
      ctx.addIssue({
        code: 'custom',
        message: `TRUST_PROXY contiene valori non validi: ${invalid.join(', ')}`,
      });
      return z.NEVER;
    }
    return entries;
  });

/** Format produced by `cli hash-password` (Argon2id, PHC string). */
const ARGON2ID_HASH = /^\$argon2id\$v=19\$m=\d+,t=\d+,p=\d+\$[A-Za-z0-9+/]+\$[A-Za-z0-9+/]+$/;

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'production', 'test']).default('development'),
  HOST: z.string().trim().min(1).default('0.0.0.0'),
  PORT: z.coerce.number().int().min(1).max(65_535).default(3000),
  LOG_LEVEL: z.enum(LOG_LEVELS).default('info'),
  /** Directory holding the SQLite database (a Docker volume in production). */
  DATA_DIR: z.string().trim().min(1).default('./data'),
  TRUST_PROXY: trustProxySchema,
  /**
   * Address the browser uses to reach the site, e.g. https://qg.example.duckdns.org.
   * Decides HTTPS-only protections (HSTS, upgrade-insecure-requests, Secure cookies) and the
   * Origin accepted by the CSRF check. Required in production.
   */
  PUBLIC_URL: z
    .url({ protocol: /^https?$/, error: 'PUBLIC_URL deve essere un URL http(s) completo' })
    .optional(),
  /**
   * Argon2id hash of the login password, used until the password is changed from the site
   * (the new hash then lives in the database). Generate it with `pnpm hash-password`.
   */
  QG_PASSWORD_HASH: z
    .string()
    .trim()
    .regex(ARGON2ID_HASH, {
      error: 'QG_PASSWORD_HASH non è un hash Argon2id valido: generalo con `pnpm hash-password`',
    })
    .optional()
    .or(z.literal('').transform(() => undefined)),
  /** 32 random bytes (base64) that encrypt the 2FA secret. Generate with `pnpm generate-secret`. */
  QG_SECRET_KEY: z
    .string({ error: 'QG_SECRET_KEY è obbligatoria: generala con `pnpm generate-secret`' })
    .trim()
    .refine(
      (value) => Buffer.from(value, 'base64').length === 32 && /^[A-Za-z0-9+/]+={0,2}$/.test(value),
      {
        error:
          'QG_SECRET_KEY deve essere di 32 byte in base64: generala con `pnpm generate-secret`',
      },
    ),
  /** Built SPA to serve. Empty in development, where Vite serves the frontend itself. */
  WEB_DIST_DIR: z.string().trim().default(''),
  /**
   * Contact sent to push services with every Web Push message (mailto: or https:). Defaults to
   * PUBLIC_URL when it is a public HTTPS address; Apple refuses https://localhost.
   */
  /** Nextcloud as seen from the server (internal address is fine), e.g. http://192.168.1.50:8080 */
  NEXTCLOUD_URL: z
    .url({ protocol: /^https?$/, error: 'NEXTCLOUD_URL deve essere un indirizzo http(s)://' })
    .optional(),
  NEXTCLOUD_USER: z.string().trim().min(1).optional(),
  /** A dedicated app password (Nextcloud → Impostazioni personali → Sicurezza). */
  NEXTCLOUD_APP_PASSWORD: z.string().trim().min(1).optional(),
  /** Finnhub API key (free plan): real-time US prices. Without it everything comes from Yahoo. */
  FINNHUB_API_KEY: z.string().trim().min(10).optional(),
  /** Place of the Home weather (Open-Meteo, no key). Defaults to Rome: set your own in .env. */
  WEATHER_LOCATION: z.string().trim().min(1).max(60).default('Roma'),
  WEATHER_LATITUDE: z.coerce.number().min(-90).max(90).default(41.9),
  WEATHER_LONGITUDE: z.coerce.number().min(-180).max(180).default(12.5),
  /**
   * Proxmox node shown on the Homelab page, read-only through an API token with the PVEAuditor
   * role (Datacenter → Permessi → Token API). All three or none.
   */
  PROXMOX_URL: z
    .url({
      protocol: /^https$/,
      error: 'PROXMOX_URL deve essere un indirizzo https:// (es. https://192.168.1.2:8006)',
    })
    .optional(),
  /** "utente@realm!nome-token", e.g. qg@pve!homelab */
  PROXMOX_TOKEN_ID: z
    .string()
    .trim()
    .regex(/^[^@\s]+@[^!\s]+![\w.-]+$/, {
      error: 'PROXMOX_TOKEN_ID deve avere la forma utente@realm!nome-token',
    })
    .optional(),
  PROXMOX_TOKEN_SECRET: z.string().trim().min(10).optional(),
  /** Node name; empty = the first online node. */
  PROXMOX_NODE: z.string().trim().min(1).optional(),
  /** SHA-256 fingerprint of the Proxmox certificate (it is self-signed): pins it. */
  PROXMOX_TLS_FINGERPRINT: z.string().trim().optional(),
  /**
   * Navidrome (music, Subsonic API) as seen from the server, e.g. http://192.168.1.30:4533,
   * with a dedicated non-admin user. All three or none.
   */
  NAVIDROME_URL: z
    .url({ protocol: /^https?$/, error: 'NAVIDROME_URL deve essere un indirizzo http(s)://' })
    .optional(),
  NAVIDROME_USER: z.string().trim().min(1).optional(),
  NAVIDROME_PASSWORD: z.string().min(1).optional(),
  /**
   * Work hours: the «Work hours» Apps Script web app (…/exec), its read-only secret and the
   * document of each year ("2026=<id>,2027=<id>"). All three or none.
   */
  WORK_HOURS_URL: z
    .url({ protocol: /^https?$/, error: 'WORK_HOURS_URL deve essere un indirizzo http(s)://' })
    .optional(),
  WORK_HOURS_SECRET: z
    .string()
    .trim()
    .min(32, { error: 'WORK_HOURS_SECRET deve essere lungo almeno 32 caratteri' })
    .optional(),
  WORK_HOURS_DOCUMENTS: z
    .string()
    .trim()
    .regex(/^\d{4}=[\w-]{10,}(\s*,\s*\d{4}=[\w-]{10,})*$/, {
      error: 'WORK_HOURS_DOCUMENTS deve avere la forma 2026=<id>,2027=<id>',
    })
    .optional(),
  /**
   * Wallet by BudgetBakers: the personal REST API token (Premium, web app → Impostazioni →
   * API Tokens). WALLET_API_URL only changes for tests and the preview (fake Wallet).
   */
  WALLET_API_TOKEN: z
    .string()
    .trim()
    .min(10, { error: 'WALLET_API_TOKEN troppo corto' })
    .optional()
    .or(z.literal('').transform(() => undefined)),
  WALLET_API_URL: z
    .url({ protocol: /^https?$/, error: 'WALLET_API_URL deve essere un indirizzo http(s)://' })
    .default('https://rest.budgetbakers.com/wallet'),
  /**
   * School register agenda (SOGI). "http": the real register with the owner's account
   * (SOGI_LOGIN_URL, SOGI_USERNAME, SOGI_PASSWORD, SOGI_CLASS_ID, SOGI_SUBJECT_IDS); "file": the
   * JSON file in SOGI_FILE (same format as the register's agenda), for tests and the preview.
   */
  SOGI_SOURCE: z
    .enum(['file', 'http'], { error: 'SOGI_SOURCE può valere «http» oppure «file»' })
    .optional(),
  SOGI_FILE: z.string().trim().min(1).optional(),
  SOGI_LOGIN_URL: z
    .url({ protocol: /^https?$/, error: 'SOGI_LOGIN_URL deve essere l’indirizzo del registro' })
    .optional(),
  SOGI_USERNAME: z.string().trim().min(1).optional(),
  SOGI_PASSWORD: z.string().min(1).optional(),
  SOGI_CLASS_ID: z
    .string()
    .trim()
    .regex(/^\d+$/, { error: 'SOGI_CLASS_ID deve essere un numero (id_classe)' })
    .optional(),
  SOGI_SUBJECT_IDS: z
    .string()
    .trim()
    .regex(/^\d+(\s*,\s*\d+)*$/, {
      error: 'SOGI_SUBJECT_IDS deve essere un elenco di numeri separati da virgole',
    })
    .optional(),
  /** Open-Meteo address (tests and `pnpm preview` point it at a local fake). */
  OPEN_METEO_URL: z.url().default('https://api.open-meteo.com'),
  VAPID_SUBJECT: z
    .string()
    .trim()
    .regex(/^(mailto:[^@\s]+@[^@\s]+|https:\/\/\S+)$/, {
      error: 'VAPID_SUBJECT deve essere mailto:indirizzo oppure un URL https://',
    })
    .optional(),
});

export type SchoolSourceConfig =
  | { source: 'file'; file: string }
  | {
      source: 'http';
      loginUrl: string;
      username: string;
      password: string;
      classId: string;
      subjectIds: string[];
    };

export interface AppConfig {
  env: 'development' | 'production' | 'test';
  host: string;
  port: number;
  logLevel: (typeof LOG_LEVELS)[number];
  dataDir: string;
  databasePath: string;
  trustProxy: false | string[];
  /** Origin of the site as seen by the browser (no trailing slash). */
  publicOrigin: string;
  /** True when the site is served over HTTPS (behind Nginx Proxy Manager). */
  https: boolean;
  /** Origins allowed to send state-changing requests (CSRF check). */
  allowedOrigins: string[];
  /** Bootstrap password hash from .env (the one in the database wins once set). */
  envPasswordHash: string | null;
  /** Key for encrypting secrets at rest (TOTP seed). */
  secretKey: Buffer;
  webDistDir: string | null;
  /** Contact for push services (VAPID "sub" claim). */
  vapidSubject: string;
  /** Nextcloud for the Drive module; null = not configured (the module says so). */
  nextcloud: { url: string; user: string; password: string } | null;
  /** Finnhub key for real-time US quotes; null = Yahoo only (delayed). */
  finnhubApiKey: string | null;
  /** Where the Home weather is for. */
  weather: { location: string; latitude: number; longitude: number; baseUrl: string };
  /** Read-only Proxmox API access for the Homelab page; null = not configured. */
  proxmox: ProxmoxConfig | null;
  /** Navidrome for the Music page (Subsonic API); null = not configured. */
  navidrome: { url: string; user: string; password: string } | null;
  /** School register agenda source; null = not configured. */
  school: SchoolSourceConfig | null;
  /** The «Work hours» sheet through its Apps Script; null = not configured. */
  workHours: { url: string; secret: string; documents: Record<number, string> } | null;
  /** Wallet REST API; null = not configured. */
  wallet: { url: string; token: string } | null;
}

export class ConfigError extends Error {
  constructor(public readonly problems: string[]) {
    super(`Configurazione non valida:\n${problems.map((p) => `  - ${p}`).join('\n')}`);
    this.name = 'ConfigError';
  }
}

const SOGI_HTTP_VARS = [
  'SOGI_LOGIN_URL',
  'SOGI_USERNAME',
  'SOGI_PASSWORD',
  'SOGI_CLASS_ID',
  'SOGI_SUBJECT_IDS',
] as const;

/** The register source from SOGI_*: every variable its source needs, none of the other one. */
function schoolConfig(env: z.infer<typeof envSchema>): SchoolSourceConfig | null {
  const httpSet = SOGI_HTTP_VARS.filter((name) => env[name] !== undefined);
  if (env.SOGI_SOURCE === undefined) {
    const stray = [...(env.SOGI_FILE === undefined ? [] : ['SOGI_FILE']), ...httpSet];
    if (stray.length > 0) {
      throw new ConfigError([`${stray.join(', ')} impostato ma manca SOGI_SOURCE (http o file)`]);
    }
    return null;
  }
  if (env.SOGI_SOURCE === 'file') {
    if (env.SOGI_FILE === undefined) {
      throw new ConfigError([
        'SOGI_FILE: obbligatorio con SOGI_SOURCE=file (percorso del file JSON)',
      ]);
    }
    return { source: 'file', file: path.resolve(env.SOGI_FILE) };
  }
  const missing = SOGI_HTTP_VARS.filter((name) => env[name] === undefined);
  if (missing.length > 0) {
    throw new ConfigError([`Con SOGI_SOURCE=http servono anche: ${missing.join(', ')}`]);
  }
  const loginUrl = new URL(env.SOGI_LOGIN_URL ?? '');
  if (env.NODE_ENV === 'production' && loginUrl.protocol !== 'https:') {
    throw new ConfigError(['SOGI_LOGIN_URL deve iniziare con https://']);
  }
  return {
    source: 'http',
    loginUrl: loginUrl.href,
    username: env.SOGI_USERNAME ?? '',
    password: env.SOGI_PASSWORD ?? '',
    classId: env.SOGI_CLASS_ID ?? '',
    subjectIds: (env.SOGI_SUBJECT_IDS ?? '').split(',').map((id) => id.trim()),
  };
}

/** Reads and validates the environment once at startup: the app refuses to start on bad config. */
export function loadConfig(source: NodeJS.ProcessEnv = process.env): AppConfig {
  const parsed = envSchema.safeParse(source);
  if (!parsed.success) {
    throw new ConfigError(
      parsed.error.issues.map((issue) => `${issue.path.join('.') || '(env)'}: ${issue.message}`),
    );
  }
  const env = parsed.data;
  if (env.NODE_ENV === 'production' && env.PUBLIC_URL === undefined) {
    throw new ConfigError([
      'PUBLIC_URL: obbligatorio in produzione (es. https://qg.tuodominio.duckdns.org)',
    ]);
  }
  const nextcloudVars = [env.NEXTCLOUD_URL, env.NEXTCLOUD_USER, env.NEXTCLOUD_APP_PASSWORD];
  if (
    nextcloudVars.some((value) => value !== undefined) &&
    nextcloudVars.some((value) => value === undefined)
  ) {
    throw new ConfigError([
      'NEXTCLOUD_URL, NEXTCLOUD_USER e NEXTCLOUD_APP_PASSWORD vanno impostati tutti e tre (oppure nessuno)',
    ]);
  }
  const proxmoxVars = [env.PROXMOX_URL, env.PROXMOX_TOKEN_ID, env.PROXMOX_TOKEN_SECRET];
  if (
    proxmoxVars.some((value) => value !== undefined) &&
    proxmoxVars.some((value) => value === undefined)
  ) {
    throw new ConfigError([
      'PROXMOX_URL, PROXMOX_TOKEN_ID e PROXMOX_TOKEN_SECRET vanno impostati tutti e tre (oppure nessuno)',
    ]);
  }
  const navidromeVars = [env.NAVIDROME_URL, env.NAVIDROME_USER, env.NAVIDROME_PASSWORD];
  if (
    navidromeVars.some((value) => value !== undefined) &&
    navidromeVars.some((value) => value === undefined)
  ) {
    throw new ConfigError([
      'NAVIDROME_URL, NAVIDROME_USER e NAVIDROME_PASSWORD vanno impostati tutti e tre (oppure nessuno)',
    ]);
  }
  const workVars = [env.WORK_HOURS_URL, env.WORK_HOURS_SECRET, env.WORK_HOURS_DOCUMENTS];
  if (
    workVars.some((value) => value !== undefined) &&
    workVars.some((value) => value === undefined)
  ) {
    throw new ConfigError([
      'WORK_HOURS_URL, WORK_HOURS_SECRET e WORK_HOURS_DOCUMENTS vanno impostati tutti e tre (oppure nessuno)',
    ]);
  }
  const school = schoolConfig(env);
  const fingerprint =
    env.PROXMOX_TLS_FINGERPRINT === undefined || env.PROXMOX_TLS_FINGERPRINT === ''
      ? null
      : normalizeFingerprint(env.PROXMOX_TLS_FINGERPRINT);
  if (fingerprint === null && env.PROXMOX_TLS_FINGERPRINT) {
    throw new ConfigError([
      'PROXMOX_TLS_FINGERPRINT: serve l’impronta SHA-256 (64 cifre esadecimali, con o senza «:»)',
    ]);
  }
  const publicUrl = new URL(env.PUBLIC_URL ?? `http://localhost:${env.PORT}`);
  const dataDir = path.resolve(env.DATA_DIR);
  return {
    env: env.NODE_ENV,
    host: env.HOST,
    port: env.PORT,
    logLevel: env.LOG_LEVEL,
    dataDir,
    databasePath: path.join(dataDir, 'qg.db'),
    trustProxy: env.TRUST_PROXY,
    publicOrigin: publicUrl.origin,
    allowedOrigins: allowedOriginsFor(publicUrl, env.NODE_ENV),
    envPasswordHash: env.QG_PASSWORD_HASH ?? null,
    secretKey: Buffer.from(env.QG_SECRET_KEY, 'base64'),
    https: publicUrl.protocol === 'https:',
    webDistDir: env.WEB_DIST_DIR === '' ? null : path.resolve(env.WEB_DIST_DIR),
    vapidSubject:
      env.VAPID_SUBJECT ??
      (publicUrl.protocol === 'https:' && !LOOPBACK_HOSTS.includes(publicUrl.hostname)
        ? publicUrl.origin
        : 'mailto:qg@example.com'),
    finnhubApiKey: env.FINNHUB_API_KEY ?? null,
    weather: {
      location: env.WEATHER_LOCATION,
      latitude: env.WEATHER_LATITUDE,
      longitude: env.WEATHER_LONGITUDE,
      baseUrl: env.OPEN_METEO_URL,
    },
    proxmox:
      env.PROXMOX_URL && env.PROXMOX_TOKEN_ID && env.PROXMOX_TOKEN_SECRET
        ? {
            url: env.PROXMOX_URL.replace(/\/+$/, ''),
            tokenId: env.PROXMOX_TOKEN_ID,
            tokenSecret: env.PROXMOX_TOKEN_SECRET,
            node: env.PROXMOX_NODE ?? null,
            fingerprint,
          }
        : null,
    navidrome:
      env.NAVIDROME_URL && env.NAVIDROME_USER && env.NAVIDROME_PASSWORD
        ? {
            url: env.NAVIDROME_URL.replace(/\/+$/, ''),
            user: env.NAVIDROME_USER,
            password: env.NAVIDROME_PASSWORD,
          }
        : null,
    school,
    wallet: env.WALLET_API_TOKEN
      ? { url: env.WALLET_API_URL.replace(/\/+$/, ''), token: env.WALLET_API_TOKEN }
      : null,
    workHours:
      env.WORK_HOURS_URL && env.WORK_HOURS_SECRET && env.WORK_HOURS_DOCUMENTS
        ? {
            url: env.WORK_HOURS_URL,
            secret: env.WORK_HOURS_SECRET,
            documents: Object.fromEntries(
              env.WORK_HOURS_DOCUMENTS.split(',').map((pair) => {
                const [year, id] = pair.trim().split('=') as [string, string];
                return [Number(year), id];
              }),
            ),
          }
        : null,
    nextcloud:
      env.NEXTCLOUD_URL && env.NEXTCLOUD_USER && env.NEXTCLOUD_APP_PASSWORD
        ? {
            url: env.NEXTCLOUD_URL.replace(/\/+$/, ''),
            user: env.NEXTCLOUD_USER,
            password: env.NEXTCLOUD_APP_PASSWORD,
          }
        : null,
  };
}

const LOOPBACK_HOSTS = ['localhost', '127.0.0.1', '[::1]'];

/**
 * Origins accepted by the CSRF check. On this computer `localhost`, `127.0.0.1` and `[::1]` are
 * the same site (Docker Desktop links to 127.0.0.1), so a loopback PUBLIC_URL accepts all three.
 * In development the Vite server (port 5173) forwards API calls with its own Origin.
 */
function allowedOriginsFor(publicUrl: URL, nodeEnv: string): string[] {
  const origins = new Set([publicUrl.origin]);
  const loopbackOrigins = (url: URL) =>
    LOOPBACK_HOSTS.map((host) => `${url.protocol}//${host}${url.port ? `:${url.port}` : ''}`);
  if (LOOPBACK_HOSTS.includes(publicUrl.hostname)) {
    for (const origin of loopbackOrigins(publicUrl)) origins.add(origin);
  }
  if (nodeEnv === 'development') {
    for (const origin of loopbackOrigins(new URL('http://localhost:5173'))) origins.add(origin);
  }
  return [...origins];
}

const IPV4 = /^(25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)(\.(25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)){3}$/;

function isIpOrCidr(value: string): boolean {
  const [address, prefix, ...rest] = value.split('/');
  if (address === undefined || rest.length > 0) return false;
  const isV4 = IPV4.test(address);
  const isV6 = !isV4 && address.includes(':') && /^[0-9a-f:.]+$/i.test(address);
  if (!isV4 && !isV6) return false;
  if (prefix === undefined) return true;
  if (!/^\d{1,3}$/.test(prefix)) return false;
  return Number(prefix) <= (isV4 ? 32 : 128);
}
