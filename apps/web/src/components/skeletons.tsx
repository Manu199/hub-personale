import { Skeleton } from '@/components/ui/skeleton';
import { cn } from '@/lib/utils';

/**
 * The placeholders of every page while it loads: one look, in the shape of what is coming, so
 * nothing jumps when the data arrives.
 */
const LOADING = { role: 'status', 'aria-label': 'Caricamento in corso' } as const;

/** Different lengths, always the same ones: text, not a wall. */
const WIDTHS = ['w-3/5', 'w-2/5', 'w-1/2', 'w-1/3', 'w-2/3'];
const widthOf = (index: number) => WIDTHS[index % WIDTHS.length];

function Line({ index, className }: { index: number; className?: string }) {
  return <Skeleton className={cn('h-3.5', widthOf(index), className)} />;
}

/** A list: rows of two lines in a box, with what stands before them. */
export function RowsSkeleton({
  rows = 4,
  lead,
  boxed = true,
}: {
  rows?: number;
  lead?: 'check' | 'icon' | 'picture';
  boxed?: boolean;
}) {
  return (
    <div {...LOADING} className={cn('divide-y', boxed && 'rounded-xl border bg-card')}>
      {Array.from({ length: rows }, (_, index) => (
        <div key={index} className={cn('flex items-center gap-3', boxed ? 'p-3' : 'py-2')}>
          {lead && (
            <Skeleton
              className={cn(
                'shrink-0',
                lead === 'check' && 'size-4 self-start',
                lead === 'icon' && 'size-5',
                lead === 'picture' && 'size-10',
              )}
            />
          )}
          <div className="min-w-0 flex-1 space-y-2 py-0.5">
            <Line index={index} />
            <Skeleton className="h-3 w-1/4" />
          </div>
        </div>
      ))}
    </div>
  );
}

/** Separate cards: title and some lines. */
export function CardsSkeleton({
  cards = 3,
  lines = 1,
  className = 'space-y-3',
}: {
  cards?: number;
  lines?: number;
  className?: string;
}) {
  return (
    <div {...LOADING} className={className}>
      {Array.from({ length: cards }, (_, index) => (
        <div key={index} className="space-y-3 rounded-xl border bg-card p-4">
          <Skeleton className={cn('h-4', widthOf(index + 1))} />
          <Lines lines={lines} />
        </div>
      ))}
    </div>
  );
}

function Lines({ lines }: { lines: number }) {
  return Array.from({ length: lines }, (_, index) => (
    <Line key={index} index={index} className="h-3" />
  ));
}

/** Text to read; `title` when a heading comes with it. */
export function TextSkeleton({ lines = 3, title = false }: { lines?: number; title?: boolean }) {
  return (
    <div {...LOADING} className="space-y-3">
      {title && <Skeleton className="mb-5 h-7 w-3/4" />}
      <Lines lines={lines} />
    </div>
  );
}

/** Labels with their fields. */
export function FormSkeleton({ fields = 3 }: { fields?: number }) {
  return (
    <div {...LOADING} className="space-y-4">
      {Array.from({ length: fields }, (_, index) => (
        <div key={index} className="space-y-2">
          <Skeleton className="h-3.5 w-24" />
          <Skeleton className="h-9 w-full" />
        </div>
      ))}
    </div>
  );
}
