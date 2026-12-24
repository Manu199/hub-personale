import { useState } from 'react';
import type { EditScope } from '@qg/shared';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { cn } from '@/lib/utils';

const OPTIONS: { scope: EditScope; label: string }[] = [
  { scope: 'this', label: 'Solo questo evento' },
  { scope: 'following', label: 'Questo e i successivi' },
  { scope: 'all', label: 'Tutti gli eventi della serie' },
];

/** Asks which occurrences of a recurring event a change or a deletion applies to. */
export function ScopeDialog({ onCancel, ...choice }: ScopeChoiceProps) {
  return (
    <Dialog open onOpenChange={(open) => !open && onCancel()}>
      <DialogContent className="sm:max-w-sm">
        <DialogHeader>
          <DialogTitle>
            {choice.action === 'edit' ? 'Modifica evento ricorrente' : 'Elimina evento ricorrente'}
          </DialogTitle>
          <DialogDescription className="sr-only">
            Scegli quali occorrenze cambiare.
          </DialogDescription>
        </DialogHeader>
        <ScopeChoice {...choice} onCancel={onCancel} />
      </DialogContent>
    </Dialog>
  );
}

interface ScopeChoiceProps {
  action: 'edit' | 'delete';
  /** False when the repetition itself changed: that cannot apply to one occurrence. */
  allowThis?: boolean;
  onChoose: (scope: EditScope) => void;
  onCancel: () => void;
}

/** The question alone, for a window that is already open. */
export function ScopeChoice({ action, allowThis = true, onChoose, onCancel }: ScopeChoiceProps) {
  const options = allowThis ? OPTIONS : OPTIONS.filter((option) => option.scope !== 'this');
  const [scope, setScope] = useState<EditScope>(allowThis ? 'this' : 'following');
  return (
    <div className="space-y-4">
      <fieldset className="space-y-2">
        <legend className="mb-3 text-sm text-muted-foreground">
          Quali occorrenze vuoi {action === 'edit' ? 'modificare' : 'eliminare'}?
        </legend>
        {options.map((option) => (
          <label
            key={option.scope}
            className={cn(
              'flex cursor-pointer items-center gap-3 rounded-lg border px-3 py-2.5 text-sm transition-colors',
              'has-focus-visible:ring-2 has-focus-visible:ring-ring',
              scope === option.scope ? 'border-primary bg-accent' : 'hover:bg-accent/60',
            )}
          >
            <input
              type="radio"
              name="edit-scope"
              value={option.scope}
              checked={scope === option.scope}
              onChange={() => setScope(option.scope)}
              className="size-4 accent-primary"
            />
            {option.label}
          </label>
        ))}
      </fieldset>
      <DialogFooter>
        <Button type="button" variant="outline" onClick={onCancel}>
          Annulla
        </Button>
        <Button
          type="button"
          variant={action === 'delete' ? 'destructive' : 'default'}
          onClick={() => onChoose(scope)}
        >
          {action === 'edit' ? 'Salva' : 'Elimina'}
        </Button>
      </DialogFooter>
    </div>
  );
}
