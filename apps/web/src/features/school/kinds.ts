import type { SchoolEvent, SchoolEventKind, SchoolSyncResult } from '@qg/shared';

/** How each kind of register event reads and looks in the calendar (colours of the theme). */
export const SCHOOL_KINDS: Record<SchoolEventKind, { label: string; color: string }> = {
  verifica: { label: 'Verifica', color: 'var(--destructive)' },
  compito: { label: 'Compiti', color: 'var(--primary)' },
  appuntamento: { label: 'Appuntamento', color: 'var(--muted-foreground)' },
};

/** "Storia · Verifica scritta": the subject first, it is what tells events apart at a glance. */
export function schoolEventTitle(event: Pick<SchoolEvent, 'title' | 'subject'>): string {
  if (!event.subject) return event.title;
  return event.title.toLocaleLowerCase('it-IT').includes(event.subject.toLocaleLowerCase('it-IT'))
    ? event.title
    : `${event.subject} · ${event.title}`;
}

const plural = (count: number, one: string, many: string) =>
  `${String(count)} ${count === 1 ? one : many}`;

/** "2 nuovi, 1 aggiornato, 1 rimosso" (only what changed), or that nothing did. */
export function describeSyncResult(result: SchoolSyncResult): string {
  const parts = [
    result.created > 0 && plural(result.created, 'nuovo', 'nuovi'),
    result.updated > 0 && plural(result.updated, 'aggiornato', 'aggiornati'),
    result.restored > 0 && plural(result.restored, 'ricomparso', 'ricomparsi'),
    result.removed > 0 && plural(result.removed, 'rimosso', 'rimossi'),
  ].filter((part): part is string => typeof part === 'string');
  const changes = parts.length > 0 ? parts.join(', ') : 'nessuna novità';
  return result.skipped > 0
    ? `${changes}; ${plural(result.skipped, 'evento illeggibile', 'eventi illeggibili')}`
    : changes;
}
