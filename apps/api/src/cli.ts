/**
 * Maintenance commands, run inside the container:
 *   docker compose exec qg node dist/cli.js <command>
 * or from the repo during development:
 *   pnpm --filter @qg/api exec tsx src/cli.ts <command>
 */
import { ConfigError, loadConfig } from './config/env';
import { openDatabase } from './db/client';
import { getMigrationStatus, runMigrations } from './db/migrate';

const COMMANDS: Record<string, { description: string; run: () => void }> = {
  migrate: {
    description: 'Applica le migrazioni del database in sospeso',
    run() {
      const config = loadConfig();
      const database = openDatabase(config.databasePath);
      try {
        const before = getMigrationStatus(database).applied;
        runMigrations(database);
        const after = getMigrationStatus(database);
        console.log(
          after.applied === before
            ? `Database già aggiornato (${after.applied} migrazioni, ultima: ${after.latest ?? '-'}).`
            : `Applicate ${after.applied - before} migrazioni (ultima: ${after.latest ?? '-'}).`,
        );
      } finally {
        database.close();
      }
    },
  },
};

function printUsage(): void {
  console.log('Uso: cli <comando>\n\nComandi:');
  for (const [name, { description }] of Object.entries(COMMANDS)) {
    console.log(`  ${name.padEnd(16)} ${description}`);
  }
}

const name = process.argv[2];
const command = name ? COMMANDS[name] : undefined;
if (!command) {
  printUsage();
  process.exit(name ? 1 : 0);
}

try {
  command.run();
} catch (error) {
  console.error(error instanceof ConfigError ? error.message : error);
  process.exit(1);
}
