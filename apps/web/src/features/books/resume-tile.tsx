import { Link } from 'react-router';
import { useCurrentBook } from './api';

/** Small tile at the top of the Home with the book being read; nothing when there is none. */
export function ResumeTile() {
  const book = useCurrentBook().data;
  if (!book) return null;
  return (
    <Link
      to={`/libri/${String(book.id)}`}
      className="qg-fade-up flex w-fit max-w-full items-center gap-3 rounded-xl border bg-card py-2 pr-4 pl-2 outline-none focus-visible:ring-3 focus-visible:ring-ring/50 active:scale-98"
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
  );
}
