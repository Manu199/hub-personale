import type { FastifyBaseLogger } from 'fastify';
import { z } from 'zod';
import {
  addDays,
  schoolSyncResultSchema,
  sogiAgendaSchema,
  type SchoolEvent,
  type SchoolSyncResult,
  type SchoolSyncState,
} from '@qg/shared';
import type { DatabaseHandle } from '../../db/client';
import { assignKeys, parseSogiItem, type ParsedSchoolEvent } from '../../integrations/sogi/parse';
import {
  SchoolLoginError,
  SchoolSourceError,
  type SchoolAgendaSource,
} from '../../integrations/sogi/source';
import { AppError } from '../../lib/errors';
import { fromRomeWallTime, localDateOf } from '../../lib/time';
import { getSetting, setSetting } from '../settings/repo';
import { SchoolRepo, type SchoolEventRow } from './repo';

const STATE_KEY = 'school.sync';
/** Events gone from the register are kept (hidden) this long, then deleted. */
export const REMOVED_RETENTION_MS = 30 * 24 * 60 * 60_000;
/** Dates asked to the register at every sync: a month back, half a year ahead. */
export const WINDOW_PAST_DAYS = 30;
export const WINDOW_FUTURE_DAYS = 180;
const MAX_WARNINGS = 5;

const savedStateSchema = z.object({
  lastAttemptAt: z.number().nullable(),
  lastSuccessAt: z.number().nullable(),
  lastError: z.string().nullable(),
  lastResult: schoolSyncResultSchema.nullable(),
  window: z.object({ from: z.string(), to: z.string() }).nullable(),
  /** credentialsId of a refused login: the automatic sync waits while they are the same. */
  blockedCredentials: z.string().nullable().default(null),
  attemptsLeft: z.number().int().nullable().default(null),
});
type SavedState = z.infer<typeof savedStateSchema>;
const EMPTY_STATE: SavedState = {
  lastAttemptAt: null,
  lastSuccessAt: null,
  lastError: null,
  lastResult: null,
  window: null,
  blockedCredentials: null,
  attemptsLeft: null,
};

export interface SchoolDeps {
  database: DatabaseHandle;
  /** null = not configured (SOGI_SOURCE unset). */
  source: SchoolAgendaSource | null;
  log: FastifyBaseLogger;
  now: () => number;
}

const iso = (ms: number | null) => (ms === null ? null : new Date(ms).toISOString());

function toEvent(row: SchoolEventRow): SchoolEvent {
  return {
    id: row.id,
    title: row.title,
    subject: row.subject,
    kind: row.kind,
    description: row.description,
    allDay: row.allDay,
    start: row.allDay ? (row.startDate ?? '') : new Date(row.startAt ?? 0).toISOString(),
    end: row.allDay ? (row.endDate ?? '') : new Date(row.endAt ?? 0).toISOString(),
    sourceColor: row.sourceColor,
    firstSeenAt: row.firstSeenAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
    removedAt: row.removedAt ? row.removedAt.toISOString() : null,
  };
}

/**
 * School register events (SOGI agenda): reads the source, keeps `school_events` in step with
 * it and never touches the owner's own calendar events. A sync is one transaction: new events
 * are added, changed ones updated, those no longer returned within the synced dates marked as
 * removed (and brought back if they reappear). A failing source leaves the stored events as
 * they are and only records the error.
 */
export class SchoolService {
  private readonly repo: SchoolRepo;
  private running: Promise<SchoolSyncResult> | null = null;

  constructor(private readonly deps: SchoolDeps) {
    this.repo = new SchoolRepo(deps.database.db);
  }

  private saved(): SavedState {
    return getSetting(this.deps.database.db, STATE_KEY, savedStateSchema, EMPTY_STATE);
  }

  private save(state: SavedState): void {
    setSetting(this.deps.database.db, STATE_KEY, state, new Date(this.deps.now()));
  }

  /** A refused login with the credentials still in use: no automatic attempt. */
  private loginBlocked(saved: SavedState): boolean {
    const id = this.deps.source?.credentialsId ?? null;
    return id !== null && saved.blockedCredentials === id;
  }

  state(): SchoolSyncState {
    const saved = this.saved();
    const blocked = this.loginBlocked(saved);
    return {
      configured: this.deps.source !== null,
      source: this.deps.source?.kind ?? null,
      running: this.running !== null,
      lastAttemptAt: iso(saved.lastAttemptAt),
      lastSuccessAt: iso(saved.lastSuccessAt),
      lastError: saved.lastError,
      lastResult: saved.lastResult,
      window: saved.window,
      loginBlocked: blocked,
      attemptsLeft: blocked ? saved.attemptsLeft : null,
    };
  }

  /** Events overlapping the Italian dates [from, to); removed ones only when asked. */
  events(from: string, to: string, includeRemoved = false): SchoolEvent[] {
    return this.repo
      .inRange(fromRomeWallTime(from, 0, 0), fromRomeWallTime(to, 0, 0), includeRemoved)
      .map(toEvent);
  }

  event(id: number): SchoolEvent {
    const row = this.repo.byId(id);
    if (!row) throw new AppError(404, 'NOT_FOUND', 'Evento del registro non trovato.');
    return toEvent(row);
  }

  /** Runs a sync, or joins the one already running. */
  sync(): Promise<SchoolSyncResult> {
    const source = this.deps.source;
    if (!source) {
      return Promise.reject(
        new AppError(
          503,
          'SCHOOL_NOT_CONFIGURED',
          'Il registro scolastico non è collegato: imposta SOGI_SOURCE nel .env.',
        ),
      );
    }
    this.running ??= this.run(source).finally(() => {
      this.running = null;
    });
    return this.running;
  }

  /**
   * The scheduled sync: failures are recorded in the state and logged, never thrown. After a
   * refused login it does nothing until the credentials change or the owner syncs by hand.
   */
  async scheduledSync(): Promise<void> {
    if (!this.deps.source) return;
    if (this.loginBlocked(this.saved())) return;
    try {
      await this.sync();
    } catch (error) {
      if (!(error instanceof AppError)) throw error;
      this.deps.log.warn({ code: error.code, reason: error.message }, 'school sync failed');
    }
  }

  /** At startup: syncs when the last good sync is older than `maxAgeMs` (or never happened). */
  async catchUp(maxAgeMs: number): Promise<void> {
    const last = this.saved().lastSuccessAt;
    if (last !== null && this.deps.now() - last < maxAgeMs) return;
    await this.scheduledSync();
  }

  /** Deletes events removed from the register more than 30 days ago. */
  purgeRemoved(): number {
    return this.repo.purgeRemovedBefore(this.deps.now() - REMOVED_RETENTION_MS);
  }

  private async run(source: SchoolAgendaSource): Promise<SchoolSyncResult> {
    const startedAt = this.deps.now();
    const today = localDateOf(startedAt);
    const window = {
      from: addDays(today, -WINDOW_PAST_DAYS),
      to: addDays(today, WINDOW_FUTURE_DAYS),
    };
    try {
      const answer = sogiAgendaSchema.safeParse(await source.fetchRange(window.from, window.to));
      if (!answer.success) {
        throw new SchoolSourceError('La risposta del registro non è un elenco di eventi.');
      }
      const result = this.apply(answer.data, window);
      this.save({
        lastAttemptAt: startedAt,
        lastSuccessAt: this.deps.now(),
        lastError: null,
        lastResult: result,
        window,
        blockedCredentials: null,
        attemptsLeft: null,
      });
      this.deps.log.info({ ...result, warnings: result.warnings.length }, 'school sync done');
      return result;
    } catch (error) {
      if (!(error instanceof SchoolSourceError)) throw error;
      const saved = this.saved();
      if (error instanceof SchoolLoginError) {
        this.save({
          ...saved,
          lastAttemptAt: startedAt,
          lastError: error.message,
          blockedCredentials: source.credentialsId,
          attemptsLeft: error.attemptsLeft,
        });
        throw new AppError(502, 'SCHOOL_LOGIN_FAILED', error.message);
      }
      this.save({
        ...saved,
        lastAttemptAt: startedAt,
        lastError: error.message,
        blockedCredentials: null,
        attemptsLeft: null,
      });
      throw new AppError(502, 'SCHOOL_OFFLINE', error.message);
    }
  }

  private apply(items: readonly unknown[], window: { from: string; to: string }): SchoolSyncResult {
    const warnings: string[] = [];
    const parsed: ParsedSchoolEvent[] = [];
    let skipped = 0;
    items.forEach((item, index) => {
      const outcome = parseSogiItem(item, index + 1);
      if (outcome.ok) {
        parsed.push(outcome.event);
      } else {
        skipped += 1;
        if (warnings.length < MAX_WARNINGS) warnings.push(outcome.problem);
      }
    });
    if (items.length > 0 && parsed.length === 0) {
      throw new SchoolSourceError(
        `Nessun evento del registro è leggibile (${String(skipped)} scartati). ${warnings[0] ?? ''}`.trim(),
      );
    }
    const { events, duplicates } = assignKeys(parsed);
    const now = new Date(this.deps.now());
    const counts = { created: 0, updated: 0, unchanged: 0, restored: 0, removed: 0 };

    this.deps.database.sqlite.transaction(() => {
      const existing = new Map(this.repo.all().map((row) => [row.key, row]));
      const seen = new Set<string>();
      for (const event of events) {
        seen.add(event.key);
        const row = existing.get(event.key);
        if (!row) {
          this.repo.insert(event, now);
          counts.created += 1;
        } else if (row.contentHash !== event.contentHash) {
          this.repo.update(row.id, event, now);
          if (row.removedAt) counts.restored += 1;
          else counts.updated += 1;
        } else {
          this.repo.markSeen(row.id, event.raw, now);
          if (row.removedAt) counts.restored += 1;
          else counts.unchanged += 1;
        }
      }
      // An empty answer is more likely a broken session than a register without events:
      // nothing is marked as removed then.
      if (events.length === 0) {
        if (warnings.length < MAX_WARNINGS) {
          warnings.push(
            'Il registro non ha restituito eventi: per prudenza nessun evento è stato segnato come rimosso.',
          );
        }
        return;
      }
      const from = fromRomeWallTime(window.from, 0, 0);
      const to = fromRomeWallTime(window.to, 0, 0);
      for (const row of existing.values()) {
        if (row.removedAt || seen.has(row.key)) continue;
        if (row.spanStart < from || row.spanStart >= to) continue;
        this.repo.markRemoved(row.id, now);
        counts.removed += 1;
      }
    })();

    return { received: items.length, ...counts, duplicates, skipped, warnings };
  }
}
