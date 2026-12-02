import { z } from 'zod';

/** Upload chunks are 10 MiB: Nextcloud's chunked upload v2 wants 5 MB to 5 GB (but the last). */
export const UPLOAD_CHUNK_SIZE = 10 * 1024 * 1024;
/** Nextcloud numbers chunks 1 to 10000. */
export const UPLOAD_MAX_CHUNKS = 10_000;
export const UPLOAD_MAX_SIZE = UPLOAD_CHUNK_SIZE * UPLOAD_MAX_CHUNKS;
export const DRIVE_PATH_MAX = 1024;
export const DRIVE_NAME_MAX = 250;

/** Characters Nextcloud refuses in names (and control characters). */
const FORBIDDEN_NAME = /[\\/:*?"<>|\p{Cc}]/u;

/** A file or folder name: no slashes, not "." or "..", no trailing spaces or dots. */
export function isValidName(name: string): boolean {
  return (
    name.length > 0 &&
    name.length <= DRIVE_NAME_MAX &&
    name !== '.' &&
    name !== '..' &&
    !FORBIDDEN_NAME.test(name) &&
    name.trim() === name &&
    !name.endsWith('.')
  );
}

/**
 * Normalises a path inside the user's Nextcloud files ("/Scuola/appunti.pdf"): leading slash,
 * no trailing slash, no empty, "." or ".." segments. Returns null if it is not acceptable.
 */
export function normalizeDrivePath(value: string): string | null {
  if (value.length > DRIVE_PATH_MAX || !value.startsWith('/')) return null;
  const segments = value.split('/').filter((segment) => segment !== '');
  if (
    !segments.every(
      (segment) => segment !== '.' && segment !== '..' && !/[\\\p{Cc}]/u.test(segment),
    )
  ) {
    return null;
  }
  return `/${segments.join('/')}`;
}

export const drivePathSchema = z.string().transform((value, ctx) => {
  const normalized = normalizeDrivePath(value);
  if (normalized === null) {
    ctx.addIssue({ code: 'custom', message: 'Percorso non valido.' });
    return z.NEVER;
  }
  return normalized;
});

export const driveNameSchema = z.string().trim().refine(isValidName, {
  error: 'Nome non valido: niente / \\ : * ? " < > | e non può finire con un punto.',
});

export function parentOf(path: string): string {
  const index = path.lastIndexOf('/');
  return index <= 0 ? '/' : path.slice(0, index);
}

export function baseName(path: string): string {
  return path.slice(path.lastIndexOf('/') + 1);
}

export function joinPath(folder: string, name: string): string {
  return folder === '/' ? `/${name}` : `${folder}/${name}`;
}

// --- Listing --------------------------------------------------------------------------------

export const driveEntrySchema = z.object({
  path: z.string(),
  name: z.string(),
  kind: z.enum(['folder', 'file']),
  /** Bytes (folders: total size of the content, when Nextcloud knows it). */
  size: z.number().nonnegative(),
  mime: z.string(),
  modifiedAt: z.iso.datetime().nullable(),
  etag: z.string(),
  fileId: z.number().int().nullable(),
  hasPreview: z.boolean(),
});
export type DriveEntry = z.infer<typeof driveEntrySchema>;

export const driveListSchema = z.object({
  folder: driveEntrySchema,
  entries: z.array(driveEntrySchema),
});
export type DriveList = z.infer<typeof driveListSchema>;

export const drivePathQuerySchema = z.object({ path: drivePathSchema.default('/') });

export const driveStatusSchema = z.object({
  configured: z.boolean(),
  online: z.boolean(),
  /** Last failure, in Italian, while offline. */
  error: z.string().nullable(),
  checkedAt: z.iso.datetime().nullable(),
  quota: z.object({ used: z.number(), available: z.number().nullable() }).nullable(),
});
export type DriveStatus = z.infer<typeof driveStatusSchema>;

export const createFolderSchema = z.object({ parent: drivePathSchema, name: driveNameSchema });
export const moveSchema = z.object({
  from: drivePathSchema,
  /** Destination folder. */
  toFolder: drivePathSchema,
  /** New name (defaults to the current one): renaming is a move within the same folder. */
  name: driveNameSchema.optional(),
});
export type MoveInput = z.input<typeof moveSchema>;

// --- Uploads --------------------------------------------------------------------------------

export const UPLOAD_STATUSES = ['active', 'done', 'aborted', 'failed'] as const;

export const uploadCreateSchema = z.object({
  folder: drivePathSchema,
  fileName: driveNameSchema,
  size: z.number().int().nonnegative().max(UPLOAD_MAX_SIZE, { error: 'File troppo grande.' }),
  /** File.lastModified (ms): kept as the file's modification time on Nextcloud. */
  lastModified: z.number().int().nonnegative(),
  /** name + size + lastModified: lets a reloaded page resume the same upload. */
  fingerprint: z.string().min(1).max(600),
  /** Diary attachment: the entry it belongs to (the destination is then chosen by the server). */
  entryUid: z.uuid().optional(),
});
export type UploadCreate = z.input<typeof uploadCreateSchema>;

export const uploadSchema = z.object({
  id: z.uuid(),
  destPath: z.string(),
  fileName: z.string(),
  size: z.number(),
  chunkSize: z.number().int(),
  chunkCount: z.number().int(),
  /** Chunk numbers (1-based) already stored on Nextcloud. */
  received: z.array(z.number().int()),
  status: z.enum(UPLOAD_STATUSES),
  error: z.string().nullable(),
  expiresAt: z.iso.datetime(),
});
export type Upload = z.infer<typeof uploadSchema>;

export const uploadChunkParamsSchema = z.object({
  id: z.uuid(),
  n: z.coerce.number().int().min(1).max(UPLOAD_MAX_CHUNKS),
});

// --- Sharing --------------------------------------------------------------------------------

export const shareInputSchema = z.object({
  path: drivePathSchema,
  /** Optional expiry date (YYYY-MM-DD), inclusive. */
  expiresOn: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .nullable(),
  password: z.string().min(10, { error: 'Almeno 10 caratteri.' }).max(200).nullable(),
});
export type ShareInput = z.input<typeof shareInputSchema>;

export const shareSchema = z.object({
  id: z.string(),
  url: z.url(),
  expiresOn: z.string().nullable(),
  hasPassword: z.boolean(),
});
export type Share = z.infer<typeof shareSchema>;
export const shareListSchema = z.object({ shares: z.array(shareSchema) });

// --- Quick folders --------------------------------------------------------------------------

/** Input: the path is validated and normalised. */
export const quickFolderInputSchema = z.object({
  label: z.string().trim().min(1).max(40),
  path: drivePathSchema,
});
export const quickFoldersInputSchema = z.object({
  folders: z.array(quickFolderInputSchema).max(12),
});

/** Output (and stored value): plain strings, already normalised. */
export const quickFolderSchema = z.object({ label: z.string(), path: z.string() });
export type QuickFolder = z.infer<typeof quickFolderSchema>;
export const quickFoldersSchema = z.object({ folders: z.array(quickFolderSchema) });

// --- Diary attachments ----------------------------------------------------------------------

export const attachmentSchema = z.object({
  id: z.number().int(),
  fileName: z.string(),
  mime: z.string(),
  size: z.number(),
  /** Stored encrypted on Nextcloud (private entries). */
  encrypted: z.boolean(),
  createdAt: z.iso.datetime(),
});
export type Attachment = z.infer<typeof attachmentSchema>;
export const attachmentListSchema = z.object({ attachments: z.array(attachmentSchema) });
