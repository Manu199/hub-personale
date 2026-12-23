import { createReadStream } from 'node:fs';
import { Readable } from 'node:stream';
import { and, asc, eq, gt, lt } from 'drizzle-orm';
import { z } from 'zod';
import {
  BOOKS_FOLDER,
  joinPath,
  parentOf,
  type Book,
  type BookBookmark,
  type BookBookmarkInput,
  type BookDetail,
  type BookProgress,
  type DriveEntry,
} from '@qg/shared';
import type { DatabaseHandle } from '../../db/client';
import { bookBookmarks, bookProgress } from '../../db/schema';
import { AppError } from '../../lib/errors';
import type { PdfDownloader } from '../../integrations/web/pdf-download';
import { nextFreeName, type DriveService } from '../drive/service';
import { getSetting, setSetting } from '../settings/repo';

/** Every folder is one request to Nextcloud: enough for authors and series, not for a whole disk. */
const MAX_FOLDERS = 60;

/** When the book was taken off the Home (epoch ms): only what is read later comes back. */
const RESUME_HIDDEN_KEY = 'books.resumeHiddenAt';

type PdfEntry = DriveEntry & { fileId: number };

function isPdf(entry: DriveEntry): entry is PdfEntry {
  return entry.kind === 'file' && entry.fileId !== null && /\.pdf$/i.test(entry.name);
}

const titleOf = (name: string) => name.replace(/\.pdf$/i, '').replace(/_/g, ' ');

/** PDFs of the Nextcloud «Libri» folder, with the page reached and the bookmarks kept in QG. */
export class BookService {
  constructor(
    private readonly deps: {
      database: DatabaseHandle;
      drive: DriveService;
      downloader: PdfDownloader;
      now: () => number;
    },
  ) {}

  private get db() {
    return this.deps.database.db;
  }

  private async files(): Promise<PdfEntry[]> {
    const { client } = this.deps.drive;
    const found: PdfEntry[] = [];
    let folders = [BOOKS_FOLDER];
    let visited = 0;
    while (folders.length > 0 && visited < MAX_FOLDERS) {
      const level = folders.slice(0, MAX_FOLDERS - visited);
      visited += level.length;
      const lists = await Promise.all(
        level.map(async (folder) => {
          try {
            return (await client.list(folder)).entries;
          } catch (error) {
            // «Libri» is created by the first upload: until then there are simply no books.
            if (error instanceof AppError && error.statusCode === 404) return [];
            throw error;
          }
        }),
      );
      const entries = lists.flat();
      found.push(...entries.filter(isPdf));
      folders = entries.filter((entry) => entry.kind === 'folder').map((entry) => entry.path);
    }
    for (const file of found) this.deps.drive.remember(file);
    return found;
  }

  private toBook(file: PdfEntry, progress: typeof bookProgress.$inferSelect | undefined): Book {
    const folder = parentOf(file.path).slice(BOOKS_FOLDER.length + 1);
    return {
      id: file.fileId,
      title: titleOf(file.name),
      folder: folder === '' ? null : folder,
      path: file.path,
      size: file.size,
      version: file.etag,
      page: progress?.page ?? null,
      pages: progress?.pages ?? null,
      lastReadAt: progress?.lastReadAt.toISOString() ?? null,
    };
  }

  async list(): Promise<Book[]> {
    const progress = new Map(
      this.db
        .select()
        .from(bookProgress)
        .all()
        .map((row) => [row.fileId, row]),
    );
    const collator = new Intl.Collator('it', { numeric: true, sensitivity: 'base' });
    return (await this.files())
      .map((file) => this.toBook(file, progress.get(file.fileId)))
      .sort(
        (a, b) =>
          (b.lastReadAt ?? '').localeCompare(a.lastReadAt ?? '') ||
          collator.compare(a.title, b.title),
      );
  }

  /** Downloads the PDF behind a link into «Libri»; gives back the title it has on the shelf. */
  async addFromLink(url: string): Promise<string> {
    const { client } = this.deps.drive;
    await client.ensureFolder(BOOKS_FOLDER);
    return this.deps.downloader.download(url, async ({ file, name, size }) => {
      const names = new Set(
        (await client.list(BOOKS_FOLDER)).entries.map((entry) => entry.name.toLowerCase()),
      );
      const free = nextFreeName(name, (candidate) => names.has(candidate.toLowerCase()));
      const stream = Readable.toWeb(createReadStream(file)) as ReadableStream<Uint8Array>;
      await client.put(joinPath(BOOKS_FOLDER, free), { stream, length: size }, 'application/pdf');
      return titleOf(free);
    });
  }

  /** The last book read and not finished, for the Home. */
  async current(): Promise<Book | null> {
    const hiddenAt = getSetting(this.db, RESUME_HIDDEN_KEY, z.number(), 0);
    // Asked at every opening of the Home: without a started book Nextcloud is left alone.
    const started = this.db
      .select({ id: bookProgress.fileId })
      .from(bookProgress)
      .where(
        and(
          lt(bookProgress.page, bookProgress.pages),
          gt(bookProgress.lastReadAt, new Date(hiddenAt)),
        ),
      )
      .limit(1)
      .get();
    if (!started) return null;
    return (
      (await this.list()).find(
        ({ page, pages, lastReadAt }) =>
          page !== null &&
          pages !== null &&
          page < pages &&
          Date.parse(lastReadAt ?? '') > hiddenAt,
      ) ?? null
    );
  }

  /** Takes the book off the Home until one is opened again; the page reached stays. */
  hideCurrent(): void {
    const now = this.deps.now();
    setSetting(this.db, RESUME_HIDDEN_KEY, now, new Date(now));
  }

  async detail(id: number): Promise<BookDetail> {
    // Opened from the shelf or the Home, which have just listed the books: no need to ask again.
    const file = this.deps.drive.recall((entry) => entry.fileId === id);
    const book =
      file && isPdf(file)
        ? this.toBook(
            file,
            this.db.select().from(bookProgress).where(eq(bookProgress.fileId, id)).get(),
          )
        : (await this.list()).find((item) => item.id === id);
    if (!book) throw new AppError(404, 'NOT_FOUND', 'Libro non trovato nella cartella Libri.');
    return { ...book, bookmarks: this.bookmarks(id) };
  }

  /** Called at every page turn: no request to Nextcloud. */
  saveProgress(id: number, { page, pages }: BookProgress): void {
    const values = { page, pages, lastReadAt: new Date(this.deps.now()) };
    this.db
      .insert(bookProgress)
      .values({ fileId: id, ...values })
      .onConflictDoUpdate({ target: bookProgress.fileId, set: values })
      .run();
  }

  bookmarks(id: number): BookBookmark[] {
    return this.db
      .select({ id: bookBookmarks.id, page: bookBookmarks.page, note: bookBookmarks.note })
      .from(bookBookmarks)
      .where(eq(bookBookmarks.fileId, id))
      .orderBy(asc(bookBookmarks.page))
      .all();
  }

  /** One bookmark per page: marking it again replaces the note. */
  addBookmark(id: number, { page, note }: BookBookmarkInput): BookBookmark[] {
    const here = and(eq(bookBookmarks.fileId, id), eq(bookBookmarks.page, page));
    this.db.transaction((tx) => {
      tx.delete(bookBookmarks).where(here).run();
      tx.insert(bookBookmarks)
        .values({
          fileId: id,
          page,
          note: note === '' ? null : note,
          createdAt: new Date(this.deps.now()),
        })
        .run();
    });
    return this.bookmarks(id);
  }

  deleteBookmark(id: number, bookmarkId: number): BookBookmark[] {
    this.db
      .delete(bookBookmarks)
      .where(and(eq(bookBookmarks.fileId, id), eq(bookBookmarks.id, bookmarkId)))
      .run();
    return this.bookmarks(id);
  }
}
