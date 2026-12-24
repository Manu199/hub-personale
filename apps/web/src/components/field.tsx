import { useEffect, useRef } from 'react';
import { Label } from '@/components/ui/label';
import { qgReplay } from '@/lib/qg-motion';
import { cn } from '@/lib/utils';

/**
 * Label + control + hint or error message, with consistent spacing. With an error the field
 * shakes, its border turns red and the message comes down (kit, third series).
 */
export function Field({
  id,
  label,
  hint,
  error,
  refused = false,
  attempt,
  children,
}: {
  id: string;
  label: string;
  hint?: string;
  error?: string | undefined;
  /** Wrong, but the message is written elsewhere. */
  refused?: boolean;
  /** Changes at every try (`mutation.submittedAt`): the same error shakes the field again. */
  attempt?: number;
  children: React.ReactNode;
}) {
  const field = useRef<HTMLDivElement>(null);
  const invalid = Boolean(error) || refused;
  useEffect(() => {
    if (!invalid || !field.current) return;
    qgReplay(field.current, 'is-invalid');
    const input = field.current.querySelector('input, textarea');
    input?.setAttribute('aria-invalid', 'true');
    return () => {
      input?.removeAttribute('aria-invalid');
    };
  }, [invalid, error, attempt]);
  return (
    <div ref={field} className={cn('qg-field block space-y-2', invalid && 'is-invalid')}>
      <Label htmlFor={id}>{label}</Label>
      {children}
      {hint && !error && <p className="text-xs text-muted-foreground">{hint}</p>}
      {error && (
        <p className="qg-field-msg" role="alert">
          <span>{error}</span>
        </p>
      )}
    </div>
  );
}
