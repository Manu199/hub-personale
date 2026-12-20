import { buildApp } from './app';
import { ConfigError, loadConfig } from './config/env';
import { openDatabase } from './db/client';
import { runMigrations } from './db/migrate';

const SHUTDOWN_TIMEOUT_MS = 10_000;

async function main(): Promise<void> {
  const config = loadConfig();
  const database = openDatabase(config.databasePath);
  runMigrations(database);

  const app = await buildApp({ config, database });

  let shuttingDown = false;
  const shutdown = async (signal: string) => {
    if (shuttingDown) return;
    shuttingDown = true;
    app.log.info({ signal }, 'shutting down');
    // Never hang forever: Docker sends SIGKILL after its own grace period anyway.
    const timer = setTimeout(() => {
      app.log.error('graceful shutdown timed out, forcing exit');
      process.exit(1);
    }, SHUTDOWN_TIMEOUT_MS);
    timer.unref();
    try {
      await app.close();
      database.close();
      process.exit(0);
    } catch (error) {
      app.log.error({ err: error }, 'error during shutdown');
      process.exit(1);
    }
  };
  process.once('SIGTERM', () => void shutdown('SIGTERM'));
  process.once('SIGINT', () => void shutdown('SIGINT'));

  await app.listen({ host: config.host, port: config.port });

  const { setupCode } = app.qg.auth;
  if (setupCode !== null) {
    // Not through the logger: it must show whatever LOG_LEVEL is, and be easy to copy.
    process.stdout.write(
      `\nPrimo avvio: apri QG nel browser e crea il tuo account.\n` +
        `Codice di configurazione: ${setupCode}\n`,
    );
  }
}

main().catch((error: unknown) => {
  if (error instanceof ConfigError) {
    console.error(error.message);
  } else {
    console.error('Avvio fallito:', error);
  }
  process.exit(1);
});
