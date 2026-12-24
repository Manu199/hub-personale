import { Tooltip as TooltipPrimitive } from 'radix-ui';
import type { ReactNode } from 'react';

/** Around a group of icons: the first name takes a moment, then the next ones show at once. */
export function TooltipGroup({ children }: { children: ReactNode }) {
  return (
    <TooltipPrimitive.Provider delayDuration={500} skipDelayDuration={400}>
      {children}
    </TooltipPrimitive.Provider>
  );
}

/** The name of an icon, beside it. The control needs its own `aria-label`; no text = no tooltip. */
export function Hint({ text, children }: { text: string | undefined; children: ReactNode }) {
  if (text === undefined) return children;
  return (
    <TooltipPrimitive.Root>
      {/* An element of its own: a NavLink's `className` is a function and cannot be merged. */}
      <TooltipPrimitive.Trigger asChild>
        <span className="mx-auto block w-fit">{children}</span>
      </TooltipPrimitive.Trigger>
      <TooltipPrimitive.Portal>
        <TooltipPrimitive.Content
          side="right"
          sideOffset={8}
          className="z-50 rounded-md bg-foreground px-2 py-1 text-xs font-medium text-background"
        >
          {text}
        </TooltipPrimitive.Content>
      </TooltipPrimitive.Portal>
    </TooltipPrimitive.Root>
  );
}
