import { readFile, stat } from 'node:fs/promises';
import { parseLenientJson } from './parse';

/**
 * Where the school register agenda comes from. The sync service only sees this interface:
 * `FileAgendaSource` (a local JSON file, for tests and the preview) or `HttpAgendaSource` (the
 * real register, with the owner's account).
 */
export interface SchoolAgendaSource {
  readonly kind: 'file' | 'http';
  /**
   * Identifies the credentials in use (a hash, never the credentials), null without login. A
   * refused login suspends the automatic sync until this changes or the owner syncs by hand.
   */
  readonly credentialsId: string | null;
  /**
   * The agenda between two Italian dates ("YYYY-MM-DD", `to` exclusive), as the register
   * answers it (validated by the caller). A source may return more than the range: items
   * outside it are imported, but only events inside it can be marked as removed.
   */
  fetchRange(from: string, to: string): Promise<unknown>;
}

/** The register could not be read: the message is shown to the owner as it is (Italian). */
export class SchoolSourceError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'SchoolSourceError';
  }
}

/**
 * The register refused the credentials. Never retried automatically: every refused login uses
 * up one of the account's attempts before the register locks it.
 */
export class SchoolLoginError extends SchoolSourceError {
  constructor(
    message: string,
    /** Attempts left before the lock, when the register says so. */
    readonly attemptsLeft: number | null,
  ) {
    super(message);
    this.name = 'SchoolLoginError';
  }
}

/** Larger files are refused: a real agenda is a few kilobytes. */
const MAX_FILE_BYTES = 5 * 1024 * 1024;

/**
 * Reads the agenda from a JSON file (SOGI_FILE): the whole file is the answer, whatever the
 * range. Read again at every sync, so replacing the file and syncing imports the new content.
 */
export class FileAgendaSource implements SchoolAgendaSource {
  readonly kind = 'file' as const;
  readonly credentialsId = null;

  constructor(private readonly path: string) {}

  async fetchRange(): Promise<unknown> {
    let text: string;
    try {
      const info = await stat(this.path);
      if (!info.isFile()) throw new SchoolSourceError('SOGI_FILE non indica un file.');
      if (info.size > MAX_FILE_BYTES) {
        throw new SchoolSourceError('Il file del registro è troppo grande (massimo 5 MB).');
      }
      text = await readFile(this.path, 'utf8');
    } catch (error) {
      if (error instanceof SchoolSourceError) throw error;
      const code = (error as NodeJS.ErrnoException).code;
      throw new SchoolSourceError(
        code === 'ENOENT'
          ? 'Il file del registro (SOGI_FILE) non esiste.'
          : 'Impossibile leggere il file del registro (SOGI_FILE).',
      );
    }
    try {
      return parseLenientJson(text);
    } catch {
      throw new SchoolSourceError('Il file del registro non contiene JSON valido.');
    }
  }
}
