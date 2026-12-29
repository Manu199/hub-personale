import { TextSkeleton } from '@/components/skeletons';
import { useAfterSaved } from '@/lib/use-after-saved';
import { QGSaveButton } from '@/components/qg-save-button';
import { Lightbulb, Settings2 } from 'lucide-react';
import { useState } from 'react';
import {
  FACT_TOPIC_LABELS,
  WORD_LANGUAGE_LABELS,
  WORD_LANGUAGES,
  type CuriosityHomeChoice,
  type DailyWord,
  type WordLanguage,
} from '@qg/shared';
import { FormError } from '@/components/form-error';
import { QueryState } from '@/components/query-state';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { useHomeCuriosities, useSaveHomeCuriosities } from '@/features/curiosities/api';
import { Choices } from '@/features/curiosities/choices';
import { Empty, WidgetCard } from './widget-card';

/** Today's fact and words; the button chooses which ones the Home shows. */
export function CuriositiesWidget() {
  const query = useHomeCuriosities();
  const [editing, setEditing] = useState(false);
  return (
    <WidgetCard
      title="Curiosità"
      icon={Lightbulb}
      link={{ to: '/curiosita', label: 'Apri' }}
      action={
        <Button
          variant="ghost"
          size="icon-sm"
          aria-label="Scegli cosa mostrare nelle curiosità"
          disabled={!query.data}
          onClick={() => setEditing(true)}
        >
          <Settings2 aria-hidden />
        </Button>
      }
    >
      <QueryState query={query} label="le curiosità" skeleton={<TextSkeleton lines={5} />}>
        {({ fact, words, choice }) => (
          <>
            {!fact && words.length === 0 ? (
              <Empty>
                {choice.fact
                  ? 'Nessun argomento scelto nella pagina Curiosità.'
                  : 'Non hai scelto niente da mostrare.'}
              </Empty>
            ) : (
              <div className="space-y-4">
                {fact && (
                  <div className="space-y-1">
                    <p className="text-xs text-muted-foreground">{FACT_TOPIC_LABELS[fact.topic]}</p>
                    <h3 className="font-medium">{fact.title}</h3>
                    <p className="text-sm leading-relaxed">{fact.text}</p>
                  </div>
                )}
                {words.length > 0 && (
                  <ul aria-label="Parole del giorno" className="divide-y">
                    {words.map((item) => (
                      <Word key={item.language} item={item} />
                    ))}
                  </ul>
                )}
              </div>
            )}
            {editing && <ChoiceDialog saved={choice} onClose={() => setEditing(false)} />}
          </>
        )}
      </QueryState>
    </WidgetCard>
  );
}

function Word({ item }: { item: DailyWord }) {
  return (
    <li className="py-2 first:pt-0 last:pb-0">
      <div className="flex items-baseline justify-between gap-3">
        <p className="min-w-0 break-words">
          <span lang={item.language} className="font-medium">
            {item.word}
          </span>
          {item.reading && <span className="text-sm text-muted-foreground"> · {item.reading}</span>}
        </p>
        <span className="shrink-0 text-xs text-muted-foreground">
          {WORD_LANGUAGE_LABELS[item.language]}
        </span>
      </div>
      <p className="text-sm">{item.meaning}</p>
    </li>
  );
}

function ChoiceDialog({ saved, onClose }: { saved: CuriosityHomeChoice; onClose: () => void }) {
  const [choice, setChoice] = useState(saved);
  const save = useSaveHomeCuriosities();
  const afterSaved = useAfterSaved();
  const toggle = (language: WordLanguage) =>
    setChoice({
      ...choice,
      languages: choice.languages.includes(language)
        ? choice.languages.filter((item) => item !== language)
        : [...choice.languages, language],
    });
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Che cosa mostrare nella Home</DialogTitle>
          <DialogDescription>Gli argomenti si scelgono nella pagina Curiosità.</DialogDescription>
        </DialogHeader>
        <Choices
          legend="Curiosità"
          options={[{ id: 'fact', label: 'Curiosità del giorno' }]}
          selected={choice.fact ? ['fact'] : []}
          onToggle={() => setChoice({ ...choice, fact: !choice.fact })}
        />
        <Choices
          legend="Parola del giorno in"
          options={WORD_LANGUAGES.map((id) => ({ id, label: WORD_LANGUAGE_LABELS[id] }))}
          selected={choice.languages}
          onToggle={toggle}
        />
        <FormError error={save.error} />
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            Annulla
          </Button>
          <QGSaveButton
            mutation={save}
            onClick={() => save.mutate(choice, { onSuccess: () => afterSaved(onClose) })}
          >
            Salva
          </QGSaveButton>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
