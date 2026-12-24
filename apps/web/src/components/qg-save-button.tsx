import { useEffect, useState, type ComponentProps } from 'react';
import { Button } from '@/components/ui/button';
import type { Saving } from '@/lib/use-after-saved';
import { cn } from '@/lib/utils';
import { QGSaving } from './qg-motion';

/** How long the tick or the cross stays before the label comes back. */
const RESULT_MS = 1600;

/**
 * 25. A save button that tells how it went (kit, third series): three bars while saving, then green
 * with a tick, or red with a cross and a shake. The message itself is a toast or a `FormError`.
 */
export function QGSaveButton({
  mutation,
  disabled,
  className,
  children,
  ...props
}: Omit<ComponentProps<typeof Button>, 'asChild'> & { mutation: Saving }) {
  const outcome =
    mutation.status === 'success' || mutation.status === 'error' ? mutation.status : null;
  const attempt = `${mutation.status} ${String(mutation.submittedAt)}`;
  // The result on screen; a save that ended before the button appeared is not shown.
  const [shown, setShown] = useState({ attempt, visible: false });
  if (shown.attempt !== attempt) setShown({ attempt, visible: outcome !== null });
  useEffect(() => {
    if (!shown.visible) return;
    const timer = setTimeout(() => {
      setShown((current) => ({ ...current, visible: false }));
    }, RESULT_MS);
    return () => {
      clearTimeout(timer);
    };
  }, [shown]);

  const saving = mutation.status === 'pending';
  const state = saving
    ? 'loading'
    : shown.visible && outcome
      ? outcome === 'success'
        ? 'done'
        : 'error'
      : 'idle';
  return (
    <Button
      data-state={state}
      aria-busy={saving || undefined}
      disabled={disabled === true || saving || state === 'done'}
      className={cn(
        'qg-btn-save inline-grid min-h-0 min-w-0',
        state !== 'idle' && 'disabled:opacity-100',
        state === 'done' && 'bg-success hover:bg-success',
        state === 'error' && 'bg-destructive hover:bg-destructive',
        className,
      )}
      {...props}
    >
      <span className="qg-btn-label inline-flex items-center gap-1.5">{children}</span>
      <QGSaving />
      <svg className="qg-btn-icon qg-btn-ok size-5" viewBox="0 0 24 24" aria-hidden>
        <path d="M5 12.5l4.5 4.5L19 7.5" />
      </svg>
      <svg className="qg-btn-icon qg-btn-ko size-5" viewBox="0 0 24 24" aria-hidden>
        <path d="M7 7l10 10M17 7L7 17" />
      </svg>
    </Button>
  );
}
