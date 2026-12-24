import { useQuery } from '@tanstack/react-query';
import {
  BookMarked,
  CalendarDays,
  File,
  Folder,
  ListChecks,
  Lock,
  NotebookPen,
  Plus,
  Search,
  type LucideIcon,
} from 'lucide-react';
import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router';
import { globalSearchResultsSchema, SEARCH_QUERY_MIN, type GlobalSearchResults } from '@qg/shared';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog';
import { snippetParts } from '@/features/diary/snippet';
import { apiRequest, errorMessage } from '@/lib/api';
import { foldText, OPEN_PALETTE_EVENT } from '@/lib/command-palette';
import { formatCalendarDate } from '@/lib/format';
import { romeToday } from '@/lib/rome-time';
import { useDebounced } from '@/lib/use-debounced';
import { cn } from '@/lib/utils';
import { NAV_ITEMS } from './nav-items';
import { QGAnimatedMark } from '@/components/qg-motion';

interface PaletteItem {
  id: string;
  group: string;
  icon: LucideIcon;
  label: string;
  /** Second line: date, folder, address… */
  detail?: string | undefined;
  /** Search snippet with highlighted words. */
  snippet?: string | null | undefined;
  run: () => void;
}

const ACTIONS: { label: string; to: string; icon: LucideIcon }[] = [
  { label: 'Nuova voce del diario', to: '/diario/nuova', icon: NotebookPen },
  { label: 'Nuova spesa', to: '/spese?nuova=1', icon: Plus },
  { label: 'Salva un link da leggere', to: '/segnalibri?nuovo=1', icon: BookMarked },
];

function useGlobalSearch(q: string) {
  const enabled = q.length >= SEARCH_QUERY_MIN;
  return useQuery({
    queryKey: ['search', q],
    queryFn: ({ signal }) =>
      apiRequest(`/api/search?q=${encodeURIComponent(q)}`, globalSearchResultsSchema, { signal }),
    enabled,
    staleTime: 30_000,
    placeholderData: (previous) => (enabled ? previous : undefined),
  });
}

function romeDate(iso: string): string {
  return romeToday(new Date(iso));
}

function resultItems(
  results: GlobalSearchResults,
  go: (to: string) => void,
  open: (url: string) => void,
): PaletteItem[] {
  return [
    ...results.entries.map((entry) => ({
      id: `entry-${entry.id}`,
      group: 'Diario',
      icon: entry.locked ? Lock : NotebookPen,
      label: entry.locked ? 'Voce privata' : (entry.title ?? 'Senza titolo'),
      detail: formatCalendarDate(romeDate(entry.occurredAt)),
      snippet: entry.locked ? null : entry.snippet,
      run: () => go(`/diario/${entry.id}`),
    })),
    ...results.events.map((event) => ({
      id: `event-${event.uid}`,
      group: 'Calendario',
      icon: CalendarDays,
      label: event.title,
      detail: `${formatCalendarDate(event.date)}${event.time ? ` alle ${event.time}` : ''}${event.recurring ? ' · si ripete' : ''}`,
      run: () => go(`/calendario?data=${event.date}`),
    })),
    ...results.tasks.map((task) => ({
      id: `task-${task.uid}`,
      group: 'To-do',
      icon: ListChecks,
      label: task.title,
      detail: [
        task.done ? 'Completata' : null,
        task.dueDate ? `scadenza ${formatCalendarDate(task.dueDate)}` : null,
      ]
        .filter(Boolean)
        .join(' · '),
      run: () => go('/attivita'),
    })),
    ...results.files.items.map((file) => ({
      id: `file-${file.path}`,
      group: 'File',
      icon: file.kind === 'folder' ? Folder : File,
      label: file.name,
      detail: file.folder,
      run: () => go(`/drive?path=${encodeURIComponent(file.folder)}`),
    })),
    ...results.bookmarks.map((bookmark) => ({
      id: `bookmark-${String(bookmark.id)}`,
      group: 'Segnalibri',
      icon: BookMarked,
      label: bookmark.title,
      detail: `${bookmark.url}${bookmark.read ? ' · letto' : ''}`,
      run: () => open(bookmark.url),
    })),
  ];
}

/** Ctrl+K (⌘K): jump to a page, start an action, or search everything. */
export function CommandPalette() {
  const [open, setOpen] = useState(false);

  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if ((event.ctrlKey || event.metaKey) && !event.altKey && event.key.toLowerCase() === 'k') {
        event.preventDefault();
        setOpen((value) => !value);
      }
    }
    function onOpen() {
      setOpen(true);
    }
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener(OPEN_PALETTE_EVENT, onOpen);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener(OPEN_PALETTE_EVENT, onOpen);
    };
  }, []);

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogContent
        className="top-[12%] translate-y-0 gap-0 p-0 sm:max-w-xl"
        showCloseButton={false}
      >
        <DialogTitle className="sr-only">Cerca</DialogTitle>
        <DialogDescription className="sr-only">
          Cerca nel diario, nel calendario, tra i to-do, i file e i segnalibri, oppure vai a una
          pagina. Frecce per scegliere, Invio per aprire.
        </DialogDescription>
        {/* Remounted at every opening: the search starts empty. */}
        {open && (
          <PaletteBody
            onClose={() => {
              setOpen(false);
            }}
          />
        )}
      </DialogContent>
    </Dialog>
  );
}

function PaletteBody({ onClose }: { onClose: () => void }) {
  const navigate = useNavigate();
  const [text, setText] = useState('');
  const [active, setActive] = useState(0);
  const q = useDebounced(text.trim(), 200);
  const search = useGlobalSearch(q);
  const listId = useId();
  const listRef = useRef<HTMLDivElement>(null);
  const barRef = useRef<HTMLDivElement>(null);

  const items = useMemo(() => {
    const go = (to: string) => {
      onClose();
      void navigate(to);
    };
    const open = (url: string) => {
      onClose();
      window.open(url, '_blank', 'noopener,noreferrer');
    };
    const term = foldText(text.trim());
    const pages: PaletteItem[] = NAV_ITEMS.filter(
      (item) => term === '' || foldText(item.label).includes(term),
    ).map((item) => ({
      id: `page-${item.to}`,
      group: 'Vai a',
      icon: item.icon,
      label: item.label,
      run: () => go(item.to),
    }));
    const actions: PaletteItem[] = ACTIONS.filter(
      (action) => term === '' || foldText(action.label).includes(term),
    ).map((action) => ({
      id: `action-${action.to}`,
      group: 'Azioni',
      icon: action.icon,
      label: action.label,
      run: () => go(action.to),
    }));
    const found =
      search.data && q.length >= SEARCH_QUERY_MIN ? resultItems(search.data, go, open) : [];
    return term === '' ? [...pages, ...actions] : [...found, ...pages, ...actions];
  }, [text, q, search.data, navigate, onClose]);

  const current = Math.min(active, Math.max(items.length - 1, 0));
  const activeItem = items[current];

  useEffect(() => {
    if (!activeItem) return;
    listRef.current
      ?.querySelector(`[data-id="${CSS.escape(activeItem.id)}"]`)
      ?.scrollIntoView({ block: 'nearest' });
  }, [activeItem]);

  useLayoutEffect(() => {
    const bar = barRef.current;
    const row = activeItem
      ? listRef.current?.querySelector<HTMLElement>(`[data-id="${CSS.escape(activeItem.id)}"]`)
      : null;
    if (!bar) return;
    bar.style.top = `${String(row?.offsetTop ?? 0)}px`;
    bar.style.height = `${String(row?.offsetHeight ?? 0)}px`;
  }, [activeItem]);

  const onKeyDown = (event: React.KeyboardEvent) => {
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      setActive(items.length === 0 ? 0 : (current + 1) % items.length);
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      setActive(items.length === 0 ? 0 : (current - 1 + items.length) % items.length);
    } else if (event.key === 'Enter') {
      event.preventDefault();
      activeItem?.run();
    }
  };

  const searching = q.length >= SEARCH_QUERY_MIN && search.isFetching;
  const groups: { name: string; items: PaletteItem[] }[] = [];
  for (const item of items) {
    const last = groups.at(-1);
    if (last?.name === item.group) last.items.push(item);
    else groups.push({ name: item.group, items: [item] });
  }

  return (
    <div>
      <div className="flex items-center gap-2 border-b px-3">
        {searching ? (
          <QGAnimatedMark variant="loader" size={16} className="shrink-0" />
        ) : (
          <Search className="size-4 shrink-0 text-muted-foreground" aria-hidden />
        )}
        <input
          // The palette exists to type into it right away.
          // eslint-disable-next-line jsx-a11y-x/no-autofocus
          autoFocus
          role="combobox"
          aria-expanded="true"
          aria-controls={listId}
          aria-autocomplete="list"
          aria-activedescendant={activeItem ? `${listId}-${activeItem.id}` : undefined}
          aria-label="Cerca o vai a una pagina"
          placeholder="Cerca nel diario, calendario, to-do, file, segnalibri…"
          className="h-12 min-w-0 flex-1 bg-transparent text-base outline-none placeholder:text-muted-foreground"
          value={text}
          onChange={(event) => {
            setText(event.target.value);
            setActive(0);
          }}
          onKeyDown={onKeyDown}
          maxLength={100}
        />
        <kbd className="hidden rounded border px-1.5 text-xs text-muted-foreground sm:block">
          Esc
        </kbd>
      </div>
      <div
        ref={listRef}
        id={listId}
        role="listbox"
        aria-label="Risultati"
        className="qg-palette-list relative max-h-[60vh] overflow-y-auto p-2"
      >
        {/* The highlight: one bar that slides from a result to the next. */}
        <div ref={barRef} className="qg-palette-sel" aria-hidden />
        {search.isError && q.length >= SEARCH_QUERY_MIN && (
          <p role="alert" className="px-2 py-2 text-sm text-destructive">
            {errorMessage(search.error)}
          </p>
        )}
        {search.data && q.length >= SEARCH_QUERY_MIN && !search.data.files.available && (
          <p className="px-2 pb-1 text-xs text-muted-foreground">
            I file del Drive non sono inclusi: Nextcloud non risponde.
          </p>
        )}
        {items.length === 0 ? (
          <p className="px-2 py-6 text-center text-sm text-muted-foreground">
            {searching ? 'Cerco…' : `Nessun risultato per «${text.trim()}».`}
          </p>
        ) : (
          groups.map((group) => (
            <div key={group.name} role="group" aria-label={group.name} className="pb-1">
              <p className="px-2 pt-2 pb-1 text-xs font-medium text-muted-foreground" aria-hidden>
                {group.name}
              </p>
              {group.items.map((item) => {
                const Icon = item.icon;
                const selected = item === activeItem;
                return (
                  <div
                    key={item.id}
                    id={`${listId}-${item.id}`}
                    data-id={item.id}
                    role="option"
                    aria-selected={selected}
                    tabIndex={-1}
                    className={cn(
                      'relative flex cursor-pointer items-start gap-3 rounded-md px-2 py-2 text-sm',
                      selected && 'text-accent-foreground',
                    )}
                    // They come in one after the other; past the eighth, together.
                    style={{ animationDelay: `${String(Math.min(items.indexOf(item), 8) * 30)}ms` }}
                    onMouseMove={() => {
                      if (!selected) setActive(items.indexOf(item));
                    }}
                    onClick={item.run}
                    onKeyDown={(event) => {
                      if (event.key === 'Enter') item.run();
                    }}
                  >
                    <Icon className="mt-0.5 size-4 shrink-0 text-muted-foreground" aria-hidden />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate font-medium">{item.label}</span>
                      {item.detail && (
                        <span className="block truncate text-xs text-muted-foreground">
                          {item.detail}
                        </span>
                      )}
                      {item.snippet && (
                        <span className="line-clamp-2 text-xs text-muted-foreground">
                          {snippetParts(item.snippet).map((part, index) =>
                            part.hit ? (
                              <mark
                                key={index}
                                className="rounded-sm bg-warning/25 px-0.5 text-foreground"
                              >
                                {part.text}
                              </mark>
                            ) : (
                              <span key={index}>{part.text}</span>
                            ),
                          )}
                        </span>
                      )}
                    </span>
                  </div>
                );
              })}
            </div>
          ))
        )}
      </div>
    </div>
  );
}
