import { FormSkeleton } from '@/components/skeletons';
import { ArrowLeft, Eye, Lock, PenLine, Pin, Repeat2, Save, Star } from 'lucide-react';
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Link, useBlocker, useNavigate, useParams, useSearchParams } from 'react-router';
import { toast } from 'sonner';
import type { Category, EntryDetail } from '@qg/shared';
import { Field } from '@/components/field';
import { FormError } from '@/components/form-error';
import { QueryState } from '@/components/query-state';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { QGSaveButton } from '@/components/qg-save-button';
import { useAfterSaved } from '@/lib/use-after-saved';
import { ApiError } from '@/lib/api';
import { fromRomeInputValue, toRomeInputValue } from '@/lib/rome-time';
import { cn } from '@/lib/utils';
import {
  useCategories,
  useCreateEntry,
  useEntry,
  useTags,
  useUpdateEntry,
  useVaultStatus,
} from './api';
import { CategoryIcon } from './category-icon';
import { MarkdownEditor } from './markdown-editor';
import { MarkdownView } from './markdown-view';
import { TagInput } from './tag-input';
import { VaultDialog } from './vault-dialog';

interface Draft {
  title: string;
  body: string;
  occurredAt: string; // datetime-local value, Italian time
  categoryId: number;
  tags: string[];
  important: boolean;
  pinned: boolean;
  review: boolean;
  private: boolean;
}

function draftFrom(entry: EntryDetail): Draft {
  return {
    title: entry.title ?? '',
    body: entry.body ?? '',
    occurredAt: toRomeInputValue(entry.occurredAt),
    categoryId: entry.categoryId,
    tags: entry.manualTags,
    important: entry.important,
    pinned: entry.pinned,
    review: entry.review,
    private: entry.private,
  };
}

/** /diario/nuova and /diario/:id/modifica. */
export function EntryEditorPage() {
  const { id } = useParams();
  const entry = useEntry(id);
  const categories = useCategories();

  if (id === undefined) {
    return (
      <QueryState query={categories} label="le categorie" skeleton={<FormSkeleton fields={5} />}>
        {(list) => <EntryForm categories={list} />}
      </QueryState>
    );
  }
  if (entry.isPending || categories.isPending) return <FormSkeleton fields={5} />;
  if (entry.isError) {
    return (
      <QueryState query={entry} label="la voce">
        {() => null}
      </QueryState>
    );
  }
  if (categories.isError) {
    return (
      <QueryState query={categories} label="le categorie" skeleton={<FormSkeleton fields={5} />}>
        {() => null}
      </QueryState>
    );
  }
  if (entry.data.locked) {
    return (
      <LockedNotice>
        Questa voce è privata e le voci private sono bloccate: sbloccale per modificarla.
      </LockedNotice>
    );
  }
  return <EntryForm categories={categories.data} entry={entry.data} key={entry.data.updatedAt} />;
}

function LockedNotice({ children }: { children: ReactNode }) {
  const [open, setOpen] = useState(false);
  return (
    <div className="flex flex-col items-center gap-3 rounded-xl border border-dashed py-12 text-center">
      <Lock className="size-6 text-muted-foreground" aria-hidden />
      <p className="max-w-sm text-sm">{children}</p>
      <Button onClick={() => setOpen(true)}>Sblocca le voci private</Button>
      <VaultDialog open={open} onOpenChange={setOpen} />
    </div>
  );
}

function EntryForm({ categories, entry }: { categories: Category[]; entry?: EntryDetail }) {
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const tags = useTags();
  const vault = useVaultStatus();
  const create = useCreateEntry();
  const update = useUpdateEntry(entry?.id ?? '');
  const mutation = entry ? update : create;
  const afterSaved = useAfterSaved();

  const initial = useMemo<Draft>(() => {
    if (entry) return draftFrom(entry);
    const requested = Number(params.get('categoryId'));
    const category = categories.find((c) => c.id === requested) ?? categories[0];
    return {
      title: '',
      body: category?.template ?? '',
      occurredAt: toRomeInputValue(new Date()),
      categoryId: category?.id ?? 0,
      tags: params.get('tag') ? [params.get('tag') ?? ''] : [],
      important: false,
      pinned: false,
      review: false,
      private: false,
    };
    // Computed once per mounted form; the form is remounted for another entry.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const [draft, setDraft] = useState<Draft>(initial);
  const [view, setView] = useState<'write' | 'preview'>('write');
  const [vaultOpen, setVaultOpen] = useState(false);
  const [starred, setStarred] = useState(false);
  const saving = useRef(false);
  const dirty = JSON.stringify(draft) !== JSON.stringify(initial);

  const set = <K extends keyof Draft>(key: K, value: Draft[K]) => {
    setDraft((current) => ({ ...current, [key]: value }));
  };

  // Changing category fills in its template, unless something was already written.
  const changeCategory = (categoryId: number) => {
    setDraft((current) => {
      const previous = categories.find((c) => c.id === current.categoryId);
      const next = categories.find((c) => c.id === categoryId);
      const untouched = current.body.trim() === '' || current.body === previous?.template;
      return { ...current, categoryId, body: untouched ? (next?.template ?? '') : current.body };
    });
  };

  const togglePrivate = () => {
    if (!draft.private && !vault.data?.unlocked) {
      setVaultOpen(true);
      return;
    }
    set('private', !draft.private);
  };

  // Leaving with unsaved changes asks first (in-app navigation and closing the tab).
  const blocker = useBlocker(
    ({ currentLocation, nextLocation }) =>
      dirty && !saving.current && currentLocation.pathname !== nextLocation.pathname,
  );
  useEffect(() => {
    if (!dirty) return;
    const onBeforeUnload = (event: BeforeUnloadEvent) => {
      event.preventDefault();
    };
    window.addEventListener('beforeunload', onBeforeUnload);
    return () => {
      window.removeEventListener('beforeunload', onBeforeUnload);
    };
  }, [dirty]);

  const occurredAtIso = fromRomeInputValue(draft.occurredAt);
  const canSave = occurredAtIso !== null && draft.categoryId > 0 && !mutation.isPending;

  const save = () => {
    if (!canSave) return;
    const input = {
      title: draft.title.trim() === '' ? null : draft.title.trim(),
      body: draft.body,
      occurredAt: occurredAtIso,
      categoryId: draft.categoryId,
      tags: draft.tags,
      important: draft.important,
      pinned: draft.pinned,
      review: draft.review,
      private: draft.private,
    };
    saving.current = true;
    const onSuccess = (saved: EntryDetail) => {
      toast.success(entry ? 'Voce salvata.' : 'Voce creata.');
      const open = () => void navigate(`/diario/${saved.id}`, { replace: true });
      // The fresh copy of an edited entry replaces this form at once: no time for the tick.
      if (entry) open();
      else afterSaved(open);
    };
    const onError = (error: Error) => {
      saving.current = false;
      if (error instanceof ApiError && error.code === 'VAULT_LOCKED') setVaultOpen(true);
    };
    if (entry)
      update.mutate({ ...input, expectedUpdatedAt: entry.updatedAt }, { onSuccess, onError });
    else create.mutate(input, { onSuccess, onError });
  };

  // Ctrl/Cmd+S saves from any field, the Markdown editor included. The listener is attached once
  // and always calls the latest save function.
  const saveRef = useRef(save);
  useEffect(() => {
    saveRef.current = save;
  });
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 's') {
        event.preventDefault();
        saveRef.current();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
    };
  }, []);

  const category = categories.find((c) => c.id === draft.categoryId);
  const conflict = mutation.error instanceof ApiError && mutation.error.code === 'CONFLICT';

  return (
    <form
      className="space-y-5"
      // A stray swipe must not leave what is being written.
      data-no-swipe
      onSubmit={(event) => {
        event.preventDefault();
        save();
      }}
    >
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <Button asChild variant="ghost" size="icon" aria-label="Indietro">
            <Link to={entry ? `/diario/${entry.id}` : '/diario'}>
              <ArrowLeft aria-hidden />
            </Link>
          </Button>
          <h1 className="qg-display">{entry ? 'Modifica voce' : 'Nuova voce'}</h1>
        </div>
        <QGSaveButton type="submit" mutation={mutation} disabled={!canSave}>
          <Save aria-hidden />
          Salva
          <kbd className="ml-1 hidden rounded border border-current px-1 text-xs lg:inline">
            Ctrl S
          </kbd>
        </QGSaveButton>
      </header>

      {conflict && entry ? (
        <FormError error={mutation.error}>
          <Button
            type="button"
            variant="link"
            className="h-auto p-0 pl-1"
            onClick={() => window.location.reload()}
          >
            Ricarica la versione salvata
          </Button>
        </FormError>
      ) : (
        <FormError error={mutation.error} />
      )}

      <div className="grid gap-4 md:grid-cols-[1fr_220px_200px]">
        <Field id="entry-title" label="Titolo (facoltativo)">
          <Input
            id="entry-title"
            value={draft.title}
            onChange={(event) => set('title', event.target.value)}
            maxLength={200}
            placeholder="Es. Subnetting IPv4"
          />
        </Field>
        <Field id="entry-category" label="Categoria">
          <Select
            value={String(draft.categoryId)}
            onValueChange={(value) => changeCategory(Number(value))}
          >
            <SelectTrigger id="entry-category" className="w-full">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {categories.map((item) => (
                <SelectItem key={item.id} value={String(item.id)}>
                  <CategoryIcon category={item} />
                  {item.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </Field>
        <Field
          id="entry-date"
          label="Data e ora"
          error={occurredAtIso === null ? 'Data non valida.' : undefined}
        >
          <Input
            id="entry-date"
            type="datetime-local"
            value={draft.occurredAt}
            onChange={(event) => set('occurredAt', event.target.value)}
            required
          />
        </Field>
      </div>

      <Field
        id="entry-tags"
        label="Tag"
        hint="Anche gli #hashtag scritti nel testo diventano tag da soli."
      >
        <TagInput
          id="entry-tags"
          value={draft.tags}
          onChange={(value) => set('tags', value)}
          suggestions={(tags.data ?? []).map((tag) => tag.path)}
        />
      </Field>

      <fieldset className="flex flex-wrap gap-2">
        <legend className="sr-only">Flag</legend>
        <button
          type="button"
          aria-pressed={draft.important}
          onClick={() => {
            setStarred(true);
            set('important', !draft.important);
          }}
          // The star bursts when it is touched, not when a starred entry is opened.
          className={cn(
            'qg-star qg-star-flag text-[0.8rem] font-medium focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none',
            starred && 'is-touched',
          )}
        >
          <Star aria-hidden />
          Importante
        </button>
        <FlagToggle
          pressed={draft.pinned}
          onToggle={() => set('pinned', !draft.pinned)}
          icon={Pin}
          label="Fissata in alto"
        />
        <FlagToggle
          pressed={draft.review}
          onToggle={() => set('review', !draft.review)}
          icon={Repeat2}
          label="Da rivedere"
        />
        <FlagToggle pressed={draft.private} onToggle={togglePrivate} icon={Lock} label="Privata" />
      </fieldset>
      {draft.private && (
        <p className="text-sm text-muted-foreground">
          Titolo e testo vengono cifrati. Categoria, data e tag aggiunti qui sopra restano
          leggibili.
          {entry && ' Le schede di ripasso create da questa voce verranno eliminate.'}
        </p>
      )}

      <section aria-label="Testo" className="space-y-2">
        <div className="flex items-center gap-1 lg:hidden" role="tablist" aria-label="Modalità">
          <ViewTab
            active={view === 'write'}
            onClick={() => setView('write')}
            icon={PenLine}
            label="Scrivi"
          />
          <ViewTab
            active={view === 'preview'}
            onClick={() => setView('preview')}
            icon={Eye}
            label="Anteprima"
          />
        </div>
        <div className="grid gap-4 lg:grid-cols-2">
          <div className={cn(view === 'preview' && 'hidden lg:block')}>
            <MarkdownEditor
              value={draft.body}
              onChange={(value) => set('body', value)}
              tags={(tags.data ?? []).map((tag) => tag.path)}
              placeholder="Scrivi in Markdown… usa #tag e [[Titolo di un'altra voce]]"
              ariaLabel="Testo della voce"
            />
          </div>
          <div
            className={cn(
              'min-h-[320px] rounded-lg border bg-card p-4',
              view === 'write' && 'hidden lg:block',
            )}
            aria-label="Anteprima"
          >
            {draft.body.trim() === '' ? (
              <p className="text-sm text-muted-foreground">L&apos;anteprima comparirà qui.</p>
            ) : (
              <MarkdownView markdown={draft.body} links={entry?.links ?? []} />
            )}
          </div>
        </div>
      </section>

      {category?.srsEnabled && (
        <p className="text-xs text-muted-foreground">
          Dalle voci di &ldquo;{category.name}&rdquo; potrai creare schede di ripasso.
        </p>
      )}

      <VaultDialog open={vaultOpen} onOpenChange={setVaultOpen} />

      <AlertDialog open={blocker.state === 'blocked'}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Uscire senza salvare?</AlertDialogTitle>
            <AlertDialogDescription>
              Le modifiche a questa voce andranno perse.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel onClick={() => blocker.reset?.()}>
              Continua a scrivere
            </AlertDialogCancel>
            <AlertDialogAction onClick={() => blocker.proceed?.()}>
              Esci senza salvare
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </form>
  );
}

function FlagToggle({
  pressed,
  onToggle,
  icon: Icon,
  label,
}: {
  pressed: boolean;
  onToggle: () => void;
  icon: typeof Star;
  label: string;
}) {
  return (
    <Button
      type="button"
      variant={pressed ? 'secondary' : 'outline'}
      size="sm"
      aria-pressed={pressed}
      onClick={onToggle}
      className={cn(pressed && 'ring-2 ring-primary/30')}
    >
      <Icon aria-hidden />
      {label}
    </Button>
  );
}

function ViewTab({
  active,
  onClick,
  icon: Icon,
  label,
}: {
  active: boolean;
  onClick: () => void;
  icon: typeof Eye;
  label: string;
}) {
  return (
    <button
      type="button"
      role="tab"
      aria-selected={active}
      onClick={onClick}
      className={cn(
        'qg-tap flex items-center gap-1.5 rounded-md px-3 py-1.5 text-sm font-medium',
        active ? 'bg-muted text-foreground' : 'text-muted-foreground',
      )}
    >
      <Icon className="size-4" aria-hidden />
      {label}
    </button>
  );
}
