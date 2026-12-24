import { ChevronDown } from 'lucide-react';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { motionOff } from '@/lib/qg-motion';
import { cn } from '@/lib/utils';

const CLOSE_MS = 350;

/**
 * 20. Details that open smoothly at any height, with a turning arrow (kit, second series).
 * `plain`: without a box of its own, inside a card.
 */
export function QGExpand({
  summary,
  children,
  plain = false,
  className,
  onOpenChange,
}: {
  summary: ReactNode;
  children: ReactNode;
  plain?: boolean;
  className?: string;
  onOpenChange?: (open: boolean) => void;
}) {
  const [open, setOpen] = useState(false);
  /** `<details open>`: a moment longer than `open` when closing. */
  const [drawn, setDrawn] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(
    () => () => {
      clearTimeout(timer.current);
    },
    [],
  );
  const toggle = () => {
    clearTimeout(timer.current);
    onOpenChange?.(!open);
    if (motionOff()) {
      setOpen(!open);
      setDrawn(!open);
    } else if (open) {
      setOpen(false);
      timer.current = setTimeout(setDrawn, CLOSE_MS, false);
    } else {
      // Drawn closed first, so that there is something to open.
      setDrawn(true);
      timer.current = setTimeout(setOpen, 20, true);
    }
  };
  return (
    <details
      className={cn('qg-expand', open && 'is-open', plain && 'qg-expand-plain', className)}
      open={drawn}
    >
      {/* The browser would open and close it at once. */}
      <summary
        className="rounded-xl focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
        onClick={(event) => {
          event.preventDefault();
          toggle();
        }}
      >
        <span className="flex min-w-0 flex-1 items-center gap-2">{summary}</span>
        <ChevronDown aria-hidden />
      </summary>
      <div className="qg-expand-body">
        <div>{children}</div>
      </div>
    </details>
  );
}
