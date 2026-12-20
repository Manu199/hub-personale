import { useState, type ReactNode } from 'react';
import { USER_NAME_MAX } from '@qg/shared';
import { FormError } from '@/components/form-error';
import { QGSaving } from '@/components/qg-motion';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { useSaveUserName } from './api';

/** The name the Home greets with: asked there the first time, then changed in the settings. */
export function NameForm({
  initial,
  onSaved,
  children,
}: {
  initial: string;
  onSaved?: () => void;
  children?: ReactNode;
}) {
  const [name, setName] = useState(initial);
  const save = useSaveUserName();
  return (
    <form
      className="space-y-3"
      onSubmit={(event) => {
        event.preventDefault();
        save.mutate(name, { onSuccess: () => onSaved?.() });
      }}
    >
      <Label htmlFor="user-name">Il tuo nome</Label>
      <div className="flex flex-wrap gap-2">
        <Input
          id="user-name"
          className="min-w-0 flex-1 basis-40"
          value={name}
          maxLength={USER_NAME_MAX}
          autoComplete="given-name"
          autoCapitalize="words"
          onChange={(event) => setName(event.target.value)}
        />
        <Button type="submit" disabled={save.isPending || name.trim() === initial}>
          {save.isPending && <QGSaving />}
          Conferma
        </Button>
        {children}
      </div>
      <FormError error={save.error} />
    </form>
  );
}

/** Shown on the Home until the user answers (or says no). */
export function AskName() {
  const save = useSaveUserName();
  return (
    <Card className="qg-fade-up">
      <CardHeader>
        <CardTitle>Come ti chiami?</CardTitle>
        <CardDescription>Così la Home ti saluta per nome.</CardDescription>
      </CardHeader>
      <CardContent className="space-y-3">
        <NameForm initial="">
          <Button
            type="button"
            variant="ghost"
            disabled={save.isPending}
            onClick={() => save.mutate('')}
          >
            No, grazie
          </Button>
        </NameForm>
        <FormError error={save.error} />
      </CardContent>
    </Card>
  );
}
