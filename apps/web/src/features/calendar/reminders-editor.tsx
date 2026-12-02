import { Bell, X } from 'lucide-react';
import { useId } from 'react';
import { REMINDERS_MAX } from '@qg/shared';
import { Label } from '@/components/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { ALL_DAY_REMINDERS, TIMED_REMINDERS, reminderLabel } from './event-form';

/** Chips for the chosen reminders plus a menu of the remaining presets. */
export function RemindersEditor({
  value,
  allDay,
  onChange,
}: {
  value: number[];
  allDay: boolean;
  onChange: (value: number[]) => void;
}) {
  const id = useId();
  const presets = (allDay ? ALL_DAY_REMINDERS : TIMED_REMINDERS).filter(
    (minutes) => !value.includes(minutes),
  );
  return (
    <div className="space-y-2">
      <Label htmlFor={`${id}-add`}>Promemoria</Label>
      {value.length > 0 && (
        <ul className="flex flex-wrap gap-2" aria-label="Promemoria impostati">
          {value.map((minutes) => (
            <li
              key={minutes}
              className="flex items-center gap-1 rounded-full border bg-muted/50 py-1 pr-1 pl-3 text-sm"
            >
              <Bell className="size-3.5 text-muted-foreground" aria-hidden />
              {reminderLabel(minutes, allDay)}
              <button
                type="button"
                onClick={() => onChange(value.filter((item) => item !== minutes))}
                aria-label={`Togli il promemoria "${reminderLabel(minutes, allDay)}"`}
                className="flex size-6 items-center justify-center rounded-full hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
              >
                <X className="size-3.5" aria-hidden />
              </button>
            </li>
          ))}
        </ul>
      )}
      {value.length < REMINDERS_MAX && presets.length > 0 && (
        <Select
          value=""
          onValueChange={(minutes) => onChange([...value, Number(minutes)].sort((a, b) => a - b))}
        >
          <SelectTrigger id={`${id}-add`} className="w-full">
            <SelectValue placeholder={value.length === 0 ? 'Nessuno: aggiungi…' : 'Aggiungi…'} />
          </SelectTrigger>
          <SelectContent>
            {presets.map((minutes) => (
              <SelectItem key={minutes} value={String(minutes)}>
                {reminderLabel(minutes, allDay)}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      )}
    </div>
  );
}
