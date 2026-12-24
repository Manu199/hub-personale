import { X } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Link } from 'react-router';
import { toast } from 'sonner';
import { Skeleton } from '@/components/ui/skeleton';
import { errorMessage } from '@/lib/api';
import { useCurrentBook, useHideCurrentBook } from './api';

const SHOWN_KEY = 'qg.home.resume';

function wasShown(): boolean {
  try {
    return localStorage.getItem(SHOWN_KEY) === '1';
  } catch {
    return false;
  }
}

/** Small tile at the top of the Home with the book being read; nothing when there is none. */
export function ResumeTile() {
  const { data: book, isPending } = useCurrentBook();
  const hide = useHideCurrentBook();
  // The tile there was last time keeps its place while loading, or the page below would jump.
  const [expected] = useState(wasShown);
  const shown = Boolean(book);
  useEffect(() => {
    if (isPending) return;
    try {
      localStorage.setItem(SHOWN_KEY, shown ? '1' : '0');
    } catch {
      // Only the reserved place is lost.
    }
  }, [isPending, shown]);
  if (isPending && expected) return <Skeleton className="h-[70px] w-64 rounded-xl" />;
  if (!book) return null;
  return (
    <div className="qg-fade-up flex w-fit max-w-full items-center rounded-xl border bg-card">
      <Link
        to={`/libri/${String(book.id)}`}
        className="flex min-w-0 items-center gap-3 rounded-xl py-2 pr-1 pl-2 outline-none focus-visible:ring-3 focus-visible:ring-ring/50 active:scale-98"
      >
        <span
          className="h-12 w-9 shrink-0 rounded-l-xs rounded-r-md border-l-5 border-black/25 bg-primary shadow-sm"
          aria-hidden
        />
        <span className="min-w-0">
          <span className="block text-xs text-muted-foreground">Riprendi a leggere</span>
          <span className="block max-w-64 truncate text-sm font-medium">{book.title}</span>
          <span className="qg-num block text-xs text-muted-foreground">
            Pagina {book.page} di {book.pages}
          </span>
        </span>
      </Link>
      <button
        type="button"
        aria-label="Togli il libro dalla Home"
        disabled={hide.isPending}
        onClick={() => {
          // The tile disappears on success, so not with the callbacks of `mutate`.
          void hide.mutateAsync().then(
            () => toast.success('Tolto dalla Home: ricompare quando riapri il libro.'),
            (error: unknown) => toast.error(errorMessage(error)),
          );
        }}
        className="grid size-11 shrink-0 place-items-center rounded-xl text-muted-foreground outline-none hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50"
      >
        <X className="size-4" aria-hidden />
      </button>
    </div>
  );
}
