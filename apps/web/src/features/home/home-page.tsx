import { CardsSkeleton } from '@/components/skeletons';
import {
  DndContext,
  closestCenter,
  pointerWithin,
  type CollisionDetection,
  type DragEndEvent,
  type DragStartEvent,
  type DropAnimation,
} from '@dnd-kit/core';
import { SortableContext, arrayMove, rectSortingStrategy, useSortable } from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import { ArrowRight, ShieldAlert } from 'lucide-react';
import * as m from 'motion/react-m';
import { useState, type SyntheticEvent } from 'react';
import { Link } from 'react-router';
import { toast } from 'sonner';
import type { HomeData, HomeWidgetId } from '@qg/shared';
import { QueryState } from '@/components/query-state';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { useSecurityStatus } from '@/features/auth/api';
import { errorMessage } from '@/lib/api';
import { formatLongDate, formatTime, greetingFor } from '@/lib/format';
import { StaggerItem } from '@/lib/motion';
import { ResumeTile } from '@/features/books/resume-tile';
import { DragLayer } from '@/components/drag-layer';
import { dragEnded, dragStarted, useHoldToDragSensors } from '@/lib/drag';
import { useNow } from '@/lib/use-now';
import { cn } from '@/lib/utils';
import { useHome, useSaveHomeWidgets } from './api';
import { profileWidgets, useDeviceProfile, withOrder } from './device-profile';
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
import { CuriositiesWidget } from './curiosities-widget';
import { MonthWidget } from './month-widget';
import { NeedsWidget } from './needs-widget';
import { WeekWidget } from './week-widget';
import { TodayHighlights } from './today-highlights';
import { QGEmpty, QGSwapText } from '@/components/qg-motion';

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
            <QGSwapText text={greetingFor(now)} />
            {/* The line of the name, before it is known. */}
            {home.isPending && <span className="block md:hidden">&nbsp;</span>}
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
                Con la verifica in due passaggi una password rubata non basta per entrare.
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

      {/* The security card above comes first, or it would push the widgets down. */}
      {security.isPending ? (
        <CardsSkeleton cards={4} lines={4} className="grid gap-4 md:grid-cols-2" />
      ) : (
        <QueryState
          query={home}
          label="la giornata"
          skeleton={<CardsSkeleton cards={4} lines={4} className="grid gap-4 md:grid-cols-2" />}
        >
          {(data) => <Widgets home={data} />}
        </QueryState>
      )}
    </div>
  );
}

const WIDE_WIDGETS = new Set<HomeWidgetId>(['capture', 'onThisDay']);

/** On release the small card grows back to its size while it flies to its new place. */
const dropAnimation: DropAnimation = {
  duration: 240,
  easing: 'cubic-bezier(0.22, 1, 0.36, 1)',
  sideEffects: ({ dragOverlay }) => {
    const card = dragOverlay.node.firstElementChild;
    if (card instanceof HTMLElement) {
      card.style.transition = 'transform 240ms cubic-bezier(0.22, 1, 0.36, 1)';
      card.style.transform = 'none';
    }
    return undefined;
  },
};

/** The card under the finger first; between cards, the nearest one. */
const collision: CollisionDetection = (args) => {
  const hits = pointerWithin(args);
  return hits.length > 0 ? hits : closestCenter(args);
};

function Widgets({ home }: { home: HomeData }) {
  const deviceProfile = useDeviceProfile();
  const all = profileWidgets(home, deviceProfile);
  const visible = all.filter((widget) => widget.visible);
  const ids = visible.map((widget) => widget.id);
  const key = ids.join(',');
  const [order, setOrder] = useState(ids);
  const [synced, setSynced] = useState(key);
  const [active, setActive] = useState<HomeWidgetId | null>(null);
  // How the picked card shrinks under the finger, so it does not cover the page.
  const [lift, setLift] = useState({ scale: 1, origin: '50% 0' });
  const save = useSaveHomeWidgets();
  const sensors = useHoldToDragSensors();
  if (key !== synced && active === null) {
    // The layout changed elsewhere (settings, another device): follow it.
    setSynced(key);
    setOrder(ids);
  }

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
    week: () => <WeekWidget home={home} />,
    needs: () => <NeedsWidget home={home} />,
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
    curiosities: () => <CuriositiesWidget />,
  };
  const shown = order.filter((id) => ids.includes(id));

  const onStart = ({ active: picked, activatorEvent }: DragStartEvent) => {
    dragStarted();
    // dnd-kit measures the card only after this event: read it from the page.
    const target = activatorEvent.target;
    const rect =
      target instanceof Element
        ? target.closest('[data-home-card]')?.getBoundingClientRect()
        : undefined;
    if (rect) {
      const point =
        activatorEvent instanceof MouseEvent
          ? activatorEvent
          : (activatorEvent as TouchEvent | null)?.touches[0];
      const x = point ? point.clientX - rect.left : rect.width / 2;
      const y = point ? point.clientY - rect.top : 0;
      // At most about 160 px tall and never above 60%: big cards (weather, calendar) shrink most.
      setLift({
        scale: Math.min(0.6, 160 / rect.height),
        origin: `${String(Math.round(x))}px ${String(Math.round(y))}px`,
      });
    }
    setActive(picked.id as HomeWidgetId);
  };
  const onEnd = ({ active: moved, over }: DragEndEvent) => {
    dragEnded();
    setActive(null);
    const from = shown.indexOf(moved.id as HomeWidgetId);
    const to = over ? shown.indexOf(over.id as HomeWidgetId) : -1;
    if (from < 0 || to < 0 || from === to) return;
    const next = arrayMove(shown, from, to);
    setOrder(next);
    const profile = home.profiles.some((item) => item.id === deviceProfile) ? deviceProfile : null;
    save.mutate(
      { profile, widgets: withOrder(all, next) },
      {
        onError: (error) => {
          toast.error(errorMessage(error));
          setOrder(ids);
        },
      },
    );
  };
  const onCancel = () => {
    dragEnded();
    setActive(null);
    setOrder(ids);
  };

  return (
    <div className="space-y-4">
      <TodayHighlights home={home} />
      <DndContext
        sensors={sensors}
        collisionDetection={collision}
        onDragStart={onStart}
        onDragEnd={onEnd}
        onDragCancel={onCancel}
      >
        <SortableContext items={shown} strategy={rectSortingStrategy}>
          {/* Three columns once the page is wide enough (a big screen or a compact sidebar). */}
          <div className="grid gap-4 md:grid-cols-2 @5xl:grid-cols-3">
            {shown.map((id, index) => (
              <SortableWidget key={id} id={id} index={index} moving={active !== null}>
                {render[id]()}
              </SortableWidget>
            ))}
          </div>
        </SortableContext>
        <DragLayer dropAnimation={dropAnimation}>
          {active && (
            <m.div
              initial={{ scale: 1 }}
              animate={{ scale: lift.scale, rotate: -1.5 }}
              transition={{ type: 'spring', stiffness: 420, damping: 30 }}
              style={{ transformOrigin: lift.origin }}
              data-widget={active}
              className="grid h-full cursor-grabbing rounded-xl shadow-2xl"
            >
              {render[active]()}
            </m.div>
          )}
        </DragLayer>
      </DndContext>
      <p className="text-center text-xs text-muted-foreground">
        Tieni premuto un riquadro e trascinalo per cambiare l&apos;ordine.
      </p>
    </div>
  );
}

/** A Home card that can be held and dragged to a new place. */
function SortableWidget({
  id,
  index,
  moving,
  children,
}: {
  id: HomeWidgetId;
  index: number;
  moving: boolean;
  children: React.ReactNode;
}) {
  const { setNodeRef, listeners, isDragging, transform, transition } = useSortable({ id });
  // A dialog opened by a card bubbles here through React, but is not inside it.
  const press = (name: 'onMouseDown' | 'onTouchStart') => (event: SyntheticEvent) => {
    if (event.target instanceof Node && event.currentTarget.contains(event.target)) {
      listeners?.[name]?.(event);
    }
  };
  return (
    <StaggerItem
      index={index}
      // The cards fill their cell; capture and "one year ago" take the whole row.
      className={cn(
        'grid',
        WIDE_WIDGETS.has(id) && 'md:col-span-2 @5xl:col-span-3',
        id === 'needs' && '@5xl:col-span-2',
      )}
    >
      {/* Three layers, each with its own transform: entrance, shift while dragging, wiggle. No
          iOS callout or text selection on a long press: it picks the card up instead. */}
      {/* eslint-disable-next-line jsx-a11y-x/no-static-element-interactions */}
      <div
        ref={setNodeRef}
        data-home-card
        data-widget={id}
        onMouseDown={press('onMouseDown')}
        onTouchStart={press('onTouchStart')}
        style={{ transform: CSS.Translate.toString(transform), transition }}
        className="grid touch-manipulation select-none [-webkit-touch-callout:none]"
      >
        <div
          className={cn(
            'grid transition-opacity',
            isDragging && 'rounded-xl opacity-25 outline-2 outline-primary/60 outline-dashed',
            moving && !isDragging && 'qg-wiggle',
          )}
        >
          {children}
        </div>
      </div>
    </StaggerItem>
  );
}
