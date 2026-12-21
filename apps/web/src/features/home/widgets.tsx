import {
  ArrowRight,
  BookMarked,
  BriefcaseBusiness,
  GraduationCap,
  History,
  Lock,
  Send,
  Server,
  ServerCrash,
  Wallet,
  WalletCards,
} from 'lucide-react';
import { createElement, useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { toast } from 'sonner';
import {
  describeWeather,
  FALLBACK_EXPENSE_CATEGORY,
  formatEuro,
  formatWorkMinutes,
  parseCapture,
  type HomeData,
  type HomeWeather,
  type TaskOccurrence,
  type WatchlistItem,
  type Weather,
} from '@qg/shared';
import { QueryState } from '@/components/query-state';
import { Sensitive } from '@/components/sensitive';
import { Button } from '@/components/ui/button';
import { Card, CardAction, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Checkbox } from '@/components/ui/checkbox';
import { Input } from '@/components/ui/input';
import { Skeleton } from '@/components/ui/skeleton';
import { HabitTick } from '@/features/habits/habit-tick';
import { useWatchlist } from '@/features/market/api';
import { PriceChange, QuotePrice } from '@/features/market/quote-parts';
import { useCompleteTask } from '@/features/tasks/api';
import { useWalletStatus, useWalletSummary } from '@/features/wallet/api';
import { useWorkStatus, useWorkSummary } from '@/features/work/api';
import { errorMessage } from '@/lib/api';
import { CountUp, ProgressRing } from '@/lib/count-up';
import { formatCalendarDate, formatTime } from '@/lib/format';
import { useLiveQuote } from '@/lib/live';
import { romeToday } from '@/lib/rome-time';
import { cn } from '@/lib/utils';
import { SCHOOL_KINDS } from '@/features/school/kinds';
import { agendaItems, type AgendaItem } from './agenda-items';
import { useCapture, useWeather } from './api';
import { temperature, weatherIcon } from '@/features/weather/icons';
import { QGAnimatedMark, QGSaving } from '@/components/qg-motion';

function WidgetCard({
  title,
  link,
  children,
  className,
}: {
  title: string;
  link?: { to: string; label: string };
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <Card className={cn('gap-3', className)}>
      <CardHeader>
        <CardTitle className="text-base">
          <h2>{title}</h2>
        </CardTitle>
        {link && (
          <CardAction>
            <Button variant="ghost" size="sm" asChild>
              <Link to={link.to}>
                {link.label}
                <ArrowRight aria-hidden />
              </Link>
            </Button>
          </CardAction>
        )}
      </CardHeader>
      <CardContent>{children}</CardContent>
    </Card>
  );
}

function Empty({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex items-center gap-3">
      <QGAnimatedMark variant="idle" size={22} />
      <p className="text-sm text-muted-foreground">{children}</p>
    </div>
  );
}

// --- Capture ---------------------------------------------------------------------------------

function describeTime(start: string | null, end: string | null): string {
  if (!start) return 'tutto il giorno';
  return end ? `${start}–${end}` : `alle ${start}`;
}

/** One line becomes a diary entry, a to-do (t:), an event (e:), a link (l:) or an expense (s:). */
export function CaptureWidget({ home }: { home: HomeData }) {
  const [text, setText] = useState('');
  const capture = useCapture();
  const navigate = useNavigate();
  const parsed =
    text.trim() === ''
      ? null
      : parseCapture(text, romeToday(), { expenseCategories: home.expenses.categories });

  const preview = (() => {
    if (!parsed) return null;
    switch (parsed.kind) {
      case 'entry':
        return 'Diventa una voce di diario (in «Appunti»).';
      case 'task':
        return `To-do «${parsed.title}»${
          parsed.dueDate
            ? `, scadenza ${formatCalendarDate(parsed.dueDate)}${parsed.dueTime ? ` alle ${parsed.dueTime}` : ''}`
            : ', senza scadenza'
        }.`;
      case 'event':
        return `Evento «${parsed.title}», ${formatCalendarDate(parsed.date)} ${describeTime(parsed.startTime, parsed.endTime)}.`;
      case 'bookmark':
        return `Link da leggere${parsed.tags.length > 0 ? ` con ${parsed.tags.map((tag) => `#${tag}`).join(' ')}` : ''}.`;
      case 'expense':
        return `Spesa di ${formatEuro(parsed.amountCents)} in «${parsed.category ?? FALLBACK_EXPENSE_CATEGORY}», ${formatCalendarDate(parsed.date)}${parsed.note ? `: ${parsed.note}` : ''}.`;
      case 'invalid':
        return parsed.message;
    }
  })();

  const submit = (event: React.SyntheticEvent) => {
    event.preventDefault();
    if (!parsed || parsed.kind === 'invalid' || capture.isPending) return;
    capture.mutate(text, {
      onSuccess: (result) => {
        setText('');
        toast.success(result.message, {
          action: { label: 'Apri', onClick: () => void navigate(result.url) },
        });
      },
      onError: (error) => toast.error(errorMessage(error)),
    });
  };

  return (
    <WidgetCard title="Cattura rapida">
      <form onSubmit={submit} className="space-y-2">
        <div className="flex gap-2">
          <Input
            aria-label="Scrivi un appunto, un to-do (t:), un evento (e:), un link o una spesa (s:)"
            aria-describedby="capture-preview"
            placeholder="Un pensiero… · t: domani compra il latte · e: ven 18-19 palestra · s: 4,50 caffè"
            value={text}
            onChange={(event) => setText(event.target.value)}
            maxLength={20_000}
          />
          <Button
            type="submit"
            size="icon"
            aria-label="Salva"
            disabled={!parsed || parsed.kind === 'invalid' || capture.isPending}
          >
            {capture.isPending ? <QGSaving /> : <Send aria-hidden />}
          </Button>
        </div>
        <p
          id="capture-preview"
          aria-live="polite"
          className={cn(
            'min-h-5 text-xs',
            parsed?.kind === 'invalid' ? 'text-destructive' : 'text-muted-foreground',
          )}
        >
          {preview ??
            'Senza prefisso è una voce di diario; «t:» un to-do, «e:» un evento, «s:» una spesa; un link si salva da leggere.'}
        </p>
      </form>
    </WidgetCard>
  );
}

// --- Weather ---------------------------------------------------------------------------------

export function WeatherWidget() {
  const weather = useWeather(true);
  return (
    <WidgetCard title="Meteo" link={{ to: '/meteo', label: 'Dettagli' }}>
      <QueryState query={weather} label="il meteo" skeleton={<Skeleton className="h-24 w-full" />}>
        {({ places: [first, ...others] }) =>
          first ? (
            <div className="space-y-3">
              {first.weather ? (
                <MainPlace id={first.id} data={first.weather} />
              ) : (
                <PlaceRow place={first} />
              )}
              {others.length > 0 && (
                <ul className="divide-y border-t" aria-label="Altre città">
                  {others.map((place) => (
                    <li key={place.id}>
                      <PlaceRow place={place} />
                    </li>
                  ))}
                </ul>
              )}
            </div>
          ) : (
            <Empty>Nessuna città scelta per la Home: spuntane una nella pagina Meteo.</Empty>
          )
        }
      </QueryState>
    </WidgetCard>
  );
}

const placeLink = (id: string) => `/meteo?citta=${encodeURIComponent(id)}`;

/** A city after the first one: a single line with minimum, maximum and the temperature now. */
function PlaceRow({ place }: { place: HomeWeather['places'][number] }) {
  const { weather } = place;
  const now = weather && describeWeather(weather.current.code);
  const today = weather?.days[0];
  return (
    <Link
      to={placeLink(place.id)}
      className="flex min-h-11 items-center gap-2 rounded-lg text-sm outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
    >
      <span className="min-w-0 flex-1 truncate font-medium">{place.name}</span>
      {weather && now ? (
        <>
          {today && (
            <span className="text-xs text-muted-foreground qg-num">
              {temperature(today.min)} / {temperature(today.max)}
            </span>
          )}
          {createElement(weatherIcon(now.icon, weather.current.isDay), {
            className: 'size-5 text-warning',
            'aria-label': now.label,
          })}
          <span className="min-w-8 text-right font-semibold qg-num">
            {temperature(weather.current.temperature)}
          </span>
        </>
      ) : (
        <span className="text-xs text-muted-foreground">non disponibile</span>
      )}
    </Link>
  );
}

/** The first city: now and three days. */
function MainPlace({ id, data }: { id: string; data: Weather }) {
  const now = describeWeather(data.current.code);
  return (
    <Link
      to={placeLink(id)}
      aria-label={`Meteo: ${temperature(data.current.temperature)}, ${now.label}. Apri il meteo completo`}
      className="block space-y-3 rounded-lg outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
    >
      <div className="flex items-center gap-3">
        {createElement(weatherIcon(now.icon, data.current.isDay), {
          className: 'size-10 text-warning',
          'aria-hidden': true,
        })}
        <div>
          <p className="text-3xl font-semibold qg-num">
            <CountUp value={data.current.temperature} format={temperature} />
          </p>
          <p className="text-sm text-muted-foreground">
            {now.label} · percepita {temperature(data.current.apparentTemperature)} ·{' '}
            {data.location}
          </p>
        </div>
      </div>
      <ul className="grid grid-cols-3 gap-2 text-center text-sm" aria-label="Prossimi giorni">
        {data.days.map((day, index) => {
          const forecast = describeWeather(day.code);
          const DayIcon = weatherIcon(forecast.icon);
          return (
            <li key={day.date} className="rounded-lg bg-muted/60 px-2 py-1.5">
              <p className="text-xs text-muted-foreground">
                {index === 0
                  ? 'Oggi'
                  : index === 1
                    ? 'Domani'
                    : formatCalendarDate(day.date).split(' ')[0]}
              </p>
              <DayIcon className="mx-auto my-1 size-5" aria-label={forecast.label} />
              <p className="qg-num">
                {temperature(day.min)} / {temperature(day.max)}
              </p>
              {day.precipitationProbability !== null && day.precipitationProbability > 0 && (
                <p className="text-xs text-primary">pioggia {day.precipitationProbability}%</p>
              )}
            </li>
          );
        })}
      </ul>
      {data.stale && (
        <p className="qg-num text-xs text-warning">
          Il servizio meteo non risponde: dati delle {formatTime(new Date(data.updatedAt))}.
        </p>
      )}
    </Link>
  );
}

// --- Agenda and to-do ------------------------------------------------------------------------

function AgendaList({ items, empty }: { items: AgendaItem[]; empty: string }) {
  if (items.length === 0) return <Empty>{empty}</Empty>;
  return (
    <ul className="space-y-1.5">
      {items.map((item) => (
        <li
          key={item.key}
          className={cn(
            'flex gap-3 rounded-md border-l-4 py-1 pl-2 text-sm',
            item.kind === 'verifica' && 'bg-destructive/10',
          )}
          style={{ borderLeftColor: item.color }}
        >
          <span className="w-24 shrink-0 text-muted-foreground qg-num">{item.time}</span>
          <span className="min-w-0">
            <span className={cn('font-medium', item.kind === 'verifica' && 'font-bold')}>
              {item.title}
            </span>
            {item.kind && (
              <span className="block text-xs font-semibold" style={{ color: item.color }}>
                Registro · {SCHOOL_KINDS[item.kind].label}
              </span>
            )}
            {item.location && (
              <span className="block truncate text-xs text-muted-foreground">{item.location}</span>
            )}
          </span>
        </li>
      ))}
    </ul>
  );
}

export function AgendaWidget({ home }: { home: HomeData }) {
  return (
    <WidgetCard title="Impegni" link={{ to: `/calendario?data=${home.date}`, label: 'Calendario' }}>
      <div className="space-y-4">
        <section className="space-y-2">
          <h3 className="text-xs font-semibold tracking-wide text-muted-foreground uppercase">
            Oggi
          </h3>
          <AgendaList items={agendaItems(home, 'today')} empty="Nessun impegno oggi." />
        </section>
        <section className="space-y-2">
          <h3 className="text-xs font-semibold tracking-wide text-muted-foreground uppercase">
            Domani
          </h3>
          <AgendaList items={agendaItems(home, 'tomorrow')} empty="Niente in programma domani." />
        </section>
      </div>
    </WidgetCard>
  );
}

function TaskRow({ task, overdue }: { task: TaskOccurrence; overdue: boolean }) {
  const complete = useCompleteTask();
  const id = `home-task-${task.key}`;
  return (
    <li className="flex items-start gap-2 text-sm">
      <Checkbox
        id={id}
        className="mt-0.5"
        checked={task.completed}
        disabled={complete.isPending}
        onCheckedChange={(checked) => {
          const completed = checked === true;
          complete
            .mutateAsync({ uid: task.uid, completed })
            .then(() => {
              if (completed) toast.success(`«${task.title}» fatto.`);
            })
            .catch((error: unknown) => toast.error(errorMessage(error)));
        }}
      />
      <label htmlFor={id} className="min-w-0 flex-1">
        <span className={cn(task.completed && 'text-muted-foreground line-through')}>
          {task.title}
        </span>
        <span
          className={cn('block text-xs', overdue ? 'text-destructive' : 'text-muted-foreground')}
        >
          {overdue
            ? `scaduto ${formatCalendarDate(task.start.slice(0, 10))}`
            : task.allDay
              ? (task.project ?? '')
              : `alle ${formatTime(new Date(task.start))}${task.project ? ` · ${task.project}` : ''}`}
        </span>
      </label>
    </li>
  );
}

export function TasksWidget({ home }: { home: HomeData }) {
  const { overdue, today, tomorrow } = home.tasks;
  const nothing = overdue.length + today.length + tomorrow.length === 0;
  return (
    <WidgetCard title="To-do" link={{ to: '/attivita', label: 'Attività' }}>
      {nothing ? (
        <Empty>Nessun to-do in scadenza: giornata libera.</Empty>
      ) : (
        <div className="space-y-4">
          {overdue.length > 0 && <TaskSection title="In ritardo" tasks={overdue} overdue />}
          {today.length > 0 && <TaskSection title="Oggi" tasks={today} />}
          {tomorrow.length > 0 && <TaskSection title="Domani" tasks={tomorrow} />}
        </div>
      )}
    </WidgetCard>
  );
}

function TaskSection({
  title,
  tasks,
  overdue = false,
}: {
  title: string;
  tasks: TaskOccurrence[];
  overdue?: boolean;
}) {
  return (
    <section className="space-y-2">
      <h3
        className={cn(
          'text-xs font-semibold tracking-wide uppercase',
          overdue ? 'text-destructive' : 'text-muted-foreground',
        )}
      >
        {title}
      </h3>
      <ul className="space-y-2">
        {tasks.map((task) => (
          <TaskRow key={task.key} task={task} overdue={overdue} />
        ))}
      </ul>
    </section>
  );
}

// --- Habits and review -----------------------------------------------------------------------

export function HabitsWidget({ home }: { home: HomeData }) {
  const done = home.habits.filter((habit) =>
    habit.frequency === 'weekly' ? habit.periodCount >= habit.target : habit.today.done,
  ).length;
  return (
    <WidgetCard title="Abitudini" link={{ to: '/abitudini', label: 'Tutte' }}>
      {home.habits.length === 0 ? (
        <Empty>
          Nessuna abitudine per oggi.{' '}
          <Link to="/abitudini" className="underline underline-offset-2">
            Creane una
          </Link>
          .
        </Empty>
      ) : (
        <div className="space-y-3">
          <div className="flex items-center gap-3">
            <ProgressRing fraction={done / home.habits.length}>
              <span className="text-xs font-semibold qg-num">
                <CountUp value={done} format={(value) => String(Math.round(value))} />
              </span>
            </ProgressRing>
            <p className="text-sm text-muted-foreground">
              {done} di {home.habits.length} completate
            </p>
          </div>
          <ul className="space-y-2">
            {home.habits.map((habit) => (
              <li key={habit.id} className="flex items-center gap-3">
                <span className="text-xl" aria-hidden>
                  {habit.icon}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-medium">{habit.name}</span>
                  {habit.streak > 0 && (
                    <span className="text-xs text-muted-foreground">
                      serie: {habit.streak} {habit.frequency === 'weekly' ? 'settimane' : 'giorni'}
                    </span>
                  )}
                </span>
                <HabitTick habit={habit} />
              </li>
            ))}
          </ul>
        </div>
      )}
    </WidgetCard>
  );
}

export function ReviewWidget({ home }: { home: HomeData }) {
  const { review } = home;
  return (
    <WidgetCard title="Ripasso">
      <div className="flex items-center gap-4">
        <GraduationCap className="size-10 shrink-0 text-primary" aria-hidden />
        <div className="min-w-0 flex-1">
          {review.total === 0 ? (
            <p className="text-sm text-muted-foreground">Niente da ripassare oggi.</p>
          ) : (
            <>
              <p className="text-2xl font-semibold qg-num">
                <CountUp
                  value={review.total}
                  format={(value) =>
                    `${String(Math.round(value))} ${review.total === 1 ? 'scheda' : 'schede'}`
                  }
                />
              </p>
              <p className="text-xs text-muted-foreground">
                {review.new} nuove · {review.learning} in apprendimento · {review.review} da
                ripassare
              </p>
            </>
          )}
        </div>
        {review.total > 0 && (
          <Button asChild>
            <Link to="/ripasso">Inizia</Link>
          </Button>
        )}
      </div>
    </WidgetCard>
  );
}

// --- Markets ---------------------------------------------------------------------------------

function MarketRow({ item }: { item: WatchlistItem }) {
  const quote = useLiveQuote(item.symbol, item.quote);
  return (
    <li>
      <Link
        to={`/mercati/${encodeURIComponent(item.symbol)}`}
        className="flex items-center gap-3 rounded-md py-1 text-sm hover:bg-accent/50 focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
      >
        <span className="min-w-0 flex-1">
          <span className="font-semibold">{item.symbol}</span>
          <span className="block truncate text-xs text-muted-foreground">{item.name}</span>
        </span>
        <span className="flex flex-col items-end">
          <QuotePrice quote={quote} />
          <PriceChange quote={quote} className="text-xs" />
        </span>
      </Link>
    </li>
  );
}

export function MarketsWidget() {
  const watchlist = useWatchlist();
  return (
    <WidgetCard title="Mercati" link={{ to: '/mercati', label: 'Mercati' }}>
      <QueryState
        query={watchlist}
        label="i mercati"
        skeleton={<Skeleton className="h-24 w-full" />}
      >
        {(items) =>
          items.length === 0 ? (
            <Empty>La lista dei titoli è vuota.</Empty>
          ) : (
            <ul className="space-y-1">
              {items.slice(0, 6).map((item) => (
                <MarketRow key={item.symbol} item={item} />
              ))}
            </ul>
          )
        }
      </QueryState>
    </WidgetCard>
  );
}

// --- On this day -----------------------------------------------------------------------------

export function OnThisDayWidget({ home }: { home: HomeData }) {
  return (
    <WidgetCard title="Un anno fa oggi">
      {home.onThisDay.length === 0 ? (
        <Empty>Nessuna voce scritta in questo giorno negli anni passati.</Empty>
      ) : (
        <ul className="space-y-2">
          {home.onThisDay.map((entry) => (
            <li key={entry.id}>
              <Link
                to={`/diario/${entry.id}`}
                className="flex gap-3 rounded-md p-1 hover:bg-accent/50 focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
              >
                <History className="mt-0.5 size-4 shrink-0 text-muted-foreground" aria-hidden />
                <span className="min-w-0">
                  <span className="block text-xs text-muted-foreground">
                    {entry.yearsAgo === 1 ? '1 anno fa' : `${String(entry.yearsAgo)} anni fa`} ·{' '}
                    {formatCalendarDate(romeDateOf(entry.occurredAt))}
                  </span>
                  {entry.locked ? (
                    <span className="flex items-center gap-1 text-sm text-muted-foreground">
                      <Lock className="size-3" aria-hidden />
                      Voce privata
                    </span>
                  ) : (
                    <>
                      <span className="block text-sm font-medium">
                        {entry.title ?? 'Senza titolo'}
                      </span>
                      {entry.excerpt && (
                        <span className="line-clamp-2 text-sm text-muted-foreground">
                          {entry.excerpt}
                        </span>
                      )}
                    </>
                  )}
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </WidgetCard>
  );
}

// --- Expenses --------------------------------------------------------------------------------

const monthFormat = new Intl.DateTimeFormat('it-IT', { month: 'long', timeZone: 'UTC' });

export function ExpensesWidget({ home }: { home: HomeData }) {
  const { totalCents, previousTotalCents, month } = home.expenses;
  const monthName = monthFormat.format(new Date(`${month}-01T00:00:00Z`));
  const difference = totalCents - previousTotalCents;
  return (
    <WidgetCard title="Spese del mese" link={{ to: '/spese', label: 'Spese' }}>
      <div className="flex items-center gap-3">
        <Wallet className="size-8 shrink-0 text-muted-foreground" aria-hidden />
        <div>
          <p className="text-2xl font-semibold qg-num">
            <Sensitive>
              <CountUp value={totalCents} format={(value) => formatEuro(Math.round(value))} />
            </Sensitive>
          </p>
          <p className="text-sm text-muted-foreground">
            {previousTotalCents === 0 && totalCents === 0 ? (
              `Nessuna spesa a ${monthName}.`
            ) : previousTotalCents === 0 ? (
              `Spese di ${monthName} finora.`
            ) : (
              <>
                <Sensitive>{`${difference > 0 ? '+' : difference < 0 ? '−' : ''}${formatEuro(Math.abs(difference))}`}</Sensitive>{' '}
                rispetto allo stesso periodo del mese scorso.
              </>
            )}
          </p>
        </div>
      </div>
    </WidgetCard>
  );
}

// --- Wallet ----------------------------------------------------------------------------------

export function WalletWidget() {
  const status = useWalletStatus();
  const configured = status.data?.configured === true;
  const summary = useWalletSummary(configured);
  return (
    <WidgetCard title="Conti Wallet" link={{ to: '/spese?vista=wallet', label: 'Wallet' }}>
      {status.data && !configured ? (
        <Empty>Wallet non è collegato: trovi come fare nella scheda Wallet delle Spese.</Empty>
      ) : (
        <QueryState
          query={summary}
          label="i conti di Wallet"
          skeleton={<Skeleton className="h-16 w-full" />}
        >
          {(data) => {
            const monthName = monthFormat.format(new Date(`${data.month}-01T00:00:00Z`));
            const difference = data.expenseCents - data.previousToDateCents;
            return (
              <div className="space-y-3">
                <div className="flex items-center gap-3">
                  <WalletCards className="size-8 shrink-0 text-muted-foreground" aria-hidden />
                  <div className="space-y-0.5">
                    <p className="text-2xl font-semibold qg-num">
                      <Sensitive>
                        <CountUp
                          value={data.totalEurCents}
                          format={(value) => formatEuro(Math.round(value))}
                        />
                      </Sensitive>
                    </p>
                    <p className="text-sm text-muted-foreground">
                      Uscite di {monthName} <Sensitive>{formatEuro(data.expenseCents)}</Sensitive>
                      {data.previousToDateCents > 0 && (
                        <>
                          {' · '}
                          <Sensitive>{`${difference > 0 ? '+' : difference < 0 ? '−' : ''}${formatEuro(Math.abs(difference))}`}</Sensitive>{' '}
                          sullo stesso periodo del mese scorso
                        </>
                      )}
                    </p>
                  </div>
                </div>
                <ul className="space-y-1 text-sm" aria-label="Saldi dei conti">
                  {data.accounts.slice(0, 4).map((account) => (
                    <li key={account.id} className="flex justify-between gap-2">
                      <span className="truncate text-muted-foreground">{account.name}</span>
                      <span className="qg-num">
                        <Sensitive>
                          {account.balanceEurCents === null
                            ? `${(account.balanceCents / 100).toFixed(2)} ${account.currency}`
                            : formatEuro(account.balanceEurCents)}
                        </Sensitive>
                      </span>
                    </li>
                  ))}
                </ul>
                {data.stale && (
                  <p className="qg-num text-xs text-warning">
                    Wallet non risponde: dati delle {formatTime(new Date(data.fetchedAt))}.
                  </p>
                )}
              </div>
            );
          }}
        </QueryState>
      )}
    </WidgetCard>
  );
}

// --- Work hours ------------------------------------------------------------------------------

export function WorkWidget() {
  const status = useWorkStatus();
  const configured = status.data?.configured === true;
  const summary = useWorkSummary(configured);
  return (
    <WidgetCard title="Ore di lavoro" link={{ to: '/lavoro', label: 'Lavoro' }}>
      {status.data && !configured ? (
        <Empty>Il foglio delle ore non è collegato: trovi come fare nella pagina Lavoro.</Empty>
      ) : (
        <QueryState
          query={summary}
          label="le ore di lavoro"
          skeleton={<Skeleton className="h-16 w-full" />}
        >
          {(data) => {
            const monthName = monthFormat.format(new Date(`${data.month}-01T00:00:00Z`));
            const difference =
              data.previousToDateMinutes === null
                ? null
                : data.totalMinutes - data.previousToDateMinutes;
            return (
              <div className="flex items-center gap-3">
                <BriefcaseBusiness className="size-8 shrink-0 text-muted-foreground" aria-hidden />
                <div className="space-y-0.5">
                  <p className="text-2xl font-semibold qg-num">
                    <Sensitive>
                      <CountUp
                        value={data.totalMinutes}
                        format={(value) => `${formatWorkMinutes(Math.round(value))} h`}
                      />
                    </Sensitive>
                  </p>
                  <p className="text-sm text-muted-foreground">
                    {data.daysWorked === 1 ? '1 giorno' : `${String(data.daysWorked)} giorni`} a{' '}
                    {monthName} · ieri{' '}
                    <Sensitive>
                      {data.yesterday.minutes === null
                        ? 'riposo'
                        : `${formatWorkMinutes(data.yesterday.minutes)} h`}
                    </Sensitive>
                  </p>
                  {difference !== null && (
                    <p className="text-sm text-muted-foreground">
                      {difference === 0 ? (
                        'Come lo stesso periodo del mese scorso.'
                      ) : (
                        <>
                          <Sensitive>{`${difference > 0 ? '+' : '−'}${formatWorkMinutes(Math.abs(difference))} h`}</Sensitive>{' '}
                          rispetto allo stesso periodo del mese scorso.
                        </>
                      )}
                    </p>
                  )}
                  {data.stale && (
                    <p className="qg-num text-xs text-warning">
                      Google non risponde: dati delle {formatTime(new Date(data.fetchedAt))}.
                    </p>
                  )}
                </div>
              </div>
            );
          }}
        </QueryState>
      )}
    </WidgetCard>
  );
}

// --- Homelab ---------------------------------------------------------------------------------

export function HomelabWidget({ home }: { home: HomeData }) {
  const { total, up, down, links } = home.homelab;
  return (
    <WidgetCard title="Stato homelab" link={{ to: '/homelab', label: 'Homelab' }}>
      <div className="space-y-3">
        {total === 0 ? (
          <Empty>Nessun servizio da controllare: aggiungili dalla pagina Homelab.</Empty>
        ) : down.length === 0 ? (
          <p className="flex items-center gap-2 text-sm">
            <Server className="size-4 text-success" aria-hidden />
            {up === total
              ? `Tutti i ${String(total)} servizi rispondono.`
              : `${String(up)} di ${String(total)} servizi rispondono; gli altri sono in verifica.`}
          </p>
        ) : (
          <div className="space-y-1 text-sm">
            <p className="flex items-center gap-2 font-medium text-destructive">
              <ServerCrash className="size-4" aria-hidden />
              {down.length === 1
                ? '1 servizio non risponde'
                : `${String(down.length)} servizi non rispondono`}
            </p>
            <p className="text-muted-foreground">{down.join(', ')}</p>
          </div>
        )}
        {links.length > 0 && (
          <ul className="flex flex-wrap gap-2" aria-label="Link rapidi">
            {links.map((link) => (
              <li key={link.id}>
                <a
                  href={link.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-2 rounded-md border px-2.5 py-1.5 text-sm hover:bg-accent/50 focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
                >
                  <span
                    className={cn(
                      'size-2 rounded-full',
                      link.status === 'up' && 'bg-success',
                      link.status === 'down' && 'bg-destructive',
                      link.status === 'unknown' && 'bg-muted-foreground/40',
                    )}
                    aria-hidden
                  />
                  {link.name}
                  <span className="sr-only">
                    {link.status === 'up'
                      ? '(online)'
                      : link.status === 'down'
                        ? '(non risponde)'
                        : '(in verifica)'}
                  </span>
                </a>
              </li>
            ))}
          </ul>
        )}
      </div>
    </WidgetCard>
  );
}

// --- Reading list ----------------------------------------------------------------------------

export function ReadingWidget({ home }: { home: HomeData }) {
  const { unread, latest } = home.reading;
  return (
    <WidgetCard title="Da leggere" link={{ to: '/segnalibri', label: 'Segnalibri' }}>
      {unread === 0 ? (
        <Empty>Niente in attesa. Incolla un link nella cattura rapida per salvarlo.</Empty>
      ) : (
        <div className="space-y-2">
          <p className="text-sm text-muted-foreground">
            {unread === 1 ? '1 link da leggere' : `${String(unread)} link da leggere`}
          </p>
          <ul className="space-y-1">
            {latest.map((item) => (
              <li key={item.id}>
                <a
                  href={item.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex items-start gap-2 rounded-md p-1 text-sm hover:bg-accent/50 focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
                >
                  <BookMarked
                    className="mt-0.5 size-4 shrink-0 text-muted-foreground"
                    aria-hidden
                  />
                  <span className="line-clamp-2">{item.title}</span>
                </a>
              </li>
            ))}
          </ul>
        </div>
      )}
    </WidgetCard>
  );
}

function romeDateOf(iso: string): string {
  return romeToday(new Date(iso));
}
