import { eq } from 'drizzle-orm';
import type { z } from 'zod';
import type { DrizzleDb } from '../../db/client';
import { settings } from '../../db/schema';

/**
 * Typed access to the key/value settings table. Every read is validated: a value that no longer
 * matches its schema (e.g. after an upgrade) falls back to the default instead of crashing.
 */
export function getSetting<T>(db: DrizzleDb, key: string, schema: z.ZodType<T>, fallback: T): T {
  const row = db.select().from(settings).where(eq(settings.key, key)).get();
  if (!row) return fallback;
  const parsed = schema.safeParse(row.value);
  return parsed.success ? parsed.data : fallback;
}

export function setSetting(db: DrizzleDb, key: string, value: unknown, now: Date): void {
  db.insert(settings)
    .values({ key, value, updatedAt: now })
    .onConflictDoUpdate({ target: settings.key, set: { value, updatedAt: now } })
    .run();
}
