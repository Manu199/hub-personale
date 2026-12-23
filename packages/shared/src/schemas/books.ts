import { z } from 'zod';
import { bookmarkUrlSchema } from './bookmarks';

/** Nextcloud folder with the PDFs of the «Libri» page (subfolders too). */
export const BOOKS_FOLDER = '/Libri';
export const BOOK_NOTE_MAX = 200;

export const bookSchema = z.object({
  /** Nextcloud file id: it survives renames and moves, so the reading position does too. */
  id: z.number().int(),
  title: z.string(),
  /** Subfolder of «Libri» it is in, if any. */
  folder: z.string().nullable(),
  path: z.string(),
  size: z.number(),
  /** Changes when the content of the file does. */
  version: z.string(),
  /** Page reached (1-based) and total; null until the first reading. */
  page: z.number().int().nullable(),
  pages: z.number().int().nullable(),
  lastReadAt: z.iso.datetime().nullable(),
});
export type Book = z.infer<typeof bookSchema>;
/** Last read first, then the ones never opened by title. */
export const bookListSchema = z.object({ books: z.array(bookSchema) });
/** The last book read and not finished. */
export const currentBookSchema = z.object({ book: bookSchema.nullable() });

/** Direct link to a PDF to add to «Libri». */
export const bookLinkInputSchema = z.object({ url: bookmarkUrlSchema });
export const bookLinkSchema = z.object({ title: z.string() });

export const bookBookmarkSchema = z.object({
  id: z.number().int(),
  page: z.number().int(),
  note: z.string().nullable(),
});
export type BookBookmark = z.infer<typeof bookBookmarkSchema>;

export const bookDetailSchema = bookSchema.extend({ bookmarks: z.array(bookBookmarkSchema) });
export type BookDetail = z.infer<typeof bookDetailSchema>;

const pageNumber = z.number().int().min(1).max(100_000);
export const bookProgressSchema = z
  .object({ page: pageNumber, pages: pageNumber })
  .refine((value) => value.page <= value.pages, { error: 'Pagina oltre la fine del libro.' });
export type BookProgress = z.infer<typeof bookProgressSchema>;

export const bookBookmarkInputSchema = z.object({
  page: pageNumber,
  note: z.string().trim().max(BOOK_NOTE_MAX).nullable(),
});
export type BookBookmarkInput = z.infer<typeof bookBookmarkInputSchema>;
export const bookBookmarksSchema = z.object({ bookmarks: z.array(bookBookmarkSchema) });
