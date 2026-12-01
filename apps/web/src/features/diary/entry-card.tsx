import { Lock, Pin, Repeat2, Star } from 'lucide-react';
import { Fragment } from 'react';
import { Link } from 'react-router';
import type { Category, EntrySummary } from '@qg/shared';
import { formatTime } from '@/lib/format';
import { cn } from '@/lib/utils';
import { CategoryIcon } from './category-icon';
import { snippetParts } from './snippet';

/** A search snippet with the matched words highlighted. */
function Snippet({ text }: { text: string }) {
  return (
    <>
      {snippetParts(text).map((part, index) =>
        part.hit ? (
          <mark
            key={index}
            className="rounded bg-amber-200/70 px-0.5 text-foreground dark:bg-amber-500/30"
          >
            {part.text}
          </mark>
        ) : (
          <Fragment key={index}>{part.text}</Fragment>
        ),
      )}
    </>
  );
}

export function EntryFlags({
  entry,
  className,
}: {
  entry: Pick<EntrySummary, 'important' | 'pinned' | 'review' | 'private'>;
  className?: string;
}) {
  const flags = [
    entry.important && {
      icon: Star,
      label: 'Importante',
      className: 'fill-amber-400 text-amber-500',
    },
    entry.pinned && { icon: Pin, label: 'Fissata in alto', className: 'text-sky-600' },
    entry.review && { icon: Repeat2, label: 'Da rivedere', className: 'text-violet-600' },
    entry.private && { icon: Lock, label: 'Privata', className: 'text-muted-foreground' },
  ].filter((flag) => flag !== false);
  if (flags.length === 0) return null;
  return (
    <span className={cn('flex items-center gap-1', className)}>
      {flags.map(({ icon: Icon, label, className: flagClass }) => (
        <span key={label} title={label}>
          <Icon className={cn('size-3.5', flagClass)} aria-hidden />
          <span className="sr-only">{label}</span>
        </span>
      ))}
    </span>
  );
}

export function EntryCard({
  entry,
  category,
  showDate = false,
}: {
  entry: EntrySummary;
  category: Category | undefined;
  showDate?: boolean;
}) {
  const time = formatTime(new Date(entry.occurredAt));
  return (
    <article className="relative rounded-xl border bg-card p-4 transition-colors focus-within:ring-2 focus-within:ring-ring hover:bg-accent/40">
      <header className="flex items-start gap-2">
        {category && <CategoryIcon category={category} className="mt-0.5" />}
        <h3 className="min-w-0 flex-1 font-medium leading-snug">
          <Link
            to={`/diario/${entry.id}`}
            className="outline-none after:absolute after:inset-0 after:content-['']"
          >
            {entry.locked ? (
              <span className="text-muted-foreground italic">Voce privata (bloccata)</span>
            ) : (
              (entry.title ?? <span className="text-muted-foreground">Senza titolo</span>)
            )}
          </Link>
        </h3>
        <EntryFlags entry={entry} />
        <time
          dateTime={entry.occurredAt}
          className="shrink-0 text-xs text-muted-foreground tabular-nums"
        >
          {showDate ? `${entry.localDate.split('-').reverse().join('/')} ` : ''}
          {time}
        </time>
      </header>
      {(entry.snippet ?? entry.excerpt) && (
        <p className="mt-1.5 line-clamp-3 text-sm text-muted-foreground">
          {entry.snippet ? <Snippet text={entry.snippet} /> : entry.excerpt}
        </p>
      )}
      {(category !== undefined || entry.tags.length > 0) && (
        <footer className="mt-2 flex flex-wrap items-center gap-1.5 text-xs">
          {category && <span className="text-muted-foreground">{category.name}</span>}
          {entry.tags.map((tag) => (
            <Link
              key={tag}
              to={`/diario?tag=${encodeURIComponent(tag)}`}
              className="relative z-10 rounded-full bg-muted px-2 py-0.5 text-muted-foreground hover:text-foreground"
            >
              #{tag}
            </Link>
          ))}
        </footer>
      )}
    </article>
  );
}
