import { Eye, Loader2, Send } from 'lucide-react';
import { useId, useState } from 'react';
import { Link } from 'react-router';
import { toast } from 'sonner';
import {
  BRIEFING_LATEST_HOUR,
  BRIEFING_SECTION_LABELS,
  BRIEFING_SECTIONS,
  type BriefingPreview,
  type BriefingSection,
  type BriefingState,
} from '@qg/shared';
import { Field } from '@/components/field';
import { FormError } from '@/components/form-error';
import { QueryState } from '@/components/query-state';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Checkbox } from '@/components/ui/checkbox';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { errorMessage } from '@/lib/api';
import { formatCalendarDate } from '@/lib/format';
import { useBriefing, useBriefingPreview, useSaveBriefing, useTestBriefing } from './briefing-api';

const WEEKDAYS = [
  { day: 1, label: 'Lun' },
  { day: 2, label: 'Mar' },
  { day: 3, label: 'Mer' },
  { day: 4, label: 'Gio' },
  { day: 5, label: 'Ven' },
  { day: 6, label: 'Sab' },
  { day: 7, label: 'Dom' },
];

export function BriefingPage() {
  const briefing = useBriefing();
  return (
    <div className="space-y-6">
      <Card>
        <CardHeader>
          <CardTitle>Riepilogo del mattino</CardTitle>
          <CardDescription>
            Una notifica al giorno con meteo, impegni, to-do, abitudini, ripasso, ore di lavoro e
            portafoglio. Arriva sui dispositivi e su ntfy come i promemoria; se il server era spento
            a quell&apos;ora parte appena torna, ma non dopo le {BRIEFING_LATEST_HOUR}:00.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <QueryState query={briefing} label="il riepilogo del mattino">
            {(state) => <BriefingForm key={JSON.stringify(state.settings)} state={state} />}
          </QueryState>
        </CardContent>
      </Card>
      <PreviewCard />
    </div>
  );
}

function BriefingForm({ state }: { state: BriefingState }) {
  const id = useId();
  const [enabled, setEnabled] = useState(state.settings.enabled);
  const [time, setTime] = useState(state.settings.time);
  const [days, setDays] = useState<number[]>(state.settings.days);
  const [sections, setSections] = useState<BriefingSection[]>(state.settings.sections);
  const save = useSaveBriefing();

  const toggle = <T,>(list: T[], value: T, on: boolean) =>
    on ? [...list, value] : list.filter((item) => item !== value);

  return (
    <form
      className="space-y-5"
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        save.mutate(
          {
            enabled,
            time,
            days,
            // Keep the order of the notification, whatever the order of the clicks.
            sections: BRIEFING_SECTIONS.filter((section) => sections.includes(section)),
          },
          { onSuccess: () => toast.success('Riepilogo del mattino salvato.') },
        );
      }}
    >
      {!state.hasChannels && (
        <p className="rounded-lg bg-amber-500/10 px-3 py-2 text-sm text-amber-800 dark:text-amber-300">
          Nessun canale attivo: attiva le notifiche su questo dispositivo o ntfy in{' '}
          <Link to="/impostazioni/notifiche" className="underline underline-offset-2">
            Notifiche
          </Link>
          , altrimenti il riepilogo non può arrivare.
        </p>
      )}
      <div className="flex items-center gap-2">
        <Checkbox
          id={`${id}-enabled`}
          checked={enabled}
          onCheckedChange={(checked) => setEnabled(checked === true)}
        />
        <Label htmlFor={`${id}-enabled`} className="font-normal">
          Invia il riepilogo ogni mattina
        </Label>
      </div>
      <Field id={`${id}-time`} label="Ora" hint="Ora italiana.">
        <Input
          id={`${id}-time`}
          type="time"
          className="w-32"
          value={time}
          onChange={(event) => setTime(event.target.value)}
        />
      </Field>
      <fieldset className="space-y-2">
        <legend className="text-sm font-medium">Giorni</legend>
        <div className="flex flex-wrap gap-3">
          {WEEKDAYS.map(({ day, label }) => (
            <div key={day} className="flex items-center gap-1.5">
              <Checkbox
                id={`${id}-day-${String(day)}`}
                checked={days.includes(day)}
                onCheckedChange={(checked) => setDays(toggle(days, day, checked === true))}
              />
              <Label htmlFor={`${id}-day-${String(day)}`} className="font-normal">
                {label}
              </Label>
            </div>
          ))}
        </div>
      </fieldset>
      <fieldset className="space-y-2">
        <legend className="text-sm font-medium">Cosa contiene</legend>
        <p className="text-xs text-muted-foreground">Una sezione vuota non compare.</p>
        <div className="grid gap-2 sm:grid-cols-2">
          {BRIEFING_SECTIONS.map((section) => (
            <div key={section} className="flex items-center gap-2">
              <Checkbox
                id={`${id}-section-${section}`}
                checked={sections.includes(section)}
                onCheckedChange={(checked) =>
                  setSections(toggle(sections, section, checked === true))
                }
              />
              <Label htmlFor={`${id}-section-${section}`} className="font-normal">
                {BRIEFING_SECTION_LABELS[section]}
              </Label>
            </div>
          ))}
        </div>
      </fieldset>
      {state.lastSentDate && (
        <p className="text-sm text-muted-foreground">
          Ultimo riepilogo inviato: {formatCalendarDate(state.lastSentDate)}.
        </p>
      )}
      <FormError error={save.error} />
      <Button type="submit" disabled={save.isPending}>
        {save.isPending && <Loader2 className="animate-spin" aria-hidden />}
        Salva
      </Button>
    </form>
  );
}

function PreviewCard() {
  const [shown, setShown] = useState(false);
  const preview = useBriefingPreview(shown);
  const test = useTestBriefing();
  return (
    <Card>
      <CardHeader>
        <CardTitle>Prova</CardTitle>
        <CardDescription>
          Guarda il testo di oggi o mandalo subito: il riepilogo automatico di domani arriva lo
          stesso.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="flex flex-wrap gap-2">
          <Button
            variant="outline"
            onClick={() => {
              if (shown) void preview.refetch();
              setShown(true);
            }}
          >
            <Eye aria-hidden />
            Anteprima
          </Button>
          <Button
            variant="outline"
            disabled={test.isPending}
            onClick={() => {
              test.mutate(undefined, {
                onSuccess: (result) => {
                  const { push, ntfy, error } = result.delivery;
                  if (push.sent === 0 && ntfy !== 'sent') {
                    toast.error(error ?? 'Nessun canale ha consegnato il riepilogo.');
                  } else {
                    toast.success(
                      `Riepilogo inviato a ${String(push.sent)} dispositivi${ntfy === 'sent' ? ' e a ntfy' : ''}.`,
                    );
                  }
                },
                onError: (error) => toast.error(errorMessage(error)),
              });
            }}
          >
            {test.isPending ? (
              <Loader2 className="animate-spin" aria-hidden />
            ) : (
              <Send aria-hidden />
            )}
            Invia ora una prova
          </Button>
        </div>
        {shown && (
          <QueryState query={preview} label="l'anteprima">
            {(data) => <PreviewText preview={data} />}
          </QueryState>
        )}
      </CardContent>
    </Card>
  );
}

function PreviewText({ preview }: { preview: BriefingPreview }) {
  return (
    <figure
      className="rounded-xl border bg-muted/40 p-4 text-sm"
      aria-label="Anteprima del riepilogo"
    >
      <figcaption className="font-medium">{preview.title}</figcaption>
      <p className="mt-1 whitespace-pre-line text-muted-foreground">{preview.body}</p>
    </figure>
  );
}
