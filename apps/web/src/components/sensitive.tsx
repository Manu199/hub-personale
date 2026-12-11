import type { ReactNode } from 'react';
import { useSensitiveHidden } from '@/lib/privacy';
import { cn } from '@/lib/utils';

export const HIDDEN_VALUE = '•••••';

/**
 * A sensitive value (money, quantities, hours): shown as is, or as dots while privacy mode is on.
 * The real value is not in the page at all while hidden, so it cannot be read by zooming in.
 * For charts and bars use the `privacy:` Tailwind variant instead (blur).
 */
export function Sensitive({ children, className }: { children: ReactNode; className?: string }) {
  const hidden = useSensitiveHidden();
  if (!hidden) return children;
  return (
    <span className={cn('text-muted-foreground select-none', className)} data-sensitive="hidden">
      <span aria-hidden>{HIDDEN_VALUE}</span>
      <span className="sr-only">nascosto</span>
    </span>
  );
}
