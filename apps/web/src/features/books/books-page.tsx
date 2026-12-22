import { useQueryClient } from '@tanstack/react-query';
import { Upload } from 'lucide-react';
import { useRef } from 'react';
import { Link } from 'react-router';
import { toast } from 'sonner';
import { BOOKS_FOLDER, type Book } from '@qg/shared';
import { QGEmpty } from '@/components/qg-motion';
import { QueryState } from '@/components/query-state';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { uploadManager } from '@/features/drive/upload-manager';
import { StaggerItem } from '@/lib/motion';
import { useInView } from '@/lib/use-in-view';
import { AddLinkDialog } from './add-link-dialog';
import { bookKeys, useBooks } from './api';
import { useCover } from './cover';

/** «Libri»: the PDFs of the cloud's «Libri» folder, the last read first. */
export function BooksPage() {
  const books = useBooks();
  const queryClient = useQueryClient();
  const input = useRef<HTMLInputElement>(null);

  const upload = (files: File[]) => {
    const pdfs = files.filter((file) => /\.pdf$/i.test(file.name));
    if (pdfs.length < files.length) toast.error('Qui si possono caricare solo file PDF.');
    if (pdfs.length === 0) return;
    uploadManager.add(pdfs, BOOKS_FOLDER, {
      onDone: () => void queryClient.invalidateQueries({ queryKey: bookKeys.list }),
    });
  };

  return (
    <div className="space-y-6">
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div className="space-y-1">
          <h1 className="qg-display">Libri</h1>
          <p className="text-sm text-muted-foreground">
            I PDF della cartella «Libri» del tuo cloud.
          </p>
        </div>
        <div className="flex gap-2">
          <AddLinkDialog />
          <Button onClick={() => input.current?.click()}>
            <Upload aria-hidden />
            Carica
          </Button>
        </div>
        <input
          ref={input}
          type="file"
          accept="application/pdf,.pdf"
          multiple
          hidden
          aria-label="Scegli i libri da caricare"
          onChange={(event) => {
            upload([...(event.target.files ?? [])]);
            event.target.value = '';
          }}
        />
      </header>
      <QueryState
        query={books}
        label="i libri"
        skeleton={
          <div role="status" aria-label="Caricamento in corso" className={GRID}>
            {Array.from({ length: 4 }, (_, index) => (
              <Skeleton key={index} className="aspect-[2/3]" />
            ))}
          </div>
        }
      >
        {(list) =>
          list.length === 0 ? (
            <QGEmpty className="rounded-xl border border-dashed px-4 py-10 text-center text-sm text-muted-foreground">
              <p>
                Nessun libro: carica un PDF da qui, oppure mettilo nella cartella «Libri» del cloud.
              </p>
            </QGEmpty>
          ) : (
            <ul className={GRID} aria-label="I tuoi libri">
              {list.map((book, index) => (
                <li key={book.id}>
                  <StaggerItem index={index}>
                    <BookTile book={book} />
                  </StaggerItem>
                </li>
              ))}
            </ul>
          )
        }
      </QueryState>
    </div>
  );
}

const GRID = 'grid grid-cols-2 gap-x-4 gap-y-6 @md:grid-cols-3 @3xl:grid-cols-5';

function BookTile({ book }: { book: Book }) {
  const { ref, inView } = useInView<HTMLAnchorElement>();
  const cover = useCover(book, inView);
  const percent =
    book.page !== null && book.pages ? Math.round((book.page / book.pages) * 100) : null;
  return (
    <Link
      ref={ref}
      to={`/libri/${String(book.id)}`}
      className="group block space-y-2 rounded-lg outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
    >
      {/* The PDF's first page; until it is drawn, a cloth cover with the title printed on it. */}
      <div className="relative flex aspect-[2/3] flex-col overflow-hidden rounded-l-sm rounded-r-lg bg-primary p-4 pl-7 text-primary-foreground shadow-md transition-transform duration-200 group-hover:-translate-y-1 group-active:scale-98">
        <span
          className="absolute inset-y-0 left-0 w-4 border-r border-black/20 bg-black/15"
          aria-hidden
        />
        {cover ? (
          <img
            src={cover}
            alt=""
            className="absolute inset-0 size-full animate-in object-cover duration-300 fade-in"
          />
        ) : (
          <>
            <span className="line-clamp-6 font-semibold text-balance break-words">
              {book.title}
            </span>
            {book.folder && <span className="mt-auto truncate text-xs">{book.folder}</span>}
          </>
        )}
      </div>
      {cover && <p className="line-clamp-2 text-sm font-medium break-words">{book.title}</p>}
      {percent === null ? (
        <p className="text-xs text-muted-foreground">Da iniziare</p>
      ) : (
        <div className="space-y-1">
          <div className="h-1.5 overflow-hidden rounded-full bg-muted" aria-hidden>
            <div
              className="h-full rounded-full bg-primary"
              style={{ width: `${String(percent)}%` }}
            />
          </div>
          <p className="qg-num text-xs text-muted-foreground">
            {percent === 100 ? 'Finito' : `Pagina ${String(book.page)} di ${String(book.pages)}`}
          </p>
        </div>
      )}
    </Link>
  );
}
