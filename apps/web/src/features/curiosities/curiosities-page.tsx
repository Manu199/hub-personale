import { ChevronLeft, ChevronRight, Settings2 } from 'lucide-react';
import { useState } from 'react';
import {
  addDays,
  FACT_TOPIC_LABELS,
  FACT_TOPICS,
  WORD_LANGUAGE_LABELS,
  WORD_LANGUAGES,
  type Curiosities,
  type CuriositySettings,
  type DailyWord,
} from '@qg/shared';
import { FormError } from '@/components/form-error';
import { QGEmpty, QGSaving, QGSkeleton } from '@/components/qg-motion';
import { QueryState } from '@/components/query-state';
import { Badge } from '@/components/ui/badge';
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
import { formatCalendarDate } from '@/lib/format';
import { useCuriosities, useSaveCuriositySettings } from './api';

/** «Curiosità»: the word of the day in the chosen languages and a fact to remember. */
export function CuriositiesPage() {
  const [date, setDate] = useState<string | null>(null);
  const [editing, setEditing] = useState(false);
  const query = useCuriosities(date);
  return (
    <div className="space-y-6">
      <header className="flex items-start justify-between gap-3">
        <div className="space-y-1">
          <h1 className="qg-display">Curiosità</h1>
          <p className="text-sm text-muted-foreground">
            Qualcosa di nuovo da imparare ogni giorno.
          </p>
        </div>
        <Button variant="outline" onClick={() => setEditing(true)} disabled={!query.data}>
          <Settings2 aria-hidden />
          Scegli
        </Button>
      </header>
      <QueryState query={query} label="le curiosità" skeleton={<QGSkeleton rows={4} />}>
        {(data) => (
          <>
            <DayPicker data={data} onChange={setDate} />
            <Day data={data} />
            {editing && <ChoiceDialog saved={data.settings} onClose={() => setEditing(false)} />}
          </>
        )}
      </QueryState>
    </div>
  );
}

function DayPicker({
  data,
  onChange,
}: {
  data: Curiosities;
  onChange: (date: string | null) => void;
}) {
  const isToday = data.date === data.today;
  const go = (days: number) => {
    const next = addDays(data.date, days);
    onChange(next === data.today ? null : next);
  };
  return (
    <div className="flex items-center justify-center gap-2">
      <Button variant="ghost" size="icon" aria-label="Giorno prima" onClick={() => go(-1)}>
        <ChevronLeft aria-hidden />
      </Button>
      <p className="min-w-44 text-center font-medium first-letter:uppercase" aria-live="polite">
        {isToday ? 'Oggi' : formatCalendarDate(data.date)}
      </p>
      <Button
        variant="ghost"
        size="icon"
        aria-label="Giorno dopo"
        disabled={isToday}
        onClick={() => go(1)}
      >
        <ChevronRight aria-hidden />
      </Button>
    </div>
  );
}

function Day({ data }: { data: Curiosities }) {
  if (data.words.length === 0 && !data.fact) {
    return (
      <QGEmpty className="rounded-xl border border-dashed px-4 py-10 text-center text-sm text-muted-foreground">
        <p>Non hai scelto nessuna lingua né argomento: tocca «Scegli» per cominciare.</p>
      </QGEmpty>
    );
  }
  return (
    <div key={data.date} className="space-y-4">
      {data.fact && (
        <Card className="qg-fade-up">
          <CardHeader>
            <Badge variant="secondary">{FACT_TOPIC_LABELS[data.fact.topic]}</Badge>
            <CardTitle className="text-lg">
              <h2>{data.fact.title}</h2>
            </CardTitle>
          </CardHeader>
          <CardContent>
            <p className="max-w-prose leading-relaxed">{data.fact.text}</p>
          </CardContent>
        </Card>
      )}
      {data.words.length > 0 && (
        <section aria-label="Parole del giorno">
          <ul className="grid gap-4 md:grid-cols-2">
            {data.words.map((item) => (
              <li key={item.language} className="grid">
                <WordCard item={item} />
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}

function WordCard({ item }: { item: DailyWord }) {
  return (
    <Card className="qg-fade-up gap-3">
      <CardHeader>
        <Badge variant="secondary">{WORD_LANGUAGE_LABELS[item.language]}</Badge>
        <CardTitle className="text-2xl">
          <h2 lang={item.language}>{item.word}</h2>
        </CardTitle>
        {item.reading && <p className="text-sm text-muted-foreground">{item.reading}</p>}
      </CardHeader>
      <CardContent className="space-y-3">
        <p>{item.meaning}</p>
        <div className="border-l-2 border-primary pl-3 text-sm">
          <p lang={item.language}>{item.example}</p>
          {item.translation && <p className="text-muted-foreground">{item.translation}</p>}
        </div>
      </CardContent>
    </Card>
  );
}

function ChoiceDialog({ saved, onClose }: { saved: CuriositySettings; onClose: () => void }) {
  const [choice, setChoice] = useState(saved);
  const save = useSaveCuriositySettings();
  const toggle = <T extends string>(list: T[], value: T) =>
    list.includes(value) ? list.filter((item) => item !== value) : [...list, value];
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Che cosa vuoi imparare</DialogTitle>
          <DialogDescription>
            Ogni giorno una parola per ogni lingua scelta e una curiosità tra questi argomenti.
          </DialogDescription>
        </DialogHeader>
        <Choices
          legend="Lingue"
          options={WORD_LANGUAGES.map((id) => ({ id, label: WORD_LANGUAGE_LABELS[id] }))}
          selected={choice.languages}
          onToggle={(id) => setChoice({ ...choice, languages: toggle(choice.languages, id) })}
        />
        <Choices
          legend="Argomenti"
          options={FACT_TOPICS.map((id) => ({ id, label: FACT_TOPIC_LABELS[id] }))}
          selected={choice.topics}
          onToggle={(id) => setChoice({ ...choice, topics: toggle(choice.topics, id) })}
        />
        <FormError error={save.error} />
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            Annulla
          </Button>
          <Button
            disabled={save.isPending}
            onClick={() => save.mutate(choice, { onSuccess: onClose })}
          >
            {save.isPending && <QGSaving />}
            Salva
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function Choices<T extends string>({
  legend,
  options,
  selected,
  onToggle,
}: {
  legend: string;
  options: { id: T; label: string }[];
  selected: T[];
  onToggle: (id: T) => void;
}) {
  return (
    <fieldset>
      <legend className="mb-1 font-medium">{legend}</legend>
      <div className="grid grid-cols-2 gap-x-4">
        {options.map(({ id, label }) => (
          <label key={id} htmlFor={`choice-${id}`} className="flex min-h-11 items-center gap-3">
            <Checkbox
              id={`choice-${id}`}
              checked={selected.includes(id)}
              onCheckedChange={() => onToggle(id)}
            />
            {label}
          </label>
        ))}
      </div>
    </fieldset>
  );
}
