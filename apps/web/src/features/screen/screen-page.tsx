import { useQuery } from '@tanstack/react-query';
import { createElement, useEffect, useState, useSyncExternalStore } from 'react';
import {
  describeWeather,
  screenSchema,
  type HomeWeather,
  type ScreenCard,
  type ScreenLine,
} from '@qg/shared';
import { QGAnimatedMark, QGServiceDot, QGSplash } from '@/components/qg-motion';
import { temperature, weatherIcon } from '@/features/weather/icons';
import { ApiError, apiRequest, errorMessage } from '@/lib/api';
import { formatLongDate, formatTime } from '@/lib/format';
import { useNow } from '@/lib/use-now';
import { cn } from '@/lib/utils';

/** Boxes side by side that can be read from afar; the others take turns. */
const CARDS_PER_TURN = 4;
const TURN_MS = 20_000;

function subscribeHash(listener: () => void) {
  window.addEventListener('hashchange', listener);
  return () => {
    window.removeEventListener('hashchange', listener);
  };
}

/**
 * The Home of a profile on a screen nobody touches (screensaver, desktop background, TV), opened
 * with `/schermo#<secret>`. Always dark, scaled to the screen; everything drifts a little every
 * minute so nothing burns in.
 */
export function ScreenPage() {
  const secret = useSyncExternalStore(subscribeHash, () => window.location.hash.slice(1));
  const now = useNow();
  const query = useQuery({
    queryKey: ['screen', secret],
    queryFn: ({ signal }) => apiRequest('/api/screen', screenSchema, { signal, bearer: secret }),
    refetchInterval: 60_000,
    refetchIntervalInBackground: true,
  });

  useEffect(() => {
    const root = document.documentElement;
    const { theme } = root.dataset;
    root.dataset.theme = 'dark';
    // Every size on the page is in rem: this one line scales it from a tablet to a 4K TV.
    root.style.fontSize = 'clamp(10px, min(1.3vw, 2.2vh), 48px)';
    return () => {
      root.style.fontSize = '';
      if (theme === undefined) delete root.dataset.theme;
      else root.dataset.theme = theme;
    };
  }, []);

  const invalid = query.error instanceof ApiError && query.error.status === 404;
  const minute = Math.floor(now.getTime() / 60_000);
  const drift = {
    transform: `translate(${(Math.sin(minute * 0.7) * 1.2).toFixed(2)}rem, ${(Math.cos(minute * 0.45) * 0.9).toFixed(2)}rem)`,
  };
  return (
    <main className="qg-backdrop h-dvh cursor-none overflow-hidden bg-background p-10 text-foreground">
      <QGSplash ready={!query.isPending} />
      <div
        className="flex h-full flex-col justify-between gap-8 transition-transform duration-3000"
        style={drift}
      >
        <header className="flex flex-wrap items-start justify-between gap-x-12 gap-y-6">
          <div>
            <h1 className="qg-num text-[9rem] leading-none font-semibold tracking-tight">
              {formatTime(now)}
            </h1>
            <p className="mt-4 text-3xl text-muted-foreground first-letter:uppercase">
              {formatLongDate(now)}
            </p>
          </div>
          {!invalid && query.data?.weather && <Weather weather={query.data.weather} />}
        </header>
        {invalid ? (
          <p className="text-2xl text-muted-foreground">{errorMessage(query.error)}</p>
        ) : (
          query.data && <Cards cards={query.data.cards} />
        )}
        <footer className="flex items-center gap-3 text-sm text-muted-foreground">
          {/* The loader of the app, playing on: it also shows that the screen is alive. */}
          <QGAnimatedMark variant="loader" className="h-10 w-auto" />
          {query.isError && !invalid && 'Senza collegamento: riprovo da solo.'}
        </footer>
      </div>
    </main>
  );
}

function Weather({ weather }: { weather: HomeWeather }) {
  const [first, ...others] = weather.places;
  if (!first?.weather) return null;
  const { current, days } = first.weather;
  const now = describeWeather(current.code);
  const today = days[0];
  return (
    <section aria-label="Meteo" className="text-right">
      <div className="flex items-center justify-end gap-4">
        {createElement(weatherIcon(now.icon, current.isDay), {
          className: 'size-20 text-warning',
          'aria-hidden': true,
        })}
        <p className="qg-num text-7xl font-semibold">{temperature(current.temperature)}</p>
      </div>
      <p className="mt-2 text-xl text-muted-foreground">
        {first.name} · {now.label}
        {today && (
          <span className="qg-num">
            {' · '}
            {temperature(today.min)} / {temperature(today.max)}
          </span>
        )}
      </p>
      {others.slice(0, 3).map(
        (place) =>
          place.weather && (
            <p key={place.id} className="qg-num text-lg text-muted-foreground">
              {place.name} {temperature(place.weather.current.temperature)}
            </p>
          ),
      )}
    </section>
  );
}

function Cards({ cards }: { cards: ScreenCard[] }) {
  const turns = Math.ceil(cards.length / CARDS_PER_TURN);
  const [turn, setTurn] = useState(0);
  useEffect(() => {
    if (turns < 2) return;
    const timer = window.setInterval(() => {
      setTurn((current) => current + 1);
    }, TURN_MS);
    return () => {
      window.clearInterval(timer);
    };
  }, [turns]);
  const start = turns === 0 ? 0 : (turn % turns) * CARDS_PER_TURN;
  const shown = cards.slice(start, start + CARDS_PER_TURN);
  return (
    <ul
      key={start}
      aria-label="Riquadri"
      className="grid min-h-0 gap-5"
      style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(16rem, 1fr))' }}
    >
      {shown.map((card) => (
        <li key={card.id} className="qg-fade-up overflow-hidden rounded-2xl border bg-card p-5">
          <h2 className="mb-3 text-lg font-semibold text-primary">{card.title}</h2>
          <ul className="space-y-2">
            {card.lines.map((item, index) => (
              <Line key={index} item={item} />
            ))}
          </ul>
          {card.more > 0 && (
            <p className="qg-num mt-2 text-sm text-muted-foreground">e altri {card.more}</p>
          )}
        </li>
      ))}
    </ul>
  );
}

const TONES: Record<ScreenLine['tone'], string> = {
  normal: '',
  good: 'text-success',
  bad: 'text-destructive',
  muted: 'text-muted-foreground',
};

function Line({ item }: { item: ScreenLine }) {
  return (
    <li className="flex items-baseline justify-between gap-4">
      {item.status !== null && (
        <span className="self-center">
          <QGServiceDot status={item.status} className="size-3" />
          {item.status === 'up' && <span className="sr-only">Attivo</span>}
        </span>
      )}
      <div className="min-w-0 flex-1">
        <p className={cn('truncate text-lg', item.value === null && TONES[item.tone])}>
          {item.text}
        </p>
        {item.label !== null && (
          <p className="qg-num text-sm text-muted-foreground">{item.label}</p>
        )}
      </div>
      {item.value !== null && (
        <p className={cn('qg-num shrink-0 text-lg font-medium', TONES[item.tone])}>{item.value}</p>
      )}
    </li>
  );
}
