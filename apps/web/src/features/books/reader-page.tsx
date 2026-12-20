import { useQueryClient } from '@tanstack/react-query';
import {
  ArrowLeft,
  Bookmark,
  BookmarkCheck,
  ChevronLeft,
  ChevronRight,
  List,
  Trash2,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Link, useParams } from 'react-router';
import { BOOK_NOTE_MAX, type BookDetail } from '@qg/shared';
import { FormError } from '@/components/form-error';
import { QGLoader } from '@/components/qg-motion';
import { QueryState } from '@/components/query-state';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { fileUrl } from '@/features/drive/api';
import { isTyping } from '@/lib/is-typing';
import { bookKeys, saveProgress, useBook, useDeleteBookmark, useSaveBookmark } from './api';
import type { Size } from './fold';
import { OpenBook, type OpenBookHandle } from './open-book';
import { PdfBook, pdfErrorMessage } from './pdf';

/** Full-screen reader, above the app shell (the music keeps playing underneath). */
export function ReaderPage() {
  const { id = '' } = useParams();
  const query = useBook(id);
  return createPortal(
    <div className="fixed inset-0 z-40 flex flex-col bg-background pt-[env(safe-area-inset-top)] pb-[env(safe-area-inset-bottom)]">
      {query.data ? (
        <Reader key={query.data.id} detail={query.data} />
      ) : (
        <>
          <TopBar title="Libro" />
          <div className="m-auto w-full max-w-md p-4">
            <QueryState query={query} label="il libro" skeleton={<Opening />}>
              {() => null}
            </QueryState>
          </div>
        </>
      )}
    </div>,
    document.body,
  );
}

function Opening() {
  return (
    <div className="flex flex-col items-center gap-3 text-sm text-muted-foreground">
      <QGLoader />
      Apro il libro…
    </div>
  );
}

function TopBar({ title, children }: { title: string; children?: React.ReactNode }) {
  return (
    <header className="flex h-14 shrink-0 items-center gap-1 border-b px-2">
      <Button variant="ghost" size="icon" asChild>
        <Link to="/libri" aria-label="Torna ai libri">
          <ArrowLeft aria-hidden />
        </Link>
      </Button>
      <h1 className="min-w-0 flex-1 truncate font-semibold">{title}</h1>
      {children}
    </header>
  );
}

/** Opens the PDF and closes it on leaving. */
function usePdf(path: string) {
  const [state, setState] = useState<{ book: PdfBook | null; error: unknown }>({
    book: null,
    error: null,
  });
  useEffect(() => {
    let left = false;
    let opened: PdfBook | null = null;
    PdfBook.open(fileUrl(path, true)).then(
      (book) => {
        opened = book;
        if (left) book.close();
        else setState({ book, error: null });
      },
      (error: unknown) => {
        if (!left) setState({ book: null, error });
      },
    );
    return () => {
      left = true;
      opened?.close();
    };
  }, [path]);
  return state;
}

/** Saves the page reached shortly after each turn, and at once when the app is left. */
function useSavedPosition(id: number, page: number, pages: number | null) {
  const queryClient = useQueryClient();
  const pending = useRef<{ page: number; pages: number } | null>(null);
  const flush = useCallback(() => {
    const progress = pending.current;
    if (!progress) return;
    pending.current = null;
    saveProgress(id, progress).then(
      () => queryClient.invalidateQueries({ queryKey: bookKeys.list }),
      () => {
        // Offline: kept for the next turn or for when the app is left.
        pending.current ??= progress;
      },
    );
  }, [id, queryClient]);
  useEffect(() => {
    if (pages === null) return;
    pending.current = { page, pages };
    const timer = window.setTimeout(flush, 600);
    return () => {
      window.clearTimeout(timer);
    };
  }, [page, pages, flush]);
  useEffect(() => {
    const onHidden = () => {
      if (document.visibilityState === 'hidden') flush();
    };
    document.addEventListener('visibilitychange', onHidden);
    return () => {
      document.removeEventListener('visibilitychange', onHidden);
      flush();
    };
  }, [flush]);
}

/** Room for the book, measured on the element that contains it. */
function useRoom() {
  const ref = useRef<HTMLDivElement>(null);
  const [room, setRoom] = useState<Size | null>(null);
  useLayoutEffect(() => {
    const element = ref.current;
    if (!element) return;
    const measure = () => {
      setRoom({ width: element.clientWidth, height: element.clientHeight });
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => {
      observer.disconnect();
    };
  }, []);
  return { ref, room };
}

/** Page size and layout: two facing pages when the screen is wide enough to read them. */
function layoutBook(room: Size, ratio: number): { size: Size; spread: boolean } {
  const width = Math.max(120, room.width - 24);
  const height = Math.max(160, room.height - 24);
  const single = Math.min(width, height * ratio);
  const facing = Math.min(width / 2, height * ratio);
  const spread = room.width > room.height && facing >= 280 && facing >= single * 0.7;
  const pageWidth = Math.floor(spread ? facing : single);
  return { size: { width: pageWidth, height: Math.floor(pageWidth / ratio) }, spread };
}

function Reader({ detail }: { detail: BookDetail }) {
  const { book, error } = usePdf(detail.path);
  const [page, setPage] = useState(detail.page ?? 1);
  const [zoomed, setZoomed] = useState(false);
  const [listOpen, setListOpen] = useState(false);
  const { ref: roomRef, room } = useRoom();
  const bookRef = useRef<OpenBookHandle>(null);
  const save = useSaveBookmark(detail.id);
  const remove = useDeleteBookmark(detail.id);
  const pages = book?.pages ?? detail.pages ?? null;
  const current = book ? Math.min(page, book.pages) : page;
  const layout = useMemo(() => {
    if (!book || !room) return null;
    const result = layoutBook(room, book.ratio);
    book.resize(result.size);
    return result;
  }, [book, room]);
  // With two facing pages the last one may be the right one: the book is finished all the same.
  const reached =
    layout?.spread && book && current % 2 === 0 ? Math.min(current + 1, book.pages) : current;
  useSavedPosition(
    detail.id,
    reached === book?.pages ? reached : current,
    book && layout ? book.pages : null,
  );
  const marked = useMemo(
    () => new Set(detail.bookmarks.map((bookmark) => bookmark.page)),
    [detail.bookmarks],
  );
  const here = detail.bookmarks.find((bookmark) => bookmark.page === current);

  const goTo = useCallback(
    (next: number) => {
      setPage(Math.max(1, Math.min(book?.pages ?? next, next)));
    },
    [book],
  );
  const step = useCallback(
    (forward: boolean) => {
      if (zoomed) goTo(current + (forward ? 1 : -1));
      else if (forward) bookRef.current?.next();
      else bookRef.current?.previous();
    },
    [zoomed, current, goTo],
  );

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (isTyping(event.target) || listOpen || event.target instanceof HTMLInputElement) return;
      if (event.key === 'ArrowRight' || event.key === 'PageDown') step(true);
      else if (event.key === 'ArrowLeft' || event.key === 'PageUp') step(false);
      else return;
      event.preventDefault();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [step, listOpen]);

  return (
    <>
      <TopBar title={detail.title}>
        <Button
          variant="ghost"
          size="icon"
          aria-label={zoomed ? 'Torna al libro' : 'Ingrandisci la pagina'}
          disabled={!book}
          onClick={() => setZoomed(!zoomed)}
        >
          {zoomed ? <ZoomOut aria-hidden /> : <ZoomIn aria-hidden />}
        </Button>
        <Button
          variant="ghost"
          size="icon"
          aria-label={here ? 'Togli il segnalibro' : 'Metti un segnalibro'}
          aria-pressed={here !== undefined}
          disabled={!book || save.isPending || remove.isPending}
          onClick={() => {
            if (here) remove.mutate(here.id);
            else save.mutate({ page: current, note: null });
          }}
        >
          {here ? <BookmarkCheck className="text-primary" aria-hidden /> : <Bookmark aria-hidden />}
        </Button>
        <Button
          variant="ghost"
          size="icon"
          aria-label="I tuoi segnalibri"
          onClick={() => setListOpen(true)}
        >
          <List aria-hidden />
        </Button>
      </TopBar>

      <div ref={roomRef} className="relative min-h-0 flex-1 overflow-hidden bg-muted">
        {error !== null ? (
          <Alert variant="destructive" className="absolute inset-x-4 top-4 mx-auto max-w-md">
            <AlertTitle>Il libro non si apre</AlertTitle>
            <AlertDescription>{pdfErrorMessage(error)}</AlertDescription>
          </Alert>
        ) : !book || !layout || !room ? (
          <div className="flex size-full items-center justify-center">
            <Opening />
          </div>
        ) : zoomed ? (
          <ZoomedPage book={book} page={current} room={room} />
        ) : (
          <div className="flex size-full items-center justify-center">
            <OpenBook
              ref={bookRef}
              book={book}
              page={current}
              size={layout.size}
              spread={layout.spread}
              marked={marked}
              onPageChange={goTo}
            />
          </div>
        )}
      </div>
      <FormError error={save.error ?? remove.error} />

      <footer className="flex shrink-0 items-center gap-2 border-t px-2 py-2">
        <Button
          variant="ghost"
          size="icon"
          aria-label="Pagina precedente"
          disabled={!book || current <= 1}
          onClick={() => step(false)}
        >
          <ChevronLeft aria-hidden />
        </Button>
        <PageSlider page={current} pages={pages} enabled={book !== null} onChange={goTo} />
        <Button
          variant="ghost"
          size="icon"
          aria-label="Pagina successiva"
          disabled={!book || current >= book.pages}
          onClick={() => step(true)}
        >
          <ChevronRight aria-hidden />
        </Button>
      </footer>

      {listOpen && (
        <BookmarksDialog
          detail={detail}
          onGo={(target) => {
            goTo(target);
            setListOpen(false);
          }}
          onClose={() => setListOpen(false)}
        />
      )}
    </>
  );
}

/** Jumps anywhere in the book; the page changes when the slider is let go. */
function PageSlider({
  page,
  pages,
  enabled,
  onChange,
}: {
  page: number;
  pages: number | null;
  enabled: boolean;
  onChange: (page: number) => void;
}) {
  const [moving, setMoving] = useState<number | null>(null);
  const shown = moving ?? page;
  const commit = () => {
    if (moving !== null) onChange(moving);
    setMoving(null);
  };
  return (
    <div className="flex min-w-0 flex-1 flex-col items-center gap-1">
      <input
        type="range"
        min={1}
        max={pages ?? shown}
        value={shown}
        disabled={!enabled}
        aria-label="Pagina"
        aria-valuetext={`Pagina ${String(shown)}`}
        className="h-6 w-full max-w-xl accent-primary"
        onChange={(event) => setMoving(Number(event.target.value))}
        onPointerUp={commit}
        onKeyUp={commit}
        onBlur={commit}
      />
      <p className="qg-num text-xs text-muted-foreground">
        Pagina {shown}
        {pages !== null && ` di ${String(pages)}`}
      </p>
    </div>
  );
}

/** One page enlarged, to scroll around in: for small print. */
function ZoomedPage({ book, page, room }: { book: PdfBook; page: number; room: Size }) {
  const host = useRef<HTMLDivElement>(null);
  useEffect(() => {
    let current = true;
    const width = Math.min(room.width * 2, 1600);
    book.draw(page, { width, height: Number.MAX_SAFE_INTEGER }).then(
      (canvas) => {
        if (!current || !host.current) return;
        host.current.replaceChildren(canvas);
        host.current.parentElement?.scrollTo({ top: 0, left: 0 });
      },
      () => undefined,
    );
    return () => {
      current = false;
    };
  }, [book, page, room.width]);
  return (
    <div className="size-full overflow-auto overscroll-contain">
      <div ref={host} className="mx-auto w-fit" role="img" aria-label={`Pagina ${String(page)}`} />
    </div>
  );
}

function BookmarksDialog({
  detail,
  onGo,
  onClose,
}: {
  detail: BookDetail;
  onGo: (page: number) => void;
  onClose: () => void;
}) {
  const save = useSaveBookmark(detail.id);
  const remove = useDeleteBookmark(detail.id);
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Segnalibri</DialogTitle>
          <DialogDescription>
            {detail.bookmarks.length === 0
              ? 'Non ne hai ancora: tocca il segnalibro in alto per segnare la pagina aperta.'
              : 'La pagina dove arrivi si salva da sola; qui trovi quelle che hai segnato tu.'}
          </DialogDescription>
        </DialogHeader>
        <ul className="space-y-2">
          {detail.bookmarks.map((bookmark) => (
            <li key={bookmark.page} className="flex items-center gap-2">
              <Button variant="outline" onClick={() => onGo(bookmark.page)}>
                <span className="qg-num">Pag. {bookmark.page}</span>
              </Button>
              <Input
                defaultValue={bookmark.note ?? ''}
                maxLength={BOOK_NOTE_MAX}
                placeholder="Nota"
                aria-label={`Nota per la pagina ${String(bookmark.page)}`}
                onBlur={(event) => {
                  const note = event.target.value.trim() || null;
                  if (note !== bookmark.note) save.mutate({ page: bookmark.page, note });
                }}
              />
              <Button
                variant="ghost"
                size="icon"
                aria-label={`Togli il segnalibro a pagina ${String(bookmark.page)}`}
                disabled={remove.isPending}
                onClick={() => remove.mutate(bookmark.id)}
              >
                <Trash2 aria-hidden />
              </Button>
            </li>
          ))}
        </ul>
        <FormError error={save.error ?? remove.error} />
      </DialogContent>
    </Dialog>
  );
}
