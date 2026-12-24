import { FormSkeleton } from '@/components/skeletons';
import { QGExpand } from '@/components/qg-expand';
import { useMemo, useRef, useState } from 'react';
import { ArrowLeft, ClipboardPaste, FileText, Plus, Trash2, X } from 'lucide-react';
import { Link } from 'react-router';
import { toast } from 'sonner';
import {
  TIMETABLE_WEEKDAYS,
  excludedSchoolDays,
  findSchoolBreaks,
  lessonHour,
  lessonPattern,
  parseTimetableText,
  readSchoolGrid,
  retimeLessons,
  weekdaysInPeriod,
  type Calendar,
  type FoundBreak,
  type SchoolGrid,
  type Timetable,
  type TimetableWeekday,
} from '@qg/shared';
import { QGSaving } from '@/components/qg-motion';
import { QueryState } from '@/components/query-state';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from '@/components/ui/alert-dialog';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Checkbox } from '@/components/ui/checkbox';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { QGSaveButton } from '@/components/qg-save-button';
import { errorMessage } from '@/lib/api';
import { useCalendars, useDeleteTimetable, useSaveTimetable, useTimetable } from './api';
import { pdfText } from './pdf-text';

const DAY_NAMES: Record<TimetableWeekday, string> = {
  MO: 'Lunedì',
  TU: 'Martedì',
  WE: 'Mercoledì',
  TH: 'Giovedì',
  FR: 'Venerdì',
};

type Slot = Timetable['slots'][number];
interface Break {
  key: string;
  name: string;
  from: string;
  to: string;
}
interface Draft {
  calendarId: number | null;
  startDate: string;
  endDate: string;
  nationalHolidays: boolean;
  breaks: Break[];
  slots: Slot[];
}

const newKey = () => crypto.randomUUID();

/** Mid-September to early June of the school year in progress (or starting after the summer). */
function defaultPeriod(today: Date): { startDate: string; endDate: string } {
  const year = today.getMonth() >= 6 ? today.getFullYear() : today.getFullYear() - 1;
  return { startDate: `${String(year)}-09-15`, endDate: `${String(year + 1)}-06-10` };
}

const LESSON_MINUTES = { min: 20, max: 180 };
const TOO_LATE = 'Con questi orari le lezioni finirebbero dopo mezzanotte.';

const dayLabel = (date: string) =>
  new Date(`${date}T12:00:00Z`).toLocaleDateString('it-IT', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC',
  });

/** The school timetable: the week's lessons repeated from the first to the last day of school. */
export function TimetablePage() {
  const timetable = useTimetable();
  const calendars = useCalendars();
  return (
    <div className="space-y-5">
      <header className="flex items-center gap-2">
        <Button asChild variant="ghost" size="icon" aria-label="Torna al calendario">
          <Link to="/calendario">
            <ArrowLeft aria-hidden />
          </Link>
        </Button>
        <h1 className="qg-display">Orario scuola</h1>
      </header>
      <QueryState query={timetable} label="l’orario" skeleton={<FormSkeleton fields={5} />}>
        {(saved) => (
          <QueryState query={calendars} label="i calendari" skeleton={<FormSkeleton fields={5} />}>
            {(list) => <TimetableForm saved={saved} calendars={list} />}
          </QueryState>
        )}
      </QueryState>
    </div>
  );
}

function initialDraft(saved: Timetable | null, calendars: Calendar[]): Draft {
  if (saved) {
    return {
      ...saved,
      breaks: saved.breaks.map((item) => ({ ...item, key: newKey() })),
    };
  }
  const school = calendars.find((calendar) => calendar.name === 'Scuola') ?? calendars[0];
  return {
    calendarId: school?.id ?? null,
    ...defaultPeriod(new Date()),
    nationalHolidays: true,
    breaks: [],
    slots: [],
  };
}

function TimetableForm({ saved, calendars }: { saved: Timetable | null; calendars: Calendar[] }) {
  const [draft, setDraft] = useState<Draft>(() => initialDraft(saved, calendars));
  const [reading, setReading] = useState(false);
  // Words of the PDF's table that may or may not be days off: the owner decides.
  const [others, setOthers] = useState<SchoolGrid['others']>([]);
  // When lessons begin and how long one lasts: they work out the hours of every lesson.
  const [hours, setHours] = useState(() => {
    const pattern = lessonPattern(draft.slots);
    return { start: pattern?.start ?? '08:00', minutes: String(pattern?.minutes ?? 60) };
  });
  const [pasting, setPasting] = useState(false);
  const file = useRef<HTMLInputElement>(null);
  const save = useSaveTimetable();
  const remove = useDeleteTimetable();
  const patch = (value: Partial<Draft>) => {
    setDraft((current) => ({ ...current, ...value }));
  };

  const periodValid = draft.startDate !== '' && draft.endDate > draft.startDate;
  const excluded = useMemo(
    () => (periodValid ? excludedSchoolDays(draft) : []),
    [draft, periodValid],
  );
  const schoolDays = periodValid ? weekdaysInPeriod(draft.startDate, draft.endDate) : 0;

  const setSlot = (id: string, value: Partial<Slot>) => {
    patch({ slots: draft.slots.map((slot) => (slot.id === id ? { ...slot, ...value } : slot)) });
  };

  const minutes = Number(hours.minutes);
  const hoursValid =
    hours.start !== '' &&
    Number.isInteger(minutes) &&
    minutes >= LESSON_MINUTES.min &&
    minutes <= LESSON_MINUTES.max;
  /** New hours for the whole week, as soon as the two fields hold something sensible. */
  const changeHours = (value: Partial<typeof hours>) => {
    const next = { ...hours, ...value };
    setHours(next);
    const length = Number(next.minutes);
    if (
      next.start === '' ||
      !Number.isInteger(length) ||
      length < LESSON_MINUTES.min ||
      length > LESSON_MINUTES.max
    ) {
      return;
    }
    const slots = retimeLessons(draft.slots, next.start, length);
    if (slots) patch({ slots });
    else toast.error(TOO_LATE);
  };

  const addSlot = (weekday: TimetableWeekday) => {
    const last = draft.slots
      .filter((slot) => slot.weekday === weekday)
      .map((slot) => slot.end)
      .sort()
      .at(-1);
    const hour = lessonHour(last ?? (hours.start || '08:00'), hoursValid ? minutes : 60, 0);
    if (!hour) {
      toast.error(TOO_LATE);
      return;
    }
    patch({
      slots: [...draft.slots, { id: newKey(), weekday, ...hour, title: '', location: '' }],
    });
  };

  /** Replaces the days written in the text; the others stay. False when nothing was read. */
  const pasteWeek = (text: string): boolean => {
    const { days, unread } = parseTimetableText(text);
    if (days.length === 0 || unread.length > 0) {
      toast.error(
        unread[0] === undefined
          ? 'Scrivi almeno un giorno.'
          : `Non riesco a leggere questa riga: «${unread[0]}».`,
      );
      return false;
    }
    if (!hoursValid) {
      toast.error('Prima scegli inizio e durata delle lezioni.');
      return false;
    }
    const slots: Slot[] = draft.slots.filter(
      (slot) => !days.some((day) => day.weekday === slot.weekday),
    );
    for (const { weekday, hours: lessons } of days) {
      // The same ids in order: the lessons already in the calendar are updated, not made again.
      const known = draft.slots
        .filter((slot) => slot.weekday === weekday)
        .sort((a, b) => a.start.localeCompare(b.start))
        .map((slot) => slot.id);
      for (const [index, lesson] of lessons.entries()) {
        if (!lesson) continue;
        const hour = lessonHour(hours.start, minutes, index);
        if (!hour) {
          toast.error(TOO_LATE);
          return false;
        }
        slots.push({ id: known.shift() ?? newKey(), weekday, ...hour, ...lesson });
      }
    }
    patch({ slots });
    toast.success('Orario compilato: controllalo, poi mettilo nel calendario.');
    return true;
  };

  const copyMonday = () => {
    const monday = draft.slots.filter((slot) => slot.weekday === 'MO');
    patch({
      slots: [
        ...monday,
        ...TIMETABLE_WEEKDAYS.filter((day) => day !== 'MO').flatMap((weekday) => {
          const own = draft.slots.filter((slot) => slot.weekday === weekday);
          return own.length > 0 ? own : monday.map((slot) => ({ ...slot, id: newKey(), weekday }));
        }),
      ],
    });
  };

  const setBreak = (key: string, value: Partial<Break>) => {
    patch({
      breaks: draft.breaks.map((item) => (item.key === key ? { ...item, ...value } : item)),
    });
  };

  const addPeriods = (periods: readonly FoundBreak[], dates: Partial<Draft> = {}) => {
    setDraft((current) => ({
      ...current,
      ...dates,
      breaks: [
        ...current.breaks,
        ...periods
          .filter(
            (item) =>
              !current.breaks.some((known) => known.from === item.from && known.to === item.to),
          )
          .map((item) => ({ ...item, key: newKey() })),
      ].sort((a, b) => a.from.localeCompare(b.from)),
    }));
  };

  const readPdf = async (chosen: File) => {
    if (!periodValid) {
      toast.error('Prima scegli inizio e fine dell’anno scolastico.');
      return;
    }
    setReading(true);
    try {
      const { text, pages } = await pdfText(chosen);
      if (text.trim() === '') {
        toast.error(
          'Il PDF non contiene testo (forse è una scansione): aggiungi le vacanze a mano.',
        );
        return;
      }
      const grid = pages.map((page) => readSchoolGrid(page, draft)).find((item) => item !== null);
      setOthers(grid?.others ?? []);
      const dates = {
        ...(grid?.startDate ? { startDate: grid.startDate } : {}),
        ...(grid?.endDate ? { endDate: grid.endDate } : {}),
      };
      const found = (grid?.breaks ?? findSchoolBreaks(text, draft)).filter(
        (item) => !draft.breaks.some((known) => known.from === item.from && known.to === item.to),
      );
      if (found.length === 0 && !grid) {
        toast.info('Nel PDF non ho trovato date nuove dentro l’anno scolastico.');
        return;
      }
      addPeriods(found, dates);
      toast.success(
        found.length === 1
          ? 'Trovato 1 periodo: controllalo prima di salvare.'
          : `Trovati ${String(found.length)} periodi: controllali prima di salvare.`,
      );
    } catch (error) {
      toast.error(
        error instanceof Error && error.name === 'PasswordException'
          ? 'Il PDF è protetto da password.'
          : 'Non riesco a leggere questo PDF.',
      );
    } finally {
      setReading(false);
    }
  };

  const submit = () => {
    if (draft.calendarId === null) {
      toast.error('Scegli un calendario.');
      return;
    }
    save.mutate(
      {
        calendarId: draft.calendarId,
        startDate: draft.startDate,
        endDate: draft.endDate,
        nationalHolidays: draft.nationalHolidays,
        breaks: draft.breaks.map(({ name, from, to }) => ({ name, from, to })),
        slots: draft.slots,
      },
      {
        onSuccess: () => {
          toast.success(
            `Orario salvato: ${String(draft.slots.length)} lezioni a settimana nel calendario.`,
          );
        },
        onError: (error) => toast.error(errorMessage(error)),
      },
    );
  };

  return (
    <div className="space-y-5">
      <Card className="qg-fade-up">
        <CardHeader>
          <CardTitle>Anno scolastico</CardTitle>
        </CardHeader>
        <CardContent className="grid gap-4 sm:grid-cols-3">
          <div className="space-y-1.5">
            <Label htmlFor="tt-calendar">Calendario</Label>
            <Select
              value={draft.calendarId === null ? '' : String(draft.calendarId)}
              onValueChange={(value) => patch({ calendarId: Number(value) })}
            >
              <SelectTrigger id="tt-calendar" className="w-full">
                <SelectValue placeholder="Scegli" />
              </SelectTrigger>
              <SelectContent>
                {calendars.map((calendar) => (
                  <SelectItem key={calendar.id} value={String(calendar.id)}>
                    {calendar.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="tt-start">Primo giorno</Label>
            <Input
              id="tt-start"
              type="date"
              value={draft.startDate}
              onChange={(event) => patch({ startDate: event.target.value })}
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="tt-end">Ultimo giorno</Label>
            <Input
              id="tt-end"
              type="date"
              value={draft.endDate}
              onChange={(event) => patch({ endDate: event.target.value })}
            />
          </div>
          <div className="flex items-center gap-2 sm:col-span-3">
            <Checkbox
              id="tt-holidays"
              checked={draft.nationalHolidays}
              onCheckedChange={(checked) => patch({ nationalHolidays: checked === true })}
            />
            <Label htmlFor="tt-holidays">
              Niente lezioni nelle festività nazionali (Natale, Pasquetta, 25 aprile…)
            </Label>
          </div>
        </CardContent>
      </Card>

      <Card className="qg-fade-up">
        <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2">
          <CardTitle>Vacanze e giorni senza lezione</CardTitle>
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" disabled={reading} onClick={() => file.current?.click()}>
              {reading ? <QGSaving /> : <FileText aria-hidden />}
              Leggi dal PDF
            </Button>
            <Button
              variant="outline"
              onClick={() =>
                patch({
                  breaks: [
                    ...draft.breaks,
                    { key: newKey(), name: '', from: draft.startDate, to: draft.startDate },
                  ],
                })
              }
            >
              <Plus aria-hidden />
              Aggiungi
            </Button>
            <input
              ref={file}
              type="file"
              accept="application/pdf,.pdf"
              hidden
              aria-label="Scegli il PDF del calendario scolastico"
              onChange={(event) => {
                const chosen = event.target.files?.[0];
                event.target.value = '';
                if (chosen) void readPdf(chosen);
              }}
            />
          </div>
        </CardHeader>
        <CardContent className="space-y-3">
          {draft.breaks.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              Carica il PDF del calendario della scuola, oppure aggiungile a mano.
            </p>
          ) : (
            <ul className="space-y-2">
              {draft.breaks.map((item) => (
                <li
                  key={item.key}
                  className="grid grid-cols-[1fr_auto] items-end gap-2 sm:grid-cols-[1fr_10rem_10rem_auto]"
                >
                  <Input
                    aria-label="Nome del periodo"
                    placeholder="Es. Vacanze di Natale"
                    value={item.name}
                    maxLength={80}
                    className="col-span-1"
                    onChange={(event) => setBreak(item.key, { name: event.target.value })}
                  />
                  <Button
                    variant="ghost"
                    size="icon"
                    className="sm:order-last"
                    aria-label={`Togli ${item.name || 'il periodo'}`}
                    onClick={() =>
                      patch({ breaks: draft.breaks.filter((other) => other.key !== item.key) })
                    }
                  >
                    <X aria-hidden />
                  </Button>
                  <div className="col-span-2 grid grid-cols-2 gap-2 sm:col-span-2">
                    <Input
                      type="date"
                      aria-label="Dal"
                      value={item.from}
                      onChange={(event) =>
                        setBreak(item.key, {
                          from: event.target.value,
                          to: item.to < event.target.value ? event.target.value : item.to,
                        })
                      }
                    />
                    <Input
                      type="date"
                      aria-label="Al"
                      value={item.to}
                      min={item.from}
                      onChange={(event) => setBreak(item.key, { to: event.target.value })}
                    />
                  </div>
                </li>
              ))}
            </ul>
          )}
          {others.length > 0 && (
            <div className="space-y-2 rounded-lg border bg-card p-3 text-sm">
              <p>
                Nel PDF ci sono anche queste scritte. Le lezioni restano: tocca quelle in cui non
                vuoi lezioni.
              </p>
              <div className="flex flex-wrap gap-2">
                {others.map((item) => (
                  <Button
                    key={item.label}
                    variant="outline"
                    size="sm"
                    aria-label={`Escludi ${item.label}`}
                    onClick={() => {
                      addPeriods(item.periods);
                      setOthers(others.filter((other) => other !== item));
                    }}
                  >
                    <Plus aria-hidden />
                    {item.label} · {item.days} {item.days === 1 ? 'giorno' : 'giorni'}
                  </Button>
                ))}
              </div>
            </div>
          )}
          {periodValid && (
            <QGExpand
              className="text-sm"
              summary={
                <span className="qg-num">
                  {schoolDays - excluded.length} giorni di lezione, {excluded.length} senza lezione
                </span>
              }
            >
              <ul className="max-h-64 space-y-1 overflow-y-auto">
                {excluded.map((day) => (
                  <li key={day.date} className="flex justify-between gap-3">
                    <span className="qg-num">{dayLabel(day.date)}</span>
                    <span className="truncate text-muted-foreground">{day.reason}</span>
                  </li>
                ))}
              </ul>
            </QGExpand>
          )}
        </CardContent>
      </Card>

      <Card className="qg-fade-up">
        <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2">
          <CardTitle>Lezioni della settimana</CardTitle>
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" onClick={() => setPasting(true)}>
              <ClipboardPaste aria-hidden />
              Incolla l’orario
            </Button>
            {draft.slots.some((slot) => slot.weekday === 'MO') && (
              <Button variant="outline" onClick={copyMonday}>
                Copia il lunedì sui giorni vuoti
              </Button>
            )}
          </div>
        </CardHeader>
        <CardContent className="space-y-5">
          <div className="space-y-2 rounded-lg border bg-card p-3">
            <div className="grid grid-cols-2 gap-2">
              <div className="space-y-1.5">
                <Label htmlFor="tt-first-hour">Inizio delle lezioni</Label>
                <Input
                  id="tt-first-hour"
                  type="time"
                  value={hours.start}
                  onChange={(event) => changeHours({ start: event.target.value })}
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="tt-minutes">Durata (minuti)</Label>
                <Input
                  id="tt-minutes"
                  type="number"
                  inputMode="numeric"
                  min={LESSON_MINUTES.min}
                  max={LESSON_MINUTES.max}
                  step={5}
                  value={hours.minutes}
                  aria-invalid={!hoursValid}
                  onChange={(event) => changeHours({ minutes: event.target.value })}
                />
              </div>
            </div>
            <p className="text-sm text-muted-foreground">
              Valgono per tutte le lezioni. Ritocca le singole ore per ultime: cambiando questi
              campi si ricalcolano.
            </p>
          </div>
          {TIMETABLE_WEEKDAYS.map((weekday) => {
            const slots = draft.slots
              .filter((slot) => slot.weekday === weekday)
              .sort((a, b) => a.start.localeCompare(b.start));
            return (
              <section key={weekday} aria-label={DAY_NAMES[weekday]} className="space-y-2">
                <h3 className="font-medium">{DAY_NAMES[weekday]}</h3>
                {slots.map((slot) => (
                  <div
                    key={slot.id}
                    className="grid grid-cols-2 gap-2 sm:grid-cols-[7rem_7rem_1fr_9rem_auto]"
                  >
                    <Input
                      type="time"
                      aria-label="Inizio"
                      value={slot.start}
                      onChange={(event) => setSlot(slot.id, { start: event.target.value })}
                    />
                    <Input
                      type="time"
                      aria-label="Fine"
                      value={slot.end}
                      onChange={(event) => setSlot(slot.id, { end: event.target.value })}
                    />
                    <Input
                      aria-label="Materia"
                      placeholder="Materia"
                      value={slot.title}
                      maxLength={200}
                      className="col-span-2 sm:col-span-1"
                      onChange={(event) => setSlot(slot.id, { title: event.target.value })}
                    />
                    <Input
                      aria-label="Aula"
                      placeholder="Aula (facoltativa)"
                      value={slot.location}
                      maxLength={300}
                      onChange={(event) => setSlot(slot.id, { location: event.target.value })}
                    />
                    <Button
                      variant="ghost"
                      size="icon"
                      aria-label={`Togli ${slot.title || 'la lezione'} di ${DAY_NAMES[weekday].toLowerCase()}`}
                      onClick={() =>
                        patch({ slots: draft.slots.filter((other) => other.id !== slot.id) })
                      }
                    >
                      <X aria-hidden />
                    </Button>
                  </div>
                ))}
                <Button variant="ghost" size="sm" onClick={() => addSlot(weekday)}>
                  <Plus aria-hidden />
                  Aggiungi un’ora
                </Button>
              </section>
            );
          })}
        </CardContent>
      </Card>

      <PasteDialog open={pasting} onOpenChange={setPasting} onPaste={pasteWeek} />

      <div className="flex flex-wrap items-center justify-between gap-3">
        {saved ? (
          <AlertDialog>
            <AlertDialogTrigger asChild>
              <Button variant="outline">
                <Trash2 aria-hidden />
                Togli l’orario dal calendario
              </Button>
            </AlertDialogTrigger>
            <AlertDialogContent>
              <AlertDialogHeader>
                <AlertDialogTitle>Togliere tutte le lezioni?</AlertDialogTitle>
                <AlertDialogDescription>
                  Le lezioni vanno nel cestino del calendario (restano 30 giorni) e l’orario viene
                  dimenticato.
                </AlertDialogDescription>
              </AlertDialogHeader>
              <AlertDialogFooter>
                <AlertDialogCancel>Annulla</AlertDialogCancel>
                <AlertDialogAction
                  onClick={() =>
                    void remove
                      .mutateAsync()
                      .then(() => {
                        toast.success('Lezioni tolte dal calendario.');
                        setDraft(initialDraft(null, calendars));
                      })
                      .catch((error: unknown) => toast.error(errorMessage(error)))
                  }
                >
                  Togli
                </AlertDialogAction>
              </AlertDialogFooter>
            </AlertDialogContent>
          </AlertDialog>
        ) : (
          <span />
        )}
        <QGSaveButton mutation={save} disabled={draft.slots.length === 0} onClick={submit}>
          {saved ? 'Aggiorna il calendario' : 'Metti nel calendario'}
        </QGSaveButton>
      </div>
    </div>
  );
}

function PasteDialog({
  open,
  onOpenChange,
  onPaste,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onPaste: (text: string) => boolean;
}) {
  const [text, setText] = useState('');
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Incolla l’orario</DialogTitle>
          <DialogDescription>
            Una riga per giorno, le materie in ordine separate da virgole, l’aula tra parentesi. Un
            trattino è un’ora libera.
          </DialogDescription>
        </DialogHeader>
        <textarea
          aria-label="Orario della settimana"
          rows={8}
          value={text}
          onChange={(event) => setText(event.target.value)}
          placeholder={'Lunedì: Storia (Aula 1), Inglese, -, Matematica'}
          className="w-full rounded-lg border border-input bg-card px-2.5 py-2 outline-none placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 md:text-sm"
        />
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Annulla
          </Button>
          <Button
            disabled={text.trim() === ''}
            onClick={() => {
              if (!onPaste(text)) return;
              setText('');
              onOpenChange(false);
            }}
          >
            Compila
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
