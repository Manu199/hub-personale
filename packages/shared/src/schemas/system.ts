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
