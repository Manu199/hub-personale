import { CardsSkeleton } from '@/components/skeletons';
import {
  ArrowDown,
  ArrowUp,
  Check,
  ExternalLink,
  MoreHorizontal,
  Pencil,
  Plus,
  RefreshCw,
  Search,
  Trash2,
  Undo2,
} from 'lucide-react';
import { useId, useState } from 'react';
import { useSearchParams } from 'react-router';
import { toast } from 'sonner';
import {
  BOOKMARK_DESCRIPTION_MAX,
  BOOKMARK_TITLE_MAX,
  BOOKMARK_URL_MAX,
  type Bookmark,
  type BookmarkStatus,
} from '@qg/shared';
import { Field } from '@/components/field';
import { FormError } from '@/components/form-error';
import { QueryState } from '@/components/query-state';
import { SortableList } from '@/components/sortable-list';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { Input } from '@/components/ui/input';
import { QGSaveButton } from '@/components/qg-save-button';
import { useAfterSaved } from '@/lib/use-after-saved';
import { ApiError, errorMessage } from '@/lib/api';
import { formatRelative } from '@/lib/format';
import { useDebounced } from '@/lib/use-debounced';
import { moved } from '@/lib/moved';
import { QGSegment } from '@/components/qg-segment';
import { QGSwipeRow } from '@/components/qg-rows';
import { deleteWithUndo, offerUndo, usePendingDeletes } from '@/lib/undo';
import { cn } from '@/lib/utils';
import {
  bookmarkImageUrl,
  useBookmarks,
  useCreateBookmark,
  useDeleteBookmark,
  useRefreshBookmark,
  useReorderBookmarks,
  useUpdateBookmark,
} from './api';
import { formatTags, parseTagInput } from './tags';
import { QGEmpty } from '@/components/qg-motion';

const STATUS_OPTIONS: { value: BookmarkStatus; label: string }[] = [
  { value: 'unread', label: 'Da leggere' },
  { value: 'read', label: 'Letti' },
  { value: 'all', label: 'Tutti' },
];

export function BookmarksPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const [status, setStatus] = useState<BookmarkStatus>('unread');
  const [tag, setTag] = useState('');
  const [text, setText] = useState('');
  const q = useDebounced(text.trim(), 250);
  const bookmarks = useBookmarks(status, tag, q);
  const [editing, setEditing] = useState<Bookmark | null>(null);
  const reorder = useReorderBookmarks();
  const deleting = usePendingDeletes();

  return (
    <div className="space-y-6">
      <header className="space-y-1">
        <h1 className="qg-display">Segnalibri</h1>
        <p className="text-sm text-muted-foreground">
          {bookmarks.data && bookmarks.data.unread > 0
            ? `${String(bookmarks.data.unread)} da leggere.`
            : 'Link da leggere con calma.'}
        </p>
      </header>

      <AddBookmark
        autoFocus={searchParams.get('nuovo') === '1'}
        onAdded={() => {
          if (searchParams.has('nuovo')) setSearchParams({}, { replace: true });
        }}
      />

      <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
        <QGSegment
          label="Quali mostrare"
          options={STATUS_OPTIONS}
          value={status}
          onChange={setStatus}
        />
        <div className="relative flex-1">
          <Search
            className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground"
            aria-hidden
          />
          <Input
            type="search"
            aria-label="Cerca tra i segnalibri"
            placeholder="Cerca per titolo, sito, descrizione…"
            value={text}
            onChange={(event) => setText(event.target.value)}
            className="pl-9"
          />
        </div>
      </div>

      {bookmarks.data && bookmarks.data.tags.length > 0 && (
        <div className="flex flex-wrap gap-1.5" role="group" aria-label="Filtra per tag">
          {bookmarks.data.tags.map((item) => (
            <button
              key={item.name}
              type="button"
              aria-pressed={tag === item.name}
              onClick={() => setTag(tag === item.name ? '' : item.name)}
              className={cn(
                'rounded-full border px-2.5 py-0.5 text-xs focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none',
                tag === item.name
                  ? 'border-primary bg-primary text-primary-foreground'
                  : 'hover:bg-accent',
              )}
            >
              #{item.name} <span className="opacity-70">{item.count}</span>
            </button>
          ))}
        </div>
      )}

      <QueryState query={bookmarks} label="i segnalibri" skeleton={<CardsSkeleton lines={2} />}>
        {(data) =>
          data.bookmarks.length === 0 ? (
            <EmptyState status={status} filtered={tag !== '' || q !== ''} />
          ) : (
            <SortableList
              items={data.bookmarks}
              getId={(bookmark) => bookmark.id}
              onReorder={(next) => reorder.mutateAsync(next.map((bookmark) => bookmark.id))}
              // Search results are only a part of the list.
              disabled={tag !== '' || q !== ''}
              className="space-y-3"
              aria-label="Segnalibri"
              closed={(bookmark) => deleting.has(`bookmark:${String(bookmark.id)}`)}
              cards
              hint
            >
              {(bookmark, index) => (
                <BookmarkCard
                  bookmark={bookmark}
                  onEdit={() => setEditing(bookmark)}
                  move={
                    tag !== '' || q !== ''
                      ? undefined
                      : {
                          up: index > 0,
                          down: index < data.bookmarks.length - 1,
                          by: (delta) =>
                            reorder.mutate(
                              moved(
                                data.bookmarks.map((item) => item.id),
                                index,
                                delta,
                              ),
                              { onError: (error) => toast.error(errorMessage(error)) },
                            ),
                        }
                  }
                />
              )}
            </SortableList>
          )
        }
      </QueryState>

      <EditBookmarkDialog bookmark={editing} onClose={() => setEditing(null)} />
    </div>
  );
}

function EmptyState({ status, filtered }: { status: BookmarkStatus; filtered: boolean }) {
  let message = 'Nessun segnalibro: incolla qui sopra il primo link.';
  if (filtered) message = 'Nessun segnalibro corrisponde alla ricerca.';
  else if (status === 'unread') message = 'Hai letto tutto. Ottimo lavoro!';
  else if (status === 'read') message = 'Nessun link segnato come letto.';
  return (
    <QGEmpty className="rounded-xl border border-dashed px-4 py-10 text-center text-sm text-muted-foreground">
      <p>{message}</p>
    </QGEmpty>
  );
}

function AddBookmark({ autoFocus, onAdded }: { autoFocus: boolean; onAdded: () => void }) {
  const id = useId();
  const [url, setUrl] = useState('');
  const [tags, setTags] = useState('');
  const create = useCreateBookmark();
  const issues = create.error instanceof ApiError ? create.error.issues : [];
  const urlIssue = issues.find((item) => item.path.startsWith('url'))?.message;

  const submit = (event: React.SyntheticEvent) => {
    event.preventDefault();
    if (create.isPending) return;
    create.mutate(
      { url: url.trim(), tags: parseTagInput(tags) },
      {
        onSuccess: (bookmark) => {
          setUrl('');
          setTags('');
          onAdded();
          toast.success(
            bookmark.previewFailed
              ? 'Link salvato. Non sono riuscito a leggere la pagina: titolo e anteprima mancano.'
              : `Salvato: «${bookmark.title}».`,
          );
        },
      },
    );
  };

  return (
    <Card className="p-4">
      <form onSubmit={submit} className="space-y-3" noValidate>
        <div className="grid gap-3 sm:grid-cols-[1fr_14rem_auto] sm:items-end">
          <Field id={`${id}-url`} label="Link" error={urlIssue}>
            <Input
              id={`${id}-url`}
              type="url"
              inputMode="url"
              // Opened from "Salva un link" (Ctrl+K): ready to paste.
              // eslint-disable-next-line jsx-a11y-x/no-autofocus
              autoFocus={autoFocus}
              placeholder="https://…"
              value={url}
              maxLength={BOOKMARK_URL_MAX}
              onChange={(event) => setUrl(event.target.value)}
              required
            />
          </Field>
          <Field id={`${id}-tags`} label="Tag (facoltativi)">
            <Input
              id={`${id}-tags`}
              placeholder="#reti #video"
              value={tags}
              onChange={(event) => setTags(event.target.value)}
            />
          </Field>
          <QGSaveButton type="submit" mutation={create} disabled={url.trim() === ''}>
            <Plus aria-hidden />
            Salva
          </QGSaveButton>
        </div>
        {!urlIssue && <FormError error={create.error} />}
      </form>
    </Card>
  );
}

function BookmarkCard({
  bookmark,
  onEdit,
  move,
}: {
  bookmark: Bookmark;
  onEdit: () => void;
  move: { up: boolean; down: boolean; by: (delta: 1 | -1) => void } | undefined;
}) {
  const update = useUpdateBookmark();
  const refresh = useRefreshBookmark();
  const remove = useDeleteBookmark();
  const read = bookmark.readAt !== null;

  const toggleRead = () => {
    update.mutate(
      { id: bookmark.id, update: { read: !read } },
      {
        onSuccess: () =>
          toast.success(read ? 'Rimesso tra quelli da leggere.' : 'Segnato come letto.'),
        onError: (error) => toast.error(errorMessage(error)),
      },
    );
  };

  const markRead = async () => {
    try {
      await update.mutateAsync({ id: bookmark.id, update: { read: true } });
    } catch (error) {
      toast.error(errorMessage(error));
      throw error;
    }
    void offerUndo('Segnato come letto.', () =>
      update.mutateAsync({ id: bookmark.id, update: { read: false } }),
    );
  };

  const card = (
    <Card className={cn('qg-row flex-row gap-4 p-4', read && 'opacity-75')}>
      {bookmark.hasImage && (
        <img
          src={bookmarkImageUrl(bookmark.id)}
          alt=""
          loading="lazy"
          className="hidden size-20 shrink-0 rounded-md border object-cover sm:block"
        />
      )}
      <div className="min-w-0 flex-1 space-y-1">
        <h2 className="leading-snug font-medium">
          <a href={bookmark.url} target="_blank" rel="noopener noreferrer" className="qg-row-main">
            {bookmark.title}
            <ExternalLink
              className="ml-1 inline size-3.5 text-muted-foreground"
              aria-label="(si apre in una nuova scheda)"
            />
          </a>
        </h2>
        <p className="truncate text-xs text-muted-foreground">
          {bookmark.siteName} · salvato {formatRelative(bookmark.createdAt)}
          {read && bookmark.readAt ? ` · letto ${formatRelative(bookmark.readAt)}` : ''}
        </p>
        {bookmark.description && (
          <p className="line-clamp-2 text-sm text-muted-foreground">{bookmark.description}</p>
        )}
        {bookmark.tags.length > 0 && (
          <div className="flex flex-wrap gap-x-2 text-xs text-muted-foreground">
            {bookmark.tags.map((tag) => (
              <span key={tag}>#{tag}</span>
            ))}
          </div>
        )}
      </div>
      <div className="flex shrink-0 flex-col items-end gap-1 sm:flex-row sm:items-start">
        <Button
          variant="ghost"
          size="icon"
          aria-label={
            read ? `Rimetti «${bookmark.title}» da leggere` : `Segna «${bookmark.title}» come letto`
          }
          title={read ? 'Rimetti da leggere' : 'Segna come letto'}
          onClick={toggleRead}
          disabled={update.isPending}
        >
          {read ? <Undo2 aria-hidden /> : <Check aria-hidden />}
        </Button>
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button variant="ghost" size="icon" aria-label={`Altre azioni per «${bookmark.title}»`}>
              <MoreHorizontal aria-hidden />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            <DropdownMenuItem onSelect={onEdit}>
              <Pencil aria-hidden />
              Modifica
            </DropdownMenuItem>
            <DropdownMenuItem
              onSelect={() =>
                refresh.mutate(bookmark.id, {
                  onSuccess: () => toast.success('Anteprima aggiornata.'),
                  onError: (error) => toast.error(errorMessage(error)),
                })
              }
            >
              <RefreshCw aria-hidden />
              Rileggi la pagina
            </DropdownMenuItem>
            {move && (
              <>
                <DropdownMenuItem disabled={!move.up} onSelect={() => move.by(-1)}>
                  <ArrowUp aria-hidden />
                  Sposta su
                </DropdownMenuItem>
                <DropdownMenuItem disabled={!move.down} onSelect={() => move.by(1)}>
                  <ArrowDown aria-hidden />
                  Sposta giù
                </DropdownMenuItem>
              </>
            )}
            <DropdownMenuSeparator />
            <DropdownMenuItem
              variant="destructive"
              onSelect={() =>
                void deleteWithUndo(
                  `bookmark:${String(bookmark.id)}`,
                  'Segnalibro eliminato.',
                  () => remove.mutateAsync(bookmark.id),
                )
              }
            >
              <Trash2 aria-hidden />
              Elimina
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
    </Card>
  );
  // Read ones have nothing left to put away.
  if (read) return card;
  return (
    <QGSwipeRow label="Letto" icon={<Check className="size-5" aria-hidden />} onAction={markRead}>
      {card}
    </QGSwipeRow>
  );
}

function EditBookmarkDialog({
  bookmark,
  onClose,
}: {
  bookmark: Bookmark | null;
  onClose: () => void;
}) {
  return (
    <Dialog open={bookmark !== null} onOpenChange={(open) => !open && onClose()}>
      <DialogContent>
        {bookmark && <EditBookmarkForm key={bookmark.id} bookmark={bookmark} onDone={onClose} />}
      </DialogContent>
    </Dialog>
  );
}

function EditBookmarkForm({ bookmark, onDone }: { bookmark: Bookmark; onDone: () => void }) {
  const id = useId();
  const [title, setTitle] = useState(bookmark.title);
  const [description, setDescription] = useState(bookmark.description);
  const [tags, setTags] = useState(formatTags(bookmark.tags));
  const afterSaved = useAfterSaved();
  const update = useUpdateBookmark();
  const issues = update.error instanceof ApiError ? update.error.issues : [];
  const issue = (field: string) => issues.find((item) => item.path.startsWith(field))?.message;

  const submit = (event: React.SyntheticEvent) => {
    event.preventDefault();
    update.mutate(
      { id: bookmark.id, update: { title, description, tags: parseTagInput(tags) } },
      {
        onSuccess: () => {
          toast.success('Segnalibro aggiornato.');
          afterSaved(onDone);
        },
      },
    );
  };

  return (
    <form onSubmit={submit} className="space-y-4" noValidate>
      <DialogHeader>
        <DialogTitle>Modifica segnalibro</DialogTitle>
        <DialogDescription className="truncate">{bookmark.url}</DialogDescription>
      </DialogHeader>
      <Field id={`${id}-title`} label="Titolo" error={issue('title')}>
        <Input
          id={`${id}-title`}
          value={title}
          maxLength={BOOKMARK_TITLE_MAX}
          onChange={(event) => setTitle(event.target.value)}
          required
        />
      </Field>
      <Field id={`${id}-description`} label="Descrizione" error={issue('description')}>
        <textarea
          id={`${id}-description`}
          value={description}
          rows={3}
          maxLength={BOOKMARK_DESCRIPTION_MAX}
          onChange={(event) => setDescription(event.target.value)}
          className="w-full rounded-lg border border-input bg-card dark:bg-input/30 px-3 py-2 text-sm focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
        />
      </Field>
      <Field
        id={`${id}-tags`}
        label="Tag"
        hint="Separati da spazi, per esempio #reti #video."
        error={issue('tags')}
      >
        <Input id={`${id}-tags`} value={tags} onChange={(event) => setTags(event.target.value)} />
      </Field>
      <FormError error={issues.length > 0 ? null : update.error} />
      <DialogFooter>
        <Button type="button" variant="outline" onClick={onDone}>
          Annulla
        </Button>
        <QGSaveButton type="submit" mutation={update}>
          Salva
        </QGSaveButton>
      </DialogFooter>
    </form>
  );
}
