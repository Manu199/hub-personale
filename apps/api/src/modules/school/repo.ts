import { and, asc, eq, gt, isNotNull, isNull, lt } from 'drizzle-orm';
import type { DrizzleDb } from '../../db/client';
import { schoolEvents } from '../../db/schema';
import type { ParsedSchoolEvent } from '../../integrations/sogi/parse';

export type SchoolEventRow = typeof schoolEvents.$inferSelect;

function fields(event: ParsedSchoolEvent) {
  return {
    sourceId: event.sourceId,
    title: event.title,
    subject: event.subject,
    kind: event.kind,
    description: event.description,
    allDay: event.allDay,
    startAt: event.startAt,
    endAt: event.endAt,
    startDate: event.startDate,
    endDate: event.endDate,
    spanStart: event.spanStart,
    spanEnd: event.spanEnd,
    sourceColor: event.sourceColor,
    contentHash: event.contentHash,
    raw: event.raw,
  };
}

/** Queries on `school_events` (the register's events only). */
export class SchoolRepo {
  constructor(private readonly db: DrizzleDb) {}

  all(): SchoolEventRow[] {
    return this.db.select().from(schoolEvents).all();
  }

  byId(id: number): SchoolEventRow | undefined {
    return this.db.select().from(schoolEvents).where(eq(schoolEvents.id, id)).get();
  }

  /** Events overlapping [from, to) (ms), in start order. */
  inRange(from: number, to: number, includeRemoved: boolean): SchoolEventRow[] {
    return this.db
      .select()
      .from(schoolEvents)
      .where(
        and(
          includeRemoved ? undefined : isNull(schoolEvents.removedAt),
          lt(schoolEvents.spanStart, to),
          gt(schoolEvents.spanEnd, from),
        ),
      )
      .orderBy(asc(schoolEvents.spanStart), asc(schoolEvents.id))
      .all();
  }

  insert(event: ParsedSchoolEvent & { key: string }, now: Date): void {
    this.db
      .insert(schoolEvents)
      .values({
        key: event.key,
        ...fields(event),
        firstSeenAt: now,
        lastSeenAt: now,
        removedAt: null,
        createdAt: now,
        updatedAt: now,
      })
      .run();
  }

  update(id: number, event: ParsedSchoolEvent, now: Date): void {
    this.db
      .update(schoolEvents)
      .set({ ...fields(event), lastSeenAt: now, removedAt: null, updatedAt: now })
      .where(eq(schoolEvents.id, id))
      .run();
  }

  /** Unchanged content: only the last-seen time (and the raw item) move. */
  markSeen(id: number, raw: unknown, now: Date): void {
    this.db
      .update(schoolEvents)
      .set({ raw, lastSeenAt: now, removedAt: null })
      .where(eq(schoolEvents.id, id))
      .run();
  }

  markRemoved(id: number, now: Date): void {
    this.db.update(schoolEvents).set({ removedAt: now }).where(eq(schoolEvents.id, id)).run();
  }

  purgeRemovedBefore(cutoff: number): number {
    return this.db
      .delete(schoolEvents)
      .where(and(isNotNull(schoolEvents.removedAt), lt(schoolEvents.removedAt, new Date(cutoff))))
      .run().changes;
  }
}
