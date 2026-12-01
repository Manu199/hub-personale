import compress from '@fastify/compress';
import cookie from '@fastify/cookie';
import rateLimit from '@fastify/rate-limit';
import Fastify, { type FastifyInstance } from 'fastify';
import {
  serializerCompiler,
  validatorCompiler,
  type ZodTypeProvider,
} from 'fastify-type-provider-zod';
import { configureItalianZodMessages } from '@qg/shared';
import type { AppConfig } from './config/env';
import type { DatabaseHandle } from './db/client';
import { AppError } from './lib/errors';
import { authRoutes } from './modules/auth/routes';
import { AuthService } from './modules/auth/service';
import { CategoryService } from './modules/diary/categories';
import { EntryService } from './modules/diary/entries';
import { diaryRoutes } from './modules/diary/routes';
import { DiaryTransfer } from './modules/diary/transfer';
import { VaultService } from './modules/diary/vault';
import { systemRoutes } from './modules/system/routes';
import { registerAuthGuard } from './plugins/auth-guard';
import { registerCsrfProtection } from './plugins/csrf';
import { registerErrorHandling } from './plugins/errors';
import { registerSecurityHeaders } from './plugins/security';
import { registerSpa } from './plugins/spa';
import packageJson from '../package.json' with { type: 'json' };

export interface BuildAppOptions {
  config: AppConfig;
  database: DatabaseHandle;
  startedAt?: Date;
  version?: string;
  migrationsDir?: string;
  /** Clock override for tests (ms since epoch). */
  now?: () => number;
  /** Login slowdown under a distributed attack; tests set 0. */
  globalBrakeDelayMs?: number;
}

const CLEANUP_INTERVAL_MS = 60 * 60 * 1000;

/**
 * Builds the Fastify instance without listening, so tests can drive it with `app.inject()`.
 * The caller owns the database: opening, migrating and closing it happen outside.
 */
export async function buildApp(options: BuildAppOptions): Promise<FastifyInstance> {
  const { config, database } = options;
  configureItalianZodMessages();

  const app = Fastify({
    logger: buildLoggerOptions(config),
    trustProxy: config.trustProxy === false ? false : config.trustProxy.join(','),
    // JSON bodies are small; file uploads (Phase 4) get their own streaming route and limit.
    bodyLimit: 1024 * 1024,
    // During a graceful shutdown, new requests get 503 while in-flight ones complete.
    return503OnClosing: true,
  }).withTypeProvider<ZodTypeProvider>();

  app.setValidatorCompiler(validatorCompiler);
  app.setSerializerCompiler(serializerCompiler);

  registerErrorHandling(app);
  await registerSecurityHeaders(app, config);
  await app.register(compress, { global: true, threshold: 1024 });
  await app.register(cookie);
  // Coarse per-IP limit for everything; credential routes add a stricter one of their own.
  await app.register(rateLimit, {
    global: true,
    max: 600,
    timeWindow: '1 minute',
    keyGenerator: (request) => request.ip,
    errorResponseBuilder: (_request, context) =>
      new AppError(
        429,
        'RATE_LIMITED',
        `Troppe richieste. Riprova tra ${context.after}.`,
        Math.ceil(context.ttl / 1000),
      ),
  });

  const auth = new AuthService({
    db: database.db,
    config,
    log: app.log,
    now: options.now ?? Date.now,
    ...(options.globalBrakeDelayMs === undefined
      ? {}
      : { globalBrakeDelayMs: options.globalBrakeDelayMs }),
  });
  auth.initialize();

  const now = options.now ?? Date.now;
  const categories = new CategoryService(database, now);
  const vault = new VaultService({ db: database.db, now });
  const entries = new EntryService(database, vault, categories, now);
  const transfer = new DiaryTransfer(entries, categories, vault, now);

  /** Hourly housekeeping: expired sessions and lockouts, idle vault keys, the 30-day trash. */
  const cleanup = () => {
    auth.cleanup();
    vault.cleanup();
    entries.purgeExpiredTrash();
  };
  cleanup();
  let cleanupTimer: NodeJS.Timeout | undefined;
  app.addHook('onReady', async () => {
    cleanupTimer = setInterval(() => {
      try {
        cleanup();
      } catch (error) {
        app.log.error({ err: error }, 'periodic cleanup failed');
      }
    }, CLEANUP_INTERVAL_MS);
    cleanupTimer.unref();
  });
  app.addHook('onClose', async () => {
    clearInterval(cleanupTimer);
  });

  registerCsrfProtection(app, config);
  registerAuthGuard(app, config, auth);

  await app.register(authRoutes, { prefix: '/api/auth', config, auth });
  await app.register(diaryRoutes, { prefix: '/api/diary', categories, entries, vault, transfer });
  await app.register(systemRoutes, {
    prefix: '/api',
    config,
    database,
    version: options.version ?? packageJson.version,
    startedAt: options.startedAt ?? new Date(),
    ...(options.migrationsDir ? { migrationsDir: options.migrationsDir } : {}),
  });

  await registerSpa(app, config.webDistDir);
  return app;
}

function buildLoggerOptions(config: AppConfig) {
  if (config.env === 'test') return false;
  return {
    level: config.logLevel,
    // Never log credentials, even at debug level.
    redact: {
      paths: [
        'req.headers.cookie',
        'req.headers.authorization',
        'req.headers["x-forwarded-for"]',
        'res.headers["set-cookie"]',
        '*.password',
        '*.passphrase',
        '*.currentPassword',
        '*.newPassword',
        '*.recoveryCode',
      ],
      censor: '[redacted]',
    },
    ...(config.env === 'development'
      ? {
          transport: {
            target: 'pino-pretty',
            options: { translateTime: 'HH:MM:ss', ignore: 'pid,hostname' },
          },
        }
      : {}),
  };
}
