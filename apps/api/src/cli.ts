/**
 * Maintenance commands.
 *
 * In the container:   docker compose exec qg node dist/cli.js <command>
 *   (hash-password and generate-secret also work before the first start:
 *    docker compose run --rm qg node dist/cli.js hash-password)
 * During development: pnpm cli <command>   (e.g. pnpm hash-password)
 */
import { randomBytes } from 'node:crypto';
import { PASSWORD_MAX_LENGTH, PASSWORD_MIN_LENGTH } from '@qg/shared';
import { ConfigError, loadConfig } from './config/env';
import { openDatabase, type DatabaseHandle } from './db/client';
import { getMigrationStatus, runMigrations } from './db/migrate';
import { sha256Hex } from './lib/crypto';
import { PromptCancelledError, promptHidden } from './lib/prompt';
import { hashPassword } from './modules/auth/password';
import * as authRepo from './modules/auth/repo';

interface Command {
  description: string;
  run: (args: string[]) => Promise<void> | void;
}

/** Opens the configured database, runs `fn`, always closes it. */
async function withDatabase(fn: (database: DatabaseHandle) => Promise<void> | void) {
  const config = loadConfig();
  const database = openDatabase(config.databasePath);
  try {
    runMigrations(database);
    await fn(database);
  } finally {
    database.close();
  }
}

const MAX_PASSWORD_ATTEMPTS = 3;

/**
 * Asks for a new password twice and validates it. Typing is invisible, so mistakes are common:
 * on a too-short password or a mismatch it explains what happened and asks again.
 */
async function askNewPassword(): Promise<string> {
  console.log('Mentre scrivi la password non vedrai nessun carattere: è normale.');
  for (let attempt = 1; attempt <= MAX_PASSWORD_ATTEMPTS; attempt += 1) {
    const password = await promptHidden(
      `Nuova password (almeno ${PASSWORD_MIN_LENGTH} caratteri): `,
    );
    if (password.length < PASSWORD_MIN_LENGTH || password.length > PASSWORD_MAX_LENGTH) {
      console.log(
        `Hai inserito ${password.length === 0 ? 'nessun carattere' : `${password.length} caratteri`}: ` +
          `ne servono tra ${PASSWORD_MIN_LENGTH} e ${PASSWORD_MAX_LENGTH}. ` +
          'Una frase di più parole è più sicura e più facile da ricordare.\n',
      );
      continue;
    }
    const confirmation = await promptHidden('Ripeti la password: ');
    if (confirmation === password) return password;
    console.log('Le due password non coincidono: ricominciamo.\n');
  }
  throw new CliError(`Nessuna password valida dopo ${MAX_PASSWORD_ATTEMPTS} tentativi.`);
}

class CliError extends Error {}

const COMMANDS: Record<string, Command> = {
  'hash-password': {
    description: 'Genera il valore di QG_PASSWORD_HASH per il file .env',
    async run() {
      const hash = await hashPassword(await askNewPassword());
      console.log(
        '\nCopia questa riga nel file .env (gli apici singoli servono, non toglierli):\n',
      );
      // Single quotes: Docker Compose and Node read the value literally, `$` included.
      console.log(`QG_PASSWORD_HASH='${hash}'\n`);
    },
  },

  'generate-secret': {
    description: 'Genera il valore di QG_SECRET_KEY per il file .env',
    run() {
      console.log('\nCopia questa riga nel file .env e conservane una copia sicura:\n');
      console.log(`QG_SECRET_KEY=${randomBytes(32).toString('base64')}\n`);
      console.log(
        'Attenzione: se la cambi dopo aver attivato la verifica in due passaggi, dovrai ' +
          'disattivarla (comando disable-2fa) e configurarla di nuovo.',
      );
    },
  },

  migrate: {
    description: 'Applica le migrazioni del database in sospeso',
    async run() {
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

  'reset-password': {
    description: 'Imposta una nuova password (oppure --use-env per tornare a QG_PASSWORD_HASH)',
    async run(args) {
      await withDatabase(async ({ db }) => {
        if (args.includes('--use-env')) {
          const envHash = loadConfig().envPasswordHash;
          if (envHash === null) {
            throw new CliError('QG_PASSWORD_HASH non è impostata nel file .env.');
          }
          authRepo.updateAuthState(db, {
            passwordHash: null,
            passwordChangedAt: new Date(),
            passwordFingerprint: sha256Hex(envHash),
          });
        } else {
          const hash = await hashPassword(await askNewPassword());
          authRepo.updateAuthState(db, {
            passwordHash: hash,
            passwordChangedAt: new Date(),
            passwordFingerprint: sha256Hex(hash),
          });
        }
        const revoked = authRepo.deleteSessions(db);
        console.log(`Password aggiornata. Sessioni chiuse: ${revoked}.`);
        console.log('Se il server è in esecuzione, la nuova password vale già da subito.');
      });
    },
  },

  'disable-2fa': {
    description: 'Disattiva la verifica in due passaggi (se hai perso telefono e codici)',
    async run() {
      await withDatabase(({ db }) => {
        authRepo.updateAuthState(db, {
          totpSecretEnc: null,
          totpEnabledAt: null,
          totpLastStep: null,
        });
        authRepo.replaceRecoveryCodes(db, [], new Date());
        const revoked = authRepo.deleteSessions(db);
        console.log(`Verifica in due passaggi disattivata. Sessioni chiuse: ${revoked}.`);
        console.log('Accedi con la sola password e riattivala dalle Impostazioni.');
      });
    },
  },

  'revoke-sessions': {
    description: 'Chiude tutte le sessioni aperte (esci da tutti i dispositivi)',
    async run() {
      await withDatabase(({ db }) => {
        console.log(`Sessioni chiuse: ${authRepo.deleteSessions(db)}.`);
      });
    },
  },
};

function printUsage(): void {
  console.log('Uso: cli <comando>\n\nComandi:');
  for (const [name, { description }] of Object.entries(COMMANDS)) {
    console.log(`  ${name.padEnd(18)} ${description}`);
  }
}

const [name, ...args] = process.argv.slice(2);
const command = name ? COMMANDS[name] : undefined;
if (!command) {
  printUsage();
  process.exit(name ? 1 : 0);
}

try {
  await command.run(args);
} catch (error) {
  if (
    error instanceof ConfigError ||
    error instanceof CliError ||
    error instanceof PromptCancelledError
  ) {
    console.error(error.message);
  } else {
    console.error(error);
  }
  process.exit(1);
}
