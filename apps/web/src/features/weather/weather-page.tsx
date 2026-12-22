import {
  Droplets,
  Eye,
  Gauge,
  Navigation,
  Settings2,
  Sun,
  Sunset,
  Thermometer,
  Umbrella,
  Wind,
  type LucideIcon,
} from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { useSearchParams } from 'react-router';
import {
  DEFAULT_WEATHER_PLACE,
  describeWeather,
  uvLabel,
  windDirectionLabel,
  type WeatherDetails,
} from '@qg/shared';
import { QueryState } from '@/components/query-state';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { formatCalendarDate, formatTime } from '@/lib/format';
import { cn } from '@/lib/utils';
import { useWeatherDetails, useWeatherPlaces } from './api';
import { CitiesDialog } from './cities-dialog';
import { temperature, weatherIcon } from './icons';

/** «Meteo»: now, the next 24 hours, ten days and the details of the current hour. */
export function WeatherPage() {
  const [params, setParams] = useSearchParams();
  const place = params.get('citta') ?? DEFAULT_WEATHER_PLACE;
  const [editing, setEditing] = useState(false);
  const places = useWeatherPlaces();
  const weather = useWeatherDetails(place);
  const choose = (id: string) =>
    setParams(id === DEFAULT_WEATHER_PLACE ? {} : { citta: id }, { replace: true });
  return (
    <div className="space-y-6">
      <header className="flex items-center justify-between gap-3">
        <h1 className="qg-display">Meteo</h1>
        <Button variant="outline" onClick={() => setEditing(true)}>
          <Settings2 aria-hidden />
          Gestisci
        </Button>
      </header>
      {/* With one city its name is already above the temperature. */}
      {(places.data?.length ?? 0) > 1 && (
        <ul
          className="scrollbar-none -my-1 flex gap-2 overflow-x-auto p-1"
          aria-label="Città"
          data-no-swipe
        >
          {places.data?.map((item) => (
            <li key={item.id} className="shrink-0">
              <button
                type="button"
                aria-pressed={item.id === place}
                onClick={() => choose(item.id)}
                className={cn(
                  'min-h-9 rounded-full border px-3 text-sm transition-colors focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none',
                  item.id === place
                    ? 'border-primary bg-primary text-primary-foreground'
                    : 'bg-card text-muted-foreground hover:text-foreground',
                )}
              >
                {item.name}
              </button>
            </li>
          ))}
        </ul>
      )}
      {editing && (
        <CitiesDialog
          onClose={() => setEditing(false)}
          onAdded={choose}
          onRemoved={(id) => {
            if (id === place) choose(DEFAULT_WEATHER_PLACE);
          }}
        />
      )}
      <QueryState query={weather} label="il meteo" skeleton={<WeatherSkeleton />}>
        {(data) => <WeatherContent data={data} />}
      </QueryState>
    </div>
  );
}

function WeatherSkeleton() {
  return (
    <div role="status" aria-label="Caricamento in corso" className="space-y-4">
      <Skeleton className="mx-auto h-40 w-64" />
      <Skeleton className="h-32 w-full" />
      <Skeleton className="h-80 w-full" />
    </div>
  );
}

function WeatherContent({ data }: { data: WeatherDetails }) {
  const now = describeWeather(data.current.code);
  const today = data.days[0];
  return (
    <>
      <section aria-label="Adesso" className="py-4 text-center">
        <p className="text-xl font-medium">{data.location}</p>
        <p className="text-7xl font-extralight tracking-tight qg-num">
          {temperature(data.current.temperature)}
        </p>
        <p className="text-lg text-muted-foreground">{now.label}</p>
        {today && (
          <p className="font-medium qg-num">
            Max {temperature(today.max)} · Min {temperature(today.min)}
          </p>
        )}
        {data.stale && (
          <p className="qg-num mt-2 text-xs text-warning">
            Il servizio meteo non risponde: dati delle {formatTime(new Date(data.updatedAt))}.
          </p>
        )}
      </section>
      <HoursCard hours={data.hours} />
      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
        <DaysCard days={data.days} />
        <DetailTiles data={data} />
      </div>
    </>
  );
}

function SectionCard({
  title,
  icon: Icon,
  children,
  className,
}: {
  title: string;
  icon?: LucideIcon;
  children: ReactNode;
  className?: string;
}) {
  return (
    <Card className={cn('gap-3 py-4', className)}>
      <CardHeader className="px-4">
        <CardTitle className="flex items-center gap-1.5 text-xs font-medium tracking-wide text-muted-foreground uppercase">
          {Icon && <Icon className="size-3.5" aria-hidden />}
          <h2>{title}</h2>
        </CardTitle>
      </CardHeader>
      <CardContent className="px-4">{children}</CardContent>
    </Card>
  );
}

function HoursCard({ hours }: { hours: WeatherDetails['hours'] }) {
  return (
    <SectionCard title="Prossime 24 ore">
      <ul
        className="-mx-1 flex gap-1 overflow-x-auto rounded-md pb-1 outline-none focus-visible:ring-2 focus-visible:ring-ring"
        // It scrolls sideways: the arrow keys need it focused.
        // eslint-disable-next-line jsx-a11y-x/no-noninteractive-tabindex
        tabIndex={0}
        aria-label="Previsioni ora per ora"
        data-no-swipe
      >
        {hours.map((hour, index) => {
          const kind = describeWeather(hour.code);
          const Icon = weatherIcon(kind.icon, hour.isDay);
          const rain = hour.precipitationProbability ?? 0;
          return (
            <li
              key={hour.time}
              className="flex min-w-14 flex-col items-center gap-1.5 px-1 text-sm"
            >
              <span className="font-medium">{index === 0 ? 'Ora' : hour.time.slice(11, 13)}</span>
              <Icon
                className={cn('size-6', hour.isDay ? 'text-warning' : 'text-muted-foreground')}
                aria-label={kind.label}
              />
              <span className="h-4 text-xs text-primary qg-num">
                {rain >= 20 ? `${String(rain)}%` : ''}
              </span>
              <span className="font-medium qg-num">{temperature(hour.temperature)}</span>
            </li>
          );
        })}
      </ul>
    </SectionCard>
  );
}

function DaysCard({ days }: { days: WeatherDetails['days'] }) {
  const low = Math.min(...days.map((day) => day.min));
  const high = Math.max(...days.map((day) => day.max));
  const span = Math.max(1, high - low);
  return (
    <SectionCard title="Prossimi 10 giorni">
      <ul className="divide-y" aria-label="Previsioni dei prossimi giorni">
        {days.map((day, index) => {
          const kind = describeWeather(day.code);
          const Icon = weatherIcon(kind.icon);
          const rain = day.precipitationProbability ?? 0;
          const from = ((day.min - low) / span) * 100;
          const to = ((day.max - low) / span) * 100;
          return (
            <li
              key={day.date}
              className="grid grid-cols-[3.5rem_2.5rem_2.5rem_1fr_2.5rem] items-center gap-2 py-2 text-sm"
            >
              <span className="font-medium">
                {index === 0 ? 'Oggi' : formatCalendarDate(day.date).split(' ')[0]}
              </span>
              <span className="flex flex-col items-center">
                <Icon className="size-5 text-warning" aria-label={kind.label} />
                {rain >= 20 && <span className="text-xs text-primary qg-num">{rain}%</span>}
              </span>
              <span className="text-right text-muted-foreground qg-num">
                {temperature(day.min)}
              </span>
              <span className="relative h-1.5 rounded-full bg-muted" aria-hidden>
                <span
                  className="absolute inset-y-0 rounded-full bg-gradient-to-r from-primary to-warning"
                  style={{ left: `${String(from)}%`, right: `${String(100 - to)}%` }}
                />
              </span>
              <span className="font-medium qg-num">{temperature(day.max)}</span>
            </li>
          );
        })}
      </ul>
    </SectionCard>
  );
}

function Tile({
  title,
  icon,
  value,
  children,
}: {
  title: string;
  icon: LucideIcon;
  value: ReactNode;
  children?: ReactNode;
}) {
  return (
    <SectionCard title={title} icon={icon} className="h-full">
      <p className="text-2xl font-medium whitespace-nowrap qg-num">{value}</p>
      {children && <div className="mt-2 text-sm text-muted-foreground">{children}</div>}
    </SectionCard>
  );
}

const number = new Intl.NumberFormat('it-IT', { maximumFractionDigits: 1 });

function DetailTiles({ data }: { data: WeatherDetails }) {
  const { current } = data;
  const today = data.days[0];
  const tomorrow = data.days[1];
  const uv = current.uvIndex ?? today?.uvIndexMax ?? null;
  return (
    <ul className="grid grid-cols-2 content-start gap-3" aria-label="Dettagli">
      {uv !== null && (
        <li>
          <Tile title="Indice UV" icon={Sun} value={Math.round(uv)}>
            <p className="font-medium text-foreground">{uvLabel(uv)}</p>
            <span className="mt-2 block h-1.5 rounded-full bg-gradient-to-r from-success via-warning to-destructive">
              <span
                className="relative -top-0.5 block size-2.5 rounded-full border-2 border-card bg-foreground"
                style={{ marginLeft: `calc(${String(Math.min(uv, 11) / 11)} * (100% - 0.625rem))` }}
              />
            </span>
          </Tile>
        </li>
      )}
      {today?.sunset && (
        <li>
          <Tile title="Tramonto" icon={Sunset} value={today.sunset}>
            Alba {today.sunrise ?? '—'}
            {tomorrow?.sunrise && ` · domani ${tomorrow.sunrise}`}
          </Tile>
        </li>
      )}
      <li>
        <Tile title="Vento" icon={Wind} value={`${String(Math.round(current.windSpeed))} km/h`}>
          <span className="flex items-center gap-1.5">
            <Navigation
              className="size-4 text-primary"
              style={{ transform: `rotate(${String(current.windDirection + 180)}deg)` }}
              aria-hidden
            />
            Da {windDirectionLabel(current.windDirection)} · raffiche{' '}
            {Math.round(current.windGusts)} km/h
          </span>
        </Tile>
      </li>
      <li>
        <Tile
          title="Precipitazioni"
          icon={Umbrella}
          value={`${number.format(today?.precipitationSum ?? 0)} mm`}
        >
          Previste oggi
          {tomorrow?.precipitationSum
            ? ` · domani ${number.format(tomorrow.precipitationSum)} mm`
            : ''}
        </Tile>
      </li>
      <li>
        <Tile title="Percepita" icon={Thermometer} value={temperature(current.apparentTemperature)}>
          {current.apparentTemperature < current.temperature - 1
            ? 'Il vento la fa sembrare più fredda.'
            : current.apparentTemperature > current.temperature + 1
              ? "L'umidità la fa sembrare più calda."
              : 'Simile alla temperatura reale.'}
        </Tile>
      </li>
      <li>
        <Tile title="Umidità" icon={Droplets} value={`${String(Math.round(current.humidity))}%`}>
          {current.dewPoint !== null
            ? `Punto di rugiada ${temperature(current.dewPoint)}`
            : `Nuvolosità ${String(Math.round(current.cloudCover))}%`}
        </Tile>
      </li>
      {current.visibility !== null && (
        <li>
          <Tile
            title="Visibilità"
            icon={Eye}
            value={`${number.format(current.visibility / 1000)} km`}
          >
            {current.visibility >= 10_000
              ? 'Ottima.'
              : current.visibility >= 4000
                ? 'Buona.'
                : 'Ridotta.'}
          </Tile>
        </li>
      )}
      <li>
        <Tile title="Pressione" icon={Gauge} value={`${String(Math.round(current.pressure))} hPa`}>
          Nuvolosità {Math.round(current.cloudCover)}%
        </Tile>
      </li>
    </ul>
  );
}
