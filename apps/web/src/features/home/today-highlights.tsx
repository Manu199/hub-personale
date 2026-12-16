import { CalendarDays, GraduationCap } from 'lucide-react';
import { Link } from 'react-router';
import type { HomeData } from '@qg/shared';
import { SCHOOL_KINDS } from '@/features/school/kinds';
import { useNow } from '@/lib/use-now';
import { cn } from '@/lib/utils';
import { agendaItems, type AgendaItem } from './agenda-items';

/**
 * The top of the Home: what happens today, in bright colours, before any widget. Tests of the
 * day get a full red card; the other events a card in their calendar's (or kind's) colour.
 * Tomorrow's tests are announced below, so they are never a surprise.
 */
export function TodayHighlights({ home }: { home: HomeData }) {
  const now = useNow().getTime();
  const today = agendaItems(home, 'today');
  const tomorrowTests = agendaItems(home, 'tomorrow').filter((item) => item.kind === 'verifica');
  if (today.length === 0 && tomorrowTests.length === 0) return null;

  const tests = today.filter((item) => item.kind === 'verifica');
  const others = today.filter((item) => item.kind !== 'verifica');

  return (
    <section aria-label="In evidenza oggi" className="space-y-2">
      {tests.map((item) => (
        <Link
          key={item.key}
          to={`/calendario?data=${home.date}`}
          className={cn(
            'flex items-center gap-3 rounded-xl px-4 py-3 transition focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none',
            // Once over it steps back to an outline, still fully readable (no faded text).
            item.endMs <= now
              ? 'border-2 border-destructive bg-card text-foreground hover:bg-accent'
              : 'bg-destructive text-status-foreground shadow-md hover:bg-destructive/90',
          )}
        >
          <GraduationCap className="size-7 shrink-0" aria-hidden />
          <span className="min-w-0 flex-1">
            <span className="block text-xs font-semibold tracking-wide uppercase">
              Verifica oggi{item.endMs <= now ? ' · finita' : ''}
            </span>
            <span className="block text-lg leading-tight font-bold break-words">{item.title}</span>
          </span>
          <span className="shrink-0 text-base font-semibold tabular-nums">{item.time}</span>
        </Link>
      ))}

      {others.length > 0 && (
        <ul className="grid gap-2 sm:grid-cols-2">
          {others.map((item) => (
            <HighlightCard key={item.key} item={item} date={home.date} past={item.endMs <= now} />
          ))}
        </ul>
      )}

      {tomorrowTests.length > 0 && (
        <p className="flex flex-wrap items-center gap-x-2 gap-y-1 rounded-xl border-2 border-warning bg-warning/10 px-4 py-2 text-sm font-medium text-foreground">
          <GraduationCap className="size-4 shrink-0" aria-hidden />
          <span className="font-bold">Domani:</span>
          {tomorrowTests.map((item, index) => (
            <span key={item.key}>
              {item.title} ({item.time}){index < tomorrowTests.length - 1 ? ',' : ''}
            </span>
          ))}
        </p>
      )}
    </section>
  );
}

function HighlightCard({ item, date, past }: { item: AgendaItem; date: string; past: boolean }) {
  const Icon = item.kind ? GraduationCap : CalendarDays;
  return (
    <li>
      <Link
        to={`/calendario?data=${date}`}
        style={
          past ? { borderColor: item.color } : { backgroundColor: item.color, color: item.onColor }
        }
        className={cn(
          'flex h-full items-center gap-3 rounded-xl px-4 py-2.5 transition focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none',
          // Once over it steps back to an outline in its colour, still fully readable.
          past
            ? 'border-2 bg-card text-foreground hover:bg-accent'
            : 'shadow-sm hover:brightness-110',
        )}
      >
        <Icon className="size-5 shrink-0" aria-hidden />
        <span className="min-w-0 flex-1">
          <span className="block truncate font-semibold">{item.title}</span>
          <span className="block truncate text-xs">
            {item.kind ? `${SCHOOL_KINDS[item.kind].label} · ` : ''}
            {item.time}
            {past ? ' · finito' : ''}
            {item.location ? ` · ${item.location}` : ''}
          </span>
        </span>
      </Link>
    </li>
  );
}
