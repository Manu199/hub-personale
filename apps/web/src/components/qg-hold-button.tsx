import { useEffect, useRef, useState, type ComponentProps } from 'react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';

const HOLD_MS = 1000;

/**
 * For what cannot come back: it has to be held for a second while it fills up. Letting go early
 * does nothing, so there is no need for a window that asks. Enter and Space can be held too.
 */
export function QGHoldButton({
  onHeld,
  className,
  children,
  ...props
}: Omit<ComponentProps<typeof Button>, 'onClick' | 'asChild'> & { onHeld: () => void }) {
  const [holding, setHolding] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const done = useRef(false);
  useEffect(
    () => () => {
      clearTimeout(timer.current);
    },
    [],
  );
  const start = () => {
    done.current = false;
    setHolding(true);
    clearTimeout(timer.current);
    timer.current = setTimeout(() => {
      done.current = true;
      setHolding(false);
      onHeld();
    }, HOLD_MS);
  };
  const stop = () => {
    clearTimeout(timer.current);
    setHolding(false);
  };
  return (
    <Button
      {...props}
      className={cn(
        'relative touch-manipulation overflow-hidden select-none [-webkit-touch-callout:none]',
        className,
      )}
      onPointerDown={(event) => {
        if (event.button === 0) start();
      }}
      onPointerUp={stop}
      onPointerLeave={stop}
      onPointerCancel={stop}
      onContextMenu={(event) => event.preventDefault()}
      onKeyDown={(event) => {
        if ((event.key === 'Enter' || event.key === ' ') && !event.repeat) start();
      }}
      onKeyUp={stop}
      onBlur={stop}
      onClick={() => {
        if (!done.current) toast('Tieni premuto per eliminare per sempre.');
      }}
    >
      <span
        aria-hidden
        className="absolute inset-0 origin-left bg-destructive/25"
        style={{
          transform: `scaleX(${holding ? '1' : '0'})`,
          transition: `transform ${String(holding ? HOLD_MS : 200)}ms linear`,
        }}
      />
      {children}
    </Button>
  );
}
