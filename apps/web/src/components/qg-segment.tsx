import type { CSSProperties, ReactNode } from 'react';
import { cn } from '@/lib/utils';

/**
 * 22. One choice among a few (kit, second series): a pill slides under the chosen option.
 * `tabs`: the options are the tabs of what is shown below, not a setting.
 */
export function QGSegment<T extends string>({
  options,
  value,
  onChange,
  label,
  tabs = false,
  className,
}: {
  options: readonly {
    value: T;
    label: ReactNode;
    /** Accessible name, when the label is only an icon. */
    name?: string;
  }[];
  value: T;
  onChange: (value: T, event: { clientX: number; clientY: number }) => void;
  label: string;
  tabs?: boolean;
  className?: string;
}) {
  const index = options.findIndex((option) => option.value === value);
  return (
    <div
      role={tabs ? 'tablist' : 'group'}
      aria-label={label}
      className={cn('qg-segment', className)}
      style={{ '--n': options.length, '--i': Math.max(0, index) } as CSSProperties}
    >
      {options.map((option) => (
        <button
          key={option.value}
          type="button"
          {...(tabs
            ? { role: 'tab', 'aria-selected': option.value === value }
            : { 'aria-pressed': option.value === value })}
          aria-label={option.name}
          title={option.name}
          onClick={(event) => {
            onChange(option.value, event);
          }}
          className="flex items-center justify-center gap-1.5 px-2.5 whitespace-nowrap focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
        >
          {option.label}
        </button>
      ))}
    </div>
  );
}
