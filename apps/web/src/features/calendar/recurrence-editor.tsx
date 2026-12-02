import { useId } from 'react';
import {
  RECURRENCE_COUNT_MAX,
  RECURRENCE_INTERVAL_MAX,
  WEEKDAYS,
  defaultRecurrence,
  describeRecurrence,
  monthlyWeekdayPhrase,
  weekdayPosition,
  type RecurrenceFrequency,
  type RecurrenceSpec,
  type Weekday,
} from '@qg/shared';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { cn } from '@/lib/utils';
import { addDaysToDate, type RecurrenceState } from './event-form';

const WEEKDAY_SHORT: Record<Weekday, { short: string; long: string }> = {
  MO: { short: 'L', long: 'lunedì' },
  TU: { short: 'M', long: 'martedì' },
  WE: { short: 'M', long: 'mercoledì' },
  TH: { short: 'G', long: 'giovedì' },
  FR: { short: 'V', long: 'venerdì' },
  SA: { short: 'S', long: 'sabato' },
  SU: { short: 'D', long: 'domenica' },
};

const UNIT: Record<RecurrenceFrequency, [string, string]> = {
  DAILY: ['giorno', 'giorni'],
  WEEKLY: ['settimana', 'settimane'],
  MONTHLY: ['mese', 'mesi'],
  YEARLY: ['anno', 'anni'],
};

type Preset = 'none' | 'DAILY' | 'WEEKDAYS' | 'WEEKLY' | 'MONTHLY' | 'YEARLY' | 'custom';

function presetOf(state: RecurrenceState): Preset {
  if (state.mode !== 'spec') return state.mode;
  const { spec } = state;
  const weekdays =
    spec.freq === 'WEEKLY' &&
    spec.interval === 1 &&
    spec.byDay.length === 5 &&
    ['MO', 'TU', 'WE', 'TH', 'FR'].every((day) => spec.byDay.includes(day as Weekday));
  return weekdays ? 'WEEKDAYS' : spec.freq;
}

/**
 * "Ripeti" controls of the event form: preset, interval, weekdays, monthly mode and end, with a
 * plain-Italian summary of the resulting rule.
 */
export function RecurrenceEditor({
  value,
  startDate,
  onChange,
}: {
  value: RecurrenceState;
  startDate: string;
  onChange: (value: RecurrenceState) => void;
}) {
  const id = useId();
  const preset = presetOf(value);
  const spec = value.mode === 'spec' ? value.spec : null;
  const setSpec = (patch: Partial<RecurrenceSpec>) => {
    if (spec) onChange({ mode: 'spec', spec: { ...spec, ...patch } });
  };

  const choosePreset = (next: Preset) => {
    if (next === 'none') onChange({ mode: 'none' });
    else if (next === 'custom') return;
    else if (next === 'WEEKDAYS') {
      onChange({
        mode: 'spec',
        spec: { ...defaultRecurrence('WEEKLY', startDate), byDay: ['MO', 'TU', 'WE', 'TH', 'FR'] },
      });
    } else {
      onChange({
        mode: 'spec',
        spec: { ...defaultRecurrence(next, startDate), end: spec?.end ?? { kind: 'never' } },
      });
    }
  };

  const position = weekdayPosition(startDate);

  return (
    <fieldset className="space-y-3">
      <legend className="sr-only">Ripetizione</legend>
      <div className="space-y-2">
        <Label htmlFor={`${id}-preset`}>Ripeti</Label>
        <Select value={preset} onValueChange={(next) => choosePreset(next as Preset)}>
          <SelectTrigger id={`${id}-preset`} className="w-full">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="none">Non si ripete</SelectItem>
            <SelectItem value="DAILY">Ogni giorno</SelectItem>
            <SelectItem value="WEEKDAYS">Giorni feriali (lun-ven)</SelectItem>
            <SelectItem value="WEEKLY">Ogni settimana</SelectItem>
            <SelectItem value="MONTHLY">Ogni mese</SelectItem>
            <SelectItem value="YEARLY">Ogni anno</SelectItem>
            {value.mode === 'custom' && <SelectItem value="custom">Personalizzata</SelectItem>}
          </SelectContent>
        </Select>
      </div>

      {value.mode === 'custom' && (
        <p className="rounded-md bg-muted px-3 py-2 font-mono text-xs break-all">{value.rrule}</p>
      )}

      {spec && (
        <div className="space-y-3 rounded-lg border p-3">
          <div className="flex items-center gap-2">
            <Label htmlFor={`${id}-interval`} className="font-normal">
              Ogni
            </Label>
            <Input
              id={`${id}-interval`}
              type="number"
              inputMode="numeric"
              min={1}
              max={RECURRENCE_INTERVAL_MAX}
              value={spec.interval}
              onChange={(event) => {
                const interval = Math.min(
                  RECURRENCE_INTERVAL_MAX,
                  Math.max(1, Math.trunc(Number(event.target.value) || 1)),
                );
                setSpec({ interval });
              }}
              className="w-20"
            />
            <span className="text-sm">{UNIT[spec.freq][spec.interval === 1 ? 0 : 1]}</span>
          </div>

          {spec.freq === 'WEEKLY' && (
            <div role="group" aria-label="Giorni della settimana" className="flex gap-1">
              {WEEKDAYS.map((day) => {
                const pressed = spec.byDay.includes(day);
                return (
                  <button
                    key={day}
                    type="button"
                    aria-pressed={pressed}
                    aria-label={WEEKDAY_SHORT[day].long}
                    onClick={() => {
                      const next = pressed
                        ? spec.byDay.filter((item) => item !== day)
                        : [...spec.byDay, day];
                      // At least one day: removing the last one is ignored.
                      if (next.length > 0) setSpec({ byDay: next });
                    }}
                    className={cn(
                      'flex size-9 items-center justify-center rounded-full border text-sm font-medium transition-colors',
                      'focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none',
                      pressed
                        ? 'border-primary bg-primary text-primary-foreground'
                        : 'hover:bg-accent',
                    )}
                  >
                    {WEEKDAY_SHORT[day].short}
                  </button>
                );
              })}
            </div>
          )}

          {spec.freq === 'MONTHLY' && (
            <Select
              value={spec.monthlyMode}
              onValueChange={(monthlyMode) =>
                setSpec({ monthlyMode: monthlyMode as RecurrenceSpec['monthlyMode'] })
              }
            >
              <SelectTrigger aria-label="Giorno del mese" className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="monthday">
                  Il giorno {String(Number(startDate.slice(8, 10)))}
                </SelectItem>
                {position.nth <= 4 && (
                  <SelectItem value="weekday">
                    {capitalize(monthlyWeekdayPhrase(startDate, false))}
                  </SelectItem>
                )}
                {position.isLast && (
                  <SelectItem value="last-weekday">
                    {capitalize(monthlyWeekdayPhrase(startDate, true))}
                  </SelectItem>
                )}
              </SelectContent>
            </Select>
          )}

          <div className="flex flex-wrap items-center gap-2">
            <Label htmlFor={`${id}-end`} className="font-normal">
              Termina
            </Label>
            <Select
              value={spec.end.kind}
              onValueChange={(kind) => {
                if (kind === 'never') setSpec({ end: { kind: 'never' } });
                if (kind === 'until')
                  setSpec({ end: { kind: 'until', date: addDaysToDate(startDate, 90) } });
                if (kind === 'count') setSpec({ end: { kind: 'count', count: 10 } });
              }}
            >
              <SelectTrigger id={`${id}-end`} className="w-40">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="never">Mai</SelectItem>
                <SelectItem value="until">Il giorno</SelectItem>
                <SelectItem value="count">Dopo</SelectItem>
              </SelectContent>
            </Select>
            {spec.end.kind === 'until' && (
              <Input
                type="date"
                aria-label="Ultimo giorno"
                value={spec.end.date}
                min={startDate}
                onChange={(event) => {
                  if (event.target.value)
                    setSpec({ end: { kind: 'until', date: event.target.value } });
                }}
                className="w-auto"
              />
            )}
            {spec.end.kind === 'count' && (
              <>
                <Input
                  type="number"
                  inputMode="numeric"
                  aria-label="Numero di volte"
                  min={1}
                  max={RECURRENCE_COUNT_MAX}
                  value={spec.end.count}
                  onChange={(event) => {
                    const count = Math.min(
                      RECURRENCE_COUNT_MAX,
                      Math.max(1, Math.trunc(Number(event.target.value) || 1)),
                    );
                    setSpec({ end: { kind: 'count', count } });
                  }}
                  className="w-20"
                />
                <span className="text-sm">volte</span>
              </>
            )}
          </div>

          <p className="text-sm text-muted-foreground" aria-live="polite">
            {describeRecurrence(spec, startDate)}
          </p>
        </div>
      )}
    </fieldset>
  );
}

function capitalize(text: string): string {
  return text.charAt(0).toUpperCase() + text.slice(1);
}
