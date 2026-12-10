import { readFile, stat } from 'node:fs/promises';

/**
 * Where the school register agenda comes from. The sync service only sees this interface, so
 * the real connection to SOGI can be added later without touching the rest of the module.
 *
 * Until the owner provides an allowed way to read the register (an iCal export, or the agenda
 * request with its authentication), the only source is a local JSON file in the agenda format.
 */
export interface SchoolAgendaSource {
  readonly kind: 'file';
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

/** Larger files are refused: a real agenda is a few kilobytes. */
const MAX_FILE_BYTES = 5 * 1024 * 1024;

/**
 * Reads the agenda from a JSON file (SOGI_FILE): the whole file is the answer, whatever the
 * range. Read again at every sync, so replacing the file and syncing imports the new content.
 */
export class FileAgendaSource implements SchoolAgendaSource {
  readonly kind = 'file' as const;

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
      return JSON.parse(text.replace(/^\uFEFF/, '')) as unknown;
    } catch {
      throw new SchoolSourceError('Il file del registro non contiene JSON valido.');
    }
  }
}
