import { ArrowRight, ShieldAlert } from 'lucide-react';
import { Link } from 'react-router';
import type { HomeData, HomeWidgetId } from '@qg/shared';
import { QueryState } from '@/components/query-state';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { useSecurityStatus } from '@/features/auth/api';
import { formatLongDate, formatTime, greetingFor } from '@/lib/format';
import { StaggerItem } from '@/lib/motion';
import { ResumeTile } from '@/features/books/resume-tile';
import { useNow } from '@/lib/use-now';
import { cn } from '@/lib/utils';
import { useHome } from './api';
import { profileWidgets, useDeviceProfile } from './device-profile';
import { AskName } from './name-form';
import {
  AgendaWidget,
  CaptureWidget,
  ExpensesWidget,
  HabitsWidget,
  HomelabWidget,
  MarketsWidget,
  OnThisDayWidget,
  ReadingWidget,
  ReviewWidget,
  TasksWidget,
  WeatherWidget,
  WalletWidget,
  WorkWidget,
} from './widgets';
import { MonthWidget } from './month-widget';
import { TodayHighlights } from './today-highlights';
import { QGEmpty } from '@/components/qg-motion';

/** "Oggi": the landing page, with the widgets chosen in Impostazioni → Home. */
export function HomePage() {
  const now = useNow();
  const security = useSecurityStatus();
  const home = useHome();

  return (
    <div className="space-y-6">
      <header className="flex items-baseline justify-between gap-4">
        <div className="min-w-0">
          <h1 className="qg-greeting break-words">
            {greetingFor(now)}
            {home.data?.userName && (
              <>
                {' '}
                {/* On phones the name has its own line. */}
                <span className="block md:inline">{home.data.userName},</span>
              </>
            )}
          </h1>
          <p className="qg-num mt-1 text-muted-foreground first-letter:uppercase">
            {formatLongDate(now)}
          </p>
        </div>
        <p className="qg-clock shrink-0" aria-label={`Sono le ${formatTime(now)}`}>
          {formatTime(now)}
        </p>
      </header>

      {home.data?.userName === null && <AskName />}
      <ResumeTile />

      {security.data && !security.data.totpEnabled && (
        <Card className="border-warning/40 bg-warning/5">
          <CardHeader className="flex flex-row items-start gap-3">
            <ShieldAlert className="mt-0.5 size-5 shrink-0 text-warning" aria-hidden />
            <div className="space-y-1">
              <CardTitle>Proteggi l&apos;accesso</CardTitle>
              <CardDescription>
                Il sito è raggiungibile da internet: attiva la verifica in due passaggi, così una
                password rubata non basta per entrare.
              </CardDescription>
            </div>
          </CardHeader>
          <CardContent>
            <Button asChild>
              <Link to="/impostazioni/sicurezza">
                Attiva la verifica in due passaggi
                <ArrowRight aria-hidden />
              </Link>
            </Button>
          </CardContent>
        </Card>
      )}

      <QueryState
        query={home}
        label="la giornata"
        skeleton={
          <div
            role="status"
            aria-label="Caricamento in corso"
            className="grid gap-4 md:grid-cols-2"
          >
            <Skeleton className="h-24 md:col-span-2" />
            <Skeleton className="h-48" />
            <Skeleton className="h-48" />
          </div>
        }
      >
        {(data) => <Widgets home={data} />}
      </QueryState>
    </div>
  );
}

const WIDE_WIDGETS = new Set<HomeWidgetId>(['capture', 'onThisDay']);

function Widgets({ home }: { home: HomeData }) {
  const visible = profileWidgets(home, useDeviceProfile()).filter((widget) => widget.visible);
  if (visible.length === 0) {
    return (
      <div className="space-y-4">
        <TodayHighlights home={home} />
        <QGEmpty className="rounded-xl border border-dashed px-4 py-10 text-center text-sm text-muted-foreground">
          <p>
            Hai nascosto tutti i riquadri.{' '}
            <Link to="/impostazioni/home" className="underline underline-offset-2">
              Scegli cosa mostrare
            </Link>
            .
          </p>
        </QGEmpty>
      </div>
    );
  }
  const render: Record<HomeWidgetId, () => React.ReactNode> = {
    capture: () => <CaptureWidget home={home} />,
    weather: () => <WeatherWidget />,
    agenda: () => <AgendaWidget home={home} />,
    calendar: () => <MonthWidget today={home.date} />,
    tasks: () => <TasksWidget home={home} />,
    habits: () => <HabitsWidget home={home} />,
    review: () => <ReviewWidget home={home} />,
    markets: () => <MarketsWidget />,
    work: () => <WorkWidget />,
    wallet: () => <WalletWidget />,
    onThisDay: () => <OnThisDayWidget home={home} />,
    expenses: () => <ExpensesWidget home={home} />,
    homelab: () => <HomelabWidget home={home} />,
    reading: () => <ReadingWidget home={home} />,
  };
  return (
    <div className="space-y-4">
      <TodayHighlights home={home} />
      {/* Three columns once the page is wide enough (a big screen or a compact sidebar). */}
      <div className="grid gap-4 md:grid-cols-2 @5xl:grid-cols-3">
        {visible.map((widget, index) => (
          <StaggerItem
            key={widget.id}
            index={index}
            // The cards fill their cell; capture and "one year ago" take the whole row.
            className={cn('grid', WIDE_WIDGETS.has(widget.id) && 'md:col-span-2 @5xl:col-span-3')}
          >
            {render[widget.id]()}
          </StaggerItem>
        ))}
      </div>
    </div>
  );
}
