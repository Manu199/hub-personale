import { Loader2 } from 'lucide-react';
import { useId, useState } from 'react';
import { toast } from 'sonner';
import type { ReviewSettings } from '@qg/shared';
import { Field } from '@/components/field';
import { FormError } from '@/components/form-error';
import { QueryState } from '@/components/query-state';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { useReviewSettings, useSaveReviewSettings } from '@/features/review/api';

export function ReviewSettingsPage() {
  const settings = useReviewSettings();
  return (
    <Card>
      <CardHeader>
        <CardTitle>Ripasso</CardTitle>
        <CardDescription>
          Le schede tornano quando stai per dimenticarle (algoritmo FSRS). Qui decidi quante nuove
          vederne al giorno e quanto vuoi ricordare.
        </CardDescription>
      </CardHeader>
      <CardContent>
        <QueryState query={settings} label="le impostazioni del ripasso">
          {(data) => <ReviewSettingsForm initial={data} />}
        </QueryState>
      </CardContent>
    </Card>
  );
}

function ReviewSettingsForm({ initial }: { initial: ReviewSettings }) {
  const id = useId();
  const [newPerDay, setNewPerDay] = useState(String(initial.newPerDay));
  const [retention, setRetention] = useState(String(Math.round(initial.desiredRetention * 100)));
  const save = useSaveReviewSettings();

  return (
    <form
      className="space-y-4"
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        save.mutate(
          { newPerDay: Number(newPerDay), desiredRetention: Number(retention) / 100 },
          { onSuccess: () => toast.success('Impostazioni del ripasso salvate.') },
        );
      }}
    >
      <div className="grid gap-4 sm:grid-cols-2">
        <Field
          id={`${id}-new`}
          label="Schede nuove al giorno"
          hint="Ogni nuova scheda porta qualche ripasso nei giorni dopo: meglio poche ma costanti."
        >
          <Input
            id={`${id}-new`}
            type="number"
            inputMode="numeric"
            min={0}
            max={500}
            value={newPerDay}
            onChange={(event) => setNewPerDay(event.target.value)}
          />
        </Field>
        <Field
          id={`${id}-retention`}
          label="Quanto vuoi ricordare (%)"
          hint="Tra 70 e 97. Più alto = ripassi più frequenti. 90 è un buon equilibrio."
        >
          <Input
            id={`${id}-retention`}
            type="number"
            inputMode="numeric"
            min={70}
            max={97}
            value={retention}
            onChange={(event) => setRetention(event.target.value)}
          />
        </Field>
      </div>
      <FormError error={save.error} />
      <Button type="submit" disabled={save.isPending}>
        {save.isPending && <Loader2 className="animate-spin" aria-hidden />}
        Salva
      </Button>
    </form>
  );
}
