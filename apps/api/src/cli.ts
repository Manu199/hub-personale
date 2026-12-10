/**
 * Maintenance commands.
 *
 * In the container:   docker compose exec qg node dist/cli.js <command>
 *   (hash-password and generate-secret also work before the first start:
 *    docker compose run --rm qg node dist/cli.js hash-password)
 * During development: pnpm cli <command>   (e.g. pnpm hash-password)
 */
import { randomBytes } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import type { ReadableStream as WebReadableStream } from 'node:stream/web';
import {
  addDays,
  BACKUP_FOLDER,
  PASSWORD_MAX_LENGTH,
  PASSWORD_MIN_LENGTH,
  sogiAgendaSchema,
} from '@qg/shared';
import { ConfigError, loadConfig } from './config/env';
import { openDatabase, type DatabaseHandle } from './db/client';
import { getMigrationStatus, runMigrations } from './db/migrate';
import { NextcloudClient } from './integrations/nextcloud/client';
import { createSchoolSource } from './integrations/sogi/create-source';
import { assignKeys, parseSogiItem, type ParsedSchoolEvent } from './integrations/sogi/parse';
import { SchoolSourceError } from './integrations/sogi/source';
import { isoInRome, localDateOf } from './lib/time';
import { WINDOW_FUTURE_DAYS, WINDOW_PAST_DAYS } from './modules/school/service';
import { sha256Hex } from './lib/crypto';
import { PromptCancelledError, promptHidden } from './lib/prompt';
import { hashPassword } from './modules/auth/password';
import * as authRepo from './modules/auth/repo';
import { restoreDatabase, RestoreError } from './modules/backup/restore';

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

function nextcloudClient(): NextcloudClient {
  const config = loadConfig();
  if (!config.nextcloud) {
    throw new CliError('Nextcloud non è configurato nel file .env (NEXTCLOUD_URL, …).');
  }
  return new NextcloudClient(config.nextcloud, fetch, Date.now);
}

async function remoteBackups() {
  const { entries } = await nextcloudClient().list(BACKUP_FOLDER);
  return entries
    .filter((entry) => entry.kind === 'file' && entry.name.endsWith('.sqlite.gz'))
    .sort((a, b) => (b.modifiedAt ?? '').localeCompare(a.modifiedAt ?? ''));
}

function formatSize(bytes: number): string {
  return bytes < 1024 * 1024
    ? `${(bytes / 1024).toFixed(0)} KB`
    : `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}

/** Picks the backup to restore and returns a local file. */
async function restoreSource(args: string[]): Promise<string> {
  const config = loadConfig();
  const workDir = path.join(config.dataDir, 'backups');
  const flagIndex = args.indexOf('--nextcloud');
  if (flagIndex !== -1) {
    const wanted = args[flagIndex + 1]?.startsWith('--') ? undefined : args[flagIndex + 1];
    const backups = await remoteBackups();
    const chosen = wanted ? backups.find((entry) => entry.name === wanted) : backups[0];
    if (!chosen) {
      throw new CliError(
        wanted
          ? `Backup «${wanted}» non trovato in ${BACKUP_FOLDER} (vedi: restore --elenco).`
          : `Nessun backup in ${BACKUP_FOLDER} su Nextcloud.`,
      );
    }
    fs.mkdirSync(workDir, { recursive: true });
    const target = path.join(workDir, chosen.name);
    console.log(`Scarico ${chosen.name} (${formatSize(chosen.size)}) da Nextcloud…`);
    const response = await nextcloudClient().download(chosen.path);
    if (!response.ok || !response.body) {
      throw new CliError(`Download non riuscito (HTTP ${String(response.status)}).`);
    }
    await pipeline(
      Readable.fromWeb(response.body as WebReadableStream<Uint8Array>),
      fs.createWriteStream(target),
    );
    return target;
  }
  if (args.includes('--locale')) {
    const local = fs.existsSync(workDir)
      ? fs
          .readdirSync(workDir)
          .filter((name) => /^qg-.*\.sqlite\.gz$/.test(name))
          .sort()
      : [];
    const latest = local.at(-1);
    if (!latest) throw new CliError(`Nessun backup locale in ${workDir}.`);
    return path.join(workDir, latest);
  }
  const file = args.find((arg) => !arg.startsWith('--'));
  if (!file) {
    throw new CliError(
      'Indica cosa ripristinare: un file, --nextcloud [nome] oppure --locale (vedi: restore --elenco).',
    );
  }
  return path.resolve(file);
}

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

  restore: {
    description:
      'Ripristina il database da un backup, a server fermo: <file> | --nextcloud [nome] | --locale | --elenco',
    async run(args) {
      if (args.includes('--elenco')) {
        const backups = await remoteBackups();
        if (backups.length === 0) console.log(`Nessun backup in ${BACKUP_FOLDER}.`);
        for (const entry of backups) {
          console.log(`  ${entry.name.padEnd(48)} ${formatSize(entry.size)}`);
        }
        return;
      }
      const config = loadConfig();
      // While QG runs, SQLite keeps the -shm file next to the database.
      if (fs.existsSync(`${config.databasePath}-shm`) && !args.includes('--forza')) {
        throw new CliError(
          'Sembra che QG sia in esecuzione: fermalo prima (docker compose stop qg) e ripeti il ' +
            'comando con docker compose run --rm qg node dist/cli.js restore …\n' +
            'Se sei sicuro che sia fermo (era andato in crash), aggiungi --forza.',
        );
      }
      const source = await restoreSource(args);
      if (!args.includes('--conferma')) {
        console.log(`\nRipristinerei ${source}`);
        console.log(`al posto di ${config.databasePath} (che verrebbe conservato a parte).`);
        console.log('Tutto quello che hai scritto dopo questo backup andrebbe perso.');
        console.log('Per procedere ripeti il comando aggiungendo --conferma.');
        return;
      }
      try {
        const result = await restoreDatabase(source, config.databasePath);
        console.log(`Database ripristinato da ${path.basename(source)}.`);
        if (result.previousCopy) {
          console.log(`Il database precedente è conservato in ${result.previousCopy}.`);
        }
        console.log(
          'Ora riavvia QG (docker compose start qg): eventuali migrazioni si applicano da sole.',
        );
      } catch (error) {
        if (error instanceof RestoreError) throw new CliError(error.message);
        throw error;
      }
    },
  },

  'school:prova': {
    description:
      'Legge l’agenda del registro scolastico (SOGI_*) e mostra cosa importerebbe, senza salvare',
    async run() {
      const config = loadConfig();
      const source = createSchoolSource(config.school, fetch);
      if (!source) throw new CliError('Il registro non è configurato: manca SOGI_SOURCE nel .env.');
      const today = localDateOf(Date.now());
      const from = addDays(today, -WINDOW_PAST_DAYS);
      const to = addDays(today, WINDOW_FUTURE_DAYS);
      console.log(`Leggo l’agenda dal ${from} al ${to} (sorgente: ${source.kind})…`);
      let answer: unknown;
      try {
        answer = await source.fetchRange(from, to);
      } catch (error) {
        if (error instanceof SchoolSourceError) throw new CliError(error.message);
        throw error;
      }
      const items = sogiAgendaSchema.safeParse(answer);
      if (!items.success) throw new CliError('La risposta del registro non è un elenco di eventi.');
      const parsed: ParsedSchoolEvent[] = [];
      const problems: string[] = [];
      items.data.forEach((item, index) => {
        const outcome = parseSogiItem(item, index + 1);
        if (outcome.ok) parsed.push(outcome.event);
        else problems.push(outcome.problem);
      });
      const { events, duplicates } = assignKeys(parsed);
      console.log(
        `Ricevuti ${String(items.data.length)} elementi: ${String(events.length)} eventi, ` +
          `${String(duplicates)} doppioni, ${String(problems.length)} scartati.`,
      );
      for (const event of [...events].sort((a, b) => a.spanStart - b.spanStart).slice(0, 20)) {
        const when = event.allDay
          ? `${event.startDate ?? ''} (tutto il giorno)`
          : isoInRome(event.startAt ?? 0)
              .slice(0, 16)
              .replace('T', ' ');
        console.log(`  ${when}  ${event.kind.padEnd(12)} ${event.subject ?? '-'} · ${event.title}`);
      }
      if (events.length > 20) console.log(`  … e altri ${String(events.length - 20)}.`);
      for (const problem of problems.slice(0, 10)) console.log(`  Scartato: ${problem}`);
      console.log('\nNessun dato salvato: è solo una prova.');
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
