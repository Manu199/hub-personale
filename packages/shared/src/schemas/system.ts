import { z } from 'zod';

/** Public liveness probe used by the Docker healthcheck: deliberately reveals nothing else. */
export const healthSchema = z.object({
  status: z.literal('ok'),
});
export type Health = z.infer<typeof healthSchema>;

/** Detailed system status shown on the "Stato del sistema" page. */
export const systemStatusSchema = z.object({
  app: z.object({
    name: z.string(),
    version: z.string(),
    environment: z.enum(['development', 'production', 'test']),
    nodeVersion: z.string(),
    startedAt: z.iso.datetime(),
    uptimeSeconds: z.number().int().nonnegative(),
  }),
  database: z.object({
    ok: z.boolean(),
    sqliteVersion: z.string(),
    journalMode: z.string(),
    sizeBytes: z.number().int().nonnegative(),
    migrations: z.object({
      applied: z.number().int().nonnegative(),
      latest: z.string().nullable(),
    }),
  }),
  time: z.object({
    now: z.iso.datetime(),
    timezone: z.string(),
  }),
});
export type SystemStatus = z.infer<typeof systemStatusSchema>;

// --- Backups --------------------------------------------------------------------------------

export const BACKUP_KINDS = ['daily', 'weekly', 'manual'] as const;
export type BackupKind = (typeof BACKUP_KINDS)[number];
export const BACKUP_KIND_LABELS: Record<BackupKind, string> = {
  daily: 'Giornaliero',
  weekly: 'Settimanale',
  manual: 'Manuale',
};
/** How many backups of each kind stay on Nextcloud. */
export const BACKUP_RETENTION: Record<BackupKind, number> = { daily: 7, weekly: 4, manual: 5 };
/** Nextcloud folder of the backups. */
export const BACKUP_FOLDER = '/QG/Backup';

export const backupSchema = z.object({
  id: z.number().int(),
  kind: z.enum(BACKUP_KINDS),
  status: z.enum(['running', 'ok', 'failed']),
  startedAt: z.iso.datetime(),
  finishedAt: z.iso.datetime().nullable(),
  /** File name in BACKUP_FOLDER. */
  fileName: z.string().nullable(),
  /** Compressed size in bytes. */
  sizeBytes: z.number().int().nullable(),
  error: z.string().nullable(),
});
export type Backup = z.infer<typeof backupSchema>;

export const backupListSchema = z.object({
  /** Nextcloud is configured: without it there is nowhere to upload. */
  configured: z.boolean(),
  folder: z.string(),
  /** Next nightly run (03:30 Italian time). */
  nextRunAt: z.iso.datetime(),
  backups: z.array(backupSchema),
});
export type BackupList = z.infer<typeof backupListSchema>;
