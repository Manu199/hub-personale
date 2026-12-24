import FullCalendar, {
  useCalendarController,
  type DateSelectInfo,
  type DatesSetInfo,
  type EventChangeInfo,
  type EventClickInfo,
  type EventInput,
} from '@fullcalendar/react';
import dayGridPlugin from '@fullcalendar/react/daygrid';
import interactionPlugin from '@fullcalendar/react/interaction';
import listPlugin from '@fullcalendar/react/list';
import itLocale from '@fullcalendar/react/locales/it';
import breezyTheme from '@fullcalendar/react/themes/breezy';
import timeGridPlugin from '@fullcalendar/react/timegrid';
import '@fullcalendar/react/skeleton.css';
import '@fullcalendar/react/themes/breezy/theme.css';
import { useQueryClient } from '@tanstack/react-query';
import {
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  Filter,
  GraduationCap,
  ListChecks,
  MoreHorizontal,
  Palette,
  Plus,
  Trash2,
} from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import { toast } from 'sonner';
import {
  addDays,
  APP_TIMEZONE,
  eventDetailSchema,
  taskSchema,
  type Calendar,
  type EditScope,
  type EventOccurrence,
  type SchoolEvent,
  type TaskOccurrence,
} from '@qg/shared';
import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { useSchoolEvents, useSchoolStatus } from '@/features/school/api';
import { SCHOOL_KINDS, schoolEventTitle } from '@/features/school/kinds';
import { readableOn } from '@/lib/readable-on';
import { SchoolEventDialog } from '@/features/school/school-event-dialog';
import { SchoolSyncStatus } from '@/features/school/school-sync-status';
import { TaskDialog } from '@/features/tasks/task-dialog';
import { apiRequest, errorMessage } from '@/lib/api';
import { formatTime } from '@/lib/format';
import { fromRomeInputValue, romeToday, toRomeInputValue } from '@/lib/rome-time';
import { usePersistentState } from '@/lib/use-persistent-state';
import { calendarKeys, useCalendars, useOccurrences, useUpdateEvent } from './api';
import { CalendarsDialog } from './calendars-dialog';
import { EventDialog, type EventDialogTarget } from './event-dialog';
import { ScopeDialog } from './scope-dialog';
import { taskKeys } from '@/features/tasks/api';

const VIEWS = [
  { id: 'dayGridMonth', label: 'Mese' },
  { id: 'timeGridWeek', label: 'Settimana' },
  { id: 'timeGridDay', label: 'Giorno' },
  { id: 'listWeek', label: 'Agenda' },
] as const;
type ViewId = (typeof VIEWS)[number]['id'];

const PLUGINS = [dayGridPlugin, timeGridPlugin, listPlugin, interactionPlugin, breezyTheme];

/** Phones open on the agenda, larger screens on the month. */
function defaultView(): ViewId {
  return typeof window !== 'undefined' && window.matchMedia('(max-width: 767px)').matches
    ? 'listWeek'
    : 'dayGridMonth';
}

/** What a FullCalendar event stands for. */
type EventProps =
  | { kind: 'event'; occurrence: EventOccurrence }
  | { kind: 'task'; task: TaskOccurrence }
  | { kind: 'school'; event: SchoolEvent };

/** Written by the links to a day or an event, dropped once they are open. */
const LINK_PARAMS = ['data', 'evento', 'ricorrenza', 'registro'];

interface PendingMove {
  occurrence: EventOccurrence;
  timing: { allDay: boolean; start: string; end: string };
  revert: () => void;
}

export function CalendarPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const [initialDate] = useState(() => {
    const date = searchParams.get('data') ?? '';
    return /^\d{4}-\d{2}-\d{2}$/.test(date) ? date : undefined;
  });
  const [view, setView] = usePersistentState<ViewId>('qg.calendar.view', defaultView(), (value) =>
    VIEWS.some((item) => item.id === value),
  );
  const [hidden, setHidden] = usePersistentState<number[]>(
    'qg.calendar.hidden',
    [],
    (value) => Array.isArray(value) && value.every((item) => typeof item === 'number'),
  );
  const [showTasks, setShowTasks] = usePersistentState<boolean>(
    'qg.calendar.tasks',
    true,
    (value) => typeof value === 'boolean',
  );
  const [showSchool, setShowSchool] = usePersistentState<boolean>(
    'qg.calendar.school',
    true,
    (value) => typeof value === 'boolean',
  );
  const [range, setRange] = useState<{ from: string; to: string } | null>(null);
  // A link from the Home opens its event at once.
  const [dialog, setDialog] = useState<EventDialogTarget | null>(() => {
    const uid = searchParams.get('evento');
    return uid ? { kind: 'edit', uid, recurrenceId: searchParams.get('ricorrenza') } : null;
  });
  const [taskUid, setTaskUid] = useState<string | null>(null);
  const [schoolId, setSchoolId] = useState<number | null>(() => {
    const id = Number(searchParams.get('registro'));
    return Number.isInteger(id) && id > 0 ? id : null;
  });
  const [managing, setManaging] = useState(false);
  const [pendingMove, setPendingMove] = useState<PendingMove | null>(null);

  // The address is only the way in: a reload must not open the same event again.
  useEffect(() => {
    if (!LINK_PARAMS.some((name) => searchParams.has(name))) return;
    const rest = new URLSearchParams(searchParams);
    for (const name of LINK_PARAMS) rest.delete(name);
    setSearchParams(rest, { replace: true });
  }, [searchParams, setSearchParams]);

  const controller = useCalendarController();
  const calendars = useCalendars();
  const occurrences = useOccurrences(range);
  const schoolStatus = useSchoolStatus();
  const schoolConfigured = schoolStatus.data?.configured === true;
  const schoolEvents = useSchoolEvents(range, schoolConfigured && showSchool);
  const update = useUpdateEvent();
  const queryClient = useQueryClient();

  const colors = useMemo(
    () => new Map((calendars.data ?? []).map((calendar) => [calendar.id, calendar.color])),
    [calendars.data],
  );

  const events = useMemo<EventInput[]>(() => {
    const data = occurrences.data;
    if (!data) return [];
    const result: EventInput[] = data.events
      .filter((item) => !hidden.includes(item.calendarId))
      .map((item) => {
        const color = colors.get(item.calendarId) ?? 'var(--muted-foreground)';
        return {
          id: item.key,
          title: item.title,
          start: item.start,
          end: item.end,
          allDay: item.allDay,
          color,
          contrastColor: readableOn(color),
          className: 'qg-event',
          extendedProps: { kind: 'event', occurrence: item },
        };
      });
    if (showTasks) {
      for (const task of data.tasks) {
        result.push({
          id: task.key,
          title: `${task.completed ? '✓' : '☐'} ${task.title}`,
          start: task.start,
          allDay: task.allDay,
          color: 'var(--muted-foreground)',
          contrastColor: 'var(--foreground)',
          className: task.completed ? 'qg-event qg-task qg-task-done' : 'qg-event qg-task',
          durationEditable: false,
          extendedProps: { kind: 'task', task },
        });
      }
    }
    if (schoolConfigured && showSchool) {
      // Read-only: they change in the register, never here.
      for (const item of schoolEvents.data ?? []) {
        result.push({
          id: `school-${String(item.id)}`,
          title: schoolEventTitle(item),
          start: item.start,
          end: item.end,
          allDay: item.allDay,
          color: SCHOOL_KINDS[item.kind].color,
          className: 'qg-event qg-school',
          editable: false,
          extendedProps: { kind: 'school', event: item },
        });
      }
    }
    return result;
  }, [
    occurrences.data,
    hidden,
    showTasks,
    colors,
    schoolConfigured,
    showSchool,
    schoolEvents.data,
  ]);

  const onDatesSet = (info: DatesSetInfo) => {
    // Named time zone: the strings carry Italian dates.
    const from = info.startStr.slice(0, 10);
    const to = info.endStr.slice(0, 10);
    setRange((current) => (current?.from === from && current.to === to ? current : { from, to }));
  };

  const onSelect = (info: DateSelectInfo) => {
    setDialog({
      kind: 'new',
      slot: info.allDay
        ? { allDay: true, start: info.startStr.slice(0, 10), end: info.endStr.slice(0, 10) }
        : { allDay: false, start: info.startStr, end: info.endStr },
    });
  };

  const onEventClick = (info: EventClickInfo) => {
    info.jsEvent.preventDefault();
    const props = info.event.extendedProps as EventProps;
    if (props.kind === 'task') setTaskUid(props.task.uid);
    else if (props.kind === 'school') setSchoolId(props.event.id);
    else
      setDialog({
        kind: 'edit',
        uid: props.occurrence.uid,
        recurrenceId: props.occurrence.recurrenceId,
      });
  };

  /** Drag & drop or resize: saved straight away (recurring events ask which occurrences). */
  const onEventChange = (info: EventChangeInfo) => {
    const props = info.event.extendedProps as EventProps;
    if (props.kind === 'school') {
      info.revert();
      return;
    }
    const allDay = info.event.allDay;
    const start = allDay ? info.event.startStr.slice(0, 10) : info.event.startStr;
    if (props.kind === 'task') {
      void moveTask(props.task.uid, allDay, start).catch((error: unknown) => {
        info.revert();
        toast.error(errorMessage(error));
      });
      return;
    }
    const end = info.event.endStr
      ? allDay
        ? info.event.endStr.slice(0, 10)
        : info.event.endStr
      : allDay
        ? addDays(start, 1)
        : new Date(Date.parse(start) + 60 * 60_000).toISOString();
    const move: PendingMove = {
      occurrence: props.occurrence,
      timing: { allDay, start, end },
      revert: info.revert,
    };
    if (props.occurrence.recurring) setPendingMove(move);
    else void saveMove(move, 'all');
  };

  const saveMove = async (move: PendingMove, scope: EditScope) => {
    setPendingMove(null);
    try {
      const { event } = await apiRequest(
        `/api/calendar/events/${encodeURIComponent(move.occurrence.uid)}`,
        eventDetailSchema,
      );
      await update.mutateAsync({
        uid: event.uid,
        input: {
          calendarId: event.calendarId,
          title: scope === 'this' ? move.occurrence.title : event.title,
          description: scope === 'this' ? move.occurrence.description : event.description,
          location: scope === 'this' ? move.occurrence.location : event.location,
          reminders: scope === 'this' ? move.occurrence.reminders : event.reminders,
          rrule: event.rrule,
          ...move.timing,
          scope,
          recurrenceId: move.occurrence.recurrenceId,
          expectedSequence: event.sequence,
        },
      });
      toast.success('Evento spostato.');
    } catch (error) {
      move.revert();
      toast.error(errorMessage(error));
    }
  };

  const moveTask = async (uid: string, allDay: boolean, start: string) => {
    const task = await apiRequest(`/api/tasks/${encodeURIComponent(uid)}`, taskSchema);
    await apiRequest(`/api/tasks/${encodeURIComponent(uid)}`, taskSchema, {
      method: 'PUT',
      body: {
        title: task.title,
        notes: task.notes,
        priority: task.priority as 0 | 1 | 2 | 3,
        project: task.project,
        reminders: task.reminders,
        completed: task.completedAt !== null,
        dueDate: allDay ? start : null,
        dueAt: allDay ? null : new Date(start).toISOString(),
      },
    });
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: calendarKeys.all }),
      queryClient.invalidateQueries({ queryKey: taskKeys.all }),
    ]);
    toast.success('Scadenza spostata.');
  };

  const newEvent = () => {
    const today = romeToday();
    const date = range && (today < range.from || today >= range.to) ? range.from : today;
    setDialog({
      kind: 'new',
      slot: { allDay: false, ...nextHourSlot(date) },
    });
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="qg-display">Calendario</h1>
        <div className="flex items-center gap-2">
          <CalendarFilter
            calendars={calendars.data ?? []}
            hidden={hidden}
            onHiddenChange={setHidden}
            showTasks={showTasks}
            onShowTasksChange={setShowTasks}
            school={schoolConfigured ? { show: showSchool, onChange: setShowSchool } : null}
          />
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button variant="outline" size="icon" aria-label="Altre azioni del calendario">
                <MoreHorizontal aria-hidden />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              <DropdownMenuItem onSelect={() => setManaging(true)}>
                <Palette aria-hidden />
                Gestisci calendari
              </DropdownMenuItem>
              <DropdownMenuItem asChild>
                <Link to="/attivita">
                  <ListChecks aria-hidden />
                  Attività
                </Link>
              </DropdownMenuItem>
              <DropdownMenuItem asChild>
                <Link to="/calendario/orario">
                  <GraduationCap aria-hidden />
                  Orario scuola
                </Link>
              </DropdownMenuItem>
              <DropdownMenuItem asChild>
                <Link to="/calendario/cestino">
                  <Trash2 aria-hidden />
                  Cestino
                </Link>
              </DropdownMenuItem>
              <DropdownMenuItem asChild>
                <Link to="/impostazioni/calendario">
                  <CalendarDays aria-hidden />
                  Feed per il telefono
                </Link>
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
          <Button onClick={newEvent}>
            <Plus aria-hidden />
            Nuovo
          </Button>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <div className="flex items-center gap-1">
          <Button variant="outline" onClick={() => controller.today()}>
            Oggi
          </Button>
          <Button
            variant="ghost"
            size="icon"
            aria-label="Periodo precedente"
            onClick={() => controller.prev()}
          >
            <ChevronLeft aria-hidden />
          </Button>
          <Button
            variant="ghost"
            size="icon"
            aria-label="Periodo successivo"
            onClick={() => controller.next()}
          >
            <ChevronRight aria-hidden />
          </Button>
        </div>
        <h2
          className="order-first w-full text-lg font-medium first-letter:uppercase sm:order-none sm:w-auto sm:min-w-0 sm:flex-1 sm:truncate"
          aria-live="polite"
        >
          {controller.view?.title ?? ''}
        </h2>
        <Select
          value={view}
          onValueChange={(next) => {
            setView(next as ViewId);
            controller.changeView(next);
          }}
        >
          <SelectTrigger aria-label="Vista" className="ml-auto w-36">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {VIEWS.map((item) => (
              <SelectItem key={item.id} value={item.id}>
                {item.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>

      {schoolStatus.data && <SchoolSyncStatus state={schoolStatus.data} />}

      {schoolEvents.isError && (
        <p className="text-sm text-destructive" role="alert">
          Impossibile caricare gli eventi del registro: {errorMessage(schoolEvents.error)}
        </p>
      )}

      {occurrences.isError && (
        <p className="text-sm text-destructive" role="alert">
          Impossibile caricare gli eventi: {errorMessage(occurrences.error)}
        </p>
      )}

      <div
        className="qg-calendar"
        data-no-swipe
        data-view={view}
        aria-busy={occurrences.isFetching || schoolEvents.isFetching}
      >
        <FullCalendar
          controller={controller}
          plugins={PLUGINS}
          locale={itLocale}
          timeZone={APP_TIMEZONE}
          initialView={view}
          {...(initialDate ? { initialDate } : {})}
          headerToolbar={false}
          listDaysClass="qg-agenda"
          listDayClass="qg-agenda-day"
          listDayHeaderClass="qg-agenda-day-header"
          listDayBodyClass="qg-agenda-day-body"
          listItemEventTimeClass="qg-agenda-time"
          listDayAltFormat={{ day: 'numeric', month: 'short' }}
          height={view === 'listWeek' ? 'auto' : 'max(32rem, calc(100dvh - 15rem))'}
          firstDay={1}
          nowIndicator
          scrollTime="07:00:00"
          dayMaxEvents
          editable
          selectable
          selectMirror
          longPressDelay={350}
          events={events}
          datesSet={onDatesSet}
          select={onSelect}
          eventClick={onEventClick}
          eventDrop={onEventChange}
          eventResize={onEventChange}
          eventDidMount={(info) => {
            // Screen readers announce what the event is, not just "button".
            const start = info.event.start;
            const when =
              info.event.allDay || !start ? 'tutto il giorno' : `alle ${formatTime(start)}`;
            info.el.setAttribute('aria-label', `${info.event.title}, ${when}`);
          }}
          noEventsText="Nessun evento in questo periodo."
        />
      </div>

      {dialog && <EventDialog target={dialog} onClose={() => setDialog(null)} />}
      {taskUid && <TaskDialog uid={taskUid} onClose={() => setTaskUid(null)} />}
      {schoolId !== null && <SchoolEventDialog id={schoolId} onClose={() => setSchoolId(null)} />}
      {managing && <CalendarsDialog onClose={() => setManaging(false)} />}
      {pendingMove && (
        <ScopeDialog
          action="edit"
          onCancel={() => {
            pendingMove.revert();
            setPendingMove(null);
          }}
          onChoose={(scope) => void saveMove(pendingMove, scope)}
        />
      )}
    </div>
  );
}

/** The next full hour on `date` (today: from now; other days: 09:00), one hour long. */
function nextHourSlot(date: string): { start: string; end: string } {
  const now = new Date();
  const hour =
    date === romeToday(now) ? Math.min(23, Number(toRomeInputValue(now).slice(11, 13)) + 1) : 9;
  const start =
    fromRomeInputValue(`${date}T${String(hour).padStart(2, '0')}:00`) ?? now.toISOString();
  return { start, end: new Date(Date.parse(start) + 60 * 60_000).toISOString() };
}

function CalendarFilter({
  calendars,
  hidden,
  onHiddenChange,
  showTasks,
  onShowTasksChange,
  school,
}: {
  calendars: Calendar[];
  hidden: number[];
  onHiddenChange: (hidden: number[]) => void;
  showTasks: boolean;
  onShowTasksChange: (show: boolean) => void;
  /** The register's events (null while the register is not connected). */
  school: { show: boolean; onChange: (show: boolean) => void } | null;
}) {
  const active = hidden.length > 0 || !showTasks || (school !== null && !school.show);
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          variant={active ? 'secondary' : 'outline'}
          size="icon"
          aria-label="Calendari visibili"
        >
          <Filter aria-hidden />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-56">
        <DropdownMenuLabel>Mostra</DropdownMenuLabel>
        {calendars.map((calendar) => (
          <DropdownMenuCheckboxItem
            key={calendar.id}
            checked={!hidden.includes(calendar.id)}
            onSelect={(event) => event.preventDefault()}
            onCheckedChange={(checked) =>
              onHiddenChange(
                checked ? hidden.filter((id) => id !== calendar.id) : [...hidden, calendar.id],
              )
            }
          >
            <span
              className="size-2.5 rounded-full"
              style={{ backgroundColor: calendar.color }}
              aria-hidden
            />
            {calendar.name}
          </DropdownMenuCheckboxItem>
        ))}
        <DropdownMenuSeparator />
        <DropdownMenuCheckboxItem
          checked={showTasks}
          onSelect={(event) => event.preventDefault()}
          onCheckedChange={(checked) => onShowTasksChange(checked)}
        >
          Attività con scadenza
        </DropdownMenuCheckboxItem>
        {school && (
          <DropdownMenuCheckboxItem
            checked={school.show}
            onSelect={(event) => event.preventDefault()}
            onCheckedChange={(checked) => school.onChange(checked)}
          >
            Registro scolastico
          </DropdownMenuCheckboxItem>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
