import compress from '@fastify/compress';
import Fastify, { type FastifyInstance } from 'fastify';
import {
  serializerCompiler,
  validatorCompiler,
  type ZodTypeProvider,
} from 'fastify-type-provider-zod';
import { configureItalianZodMessages } from '@qg/shared';
import type { AppConfig } from './config/env';
import type { DatabaseHandle } from './db/client';
import { systemRoutes } from './modules/system/routes';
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
}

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
        'res.headers["set-cookie"]',
        '*.password',
        '*.passphrase',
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
