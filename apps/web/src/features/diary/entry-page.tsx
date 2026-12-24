import { TextSkeleton } from '@/components/skeletons';
import { ArrowLeft, Link2, Lock, Pencil, RotateCcw, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import { toast } from 'sonner';
import type { EntryDetail } from '@qg/shared';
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
  AlertDialogTrigger,
} from '@/components/ui/alert-dialog';
import { Button } from '@/components/ui/button';
import { EntryCardsSection } from '@/features/review/entry-cards-section';
import { AttachmentsSection } from './attachments-section';
import { errorMessage } from '@/lib/api';
import { formatDateTime, formatLongDate, formatTime } from '@/lib/format';
import { offerUndo } from '@/lib/undo';
import { useCategories, useEntry, useEntryAction } from './api';
import { CategoryIcon } from './category-icon';
import { EntryFlags } from './entry-card';
import { MarkdownView } from './markdown-view';
import { VaultDialog } from './vault-dialog';
import { QGSaving } from '@/components/qg-motion';

export function EntryPage() {
  const { id = '' } = useParams();
  const entry = useEntry(id);
  return (
    <QueryState query={entry} label="la voce" skeleton={<TextSkeleton title lines={8} />}>
      {(data) => <EntryView entry={data} />}
    </QueryState>
  );
}

function EntryView({ entry }: { entry: EntryDetail }) {
  const navigate = useNavigate();
  const categories = useCategories();
  const action = useEntryAction();
  const [vaultOpen, setVaultOpen] = useState(false);
  const category = categories.data?.find((c) => c.id === entry.categoryId);
  const occurred = new Date(entry.occurredAt);
  const inTrash = entry.deletedAt !== null;

  const run = (kind: 'trash' | 'restore' | 'purge', message: string, after?: () => void) => {
    action.mutate(
      { id: entry.id, action: kind },
      {
        onSuccess: () => {
          if (kind === 'trash') {
            void offerUndo(message, () => action.mutateAsync({ id: entry.id, action: 'restore' }));
          } else toast.success(message);
          after?.();
        },
        onError: (error) => toast.error(errorMessage(error)),
      },
    );
  };

  return (
    <article className="space-y-6">
      <header className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <Button asChild variant="ghost" size="sm" className="-ml-2">
            <Link to={inTrash ? '/diario/cestino' : '/diario'}>
              <ArrowLeft aria-hidden />
              {inTrash ? 'Cestino' : 'Diario'}
            </Link>
          </Button>
          <div className="flex flex-wrap gap-2">
            {inTrash ? (
              <>
                <Button
                  variant="outline"
                  size="sm"
                  disabled={action.isPending}
                  onClick={() => run('restore', 'Voce ripristinata.')}
                >
                  <RotateCcw aria-hidden />
                  Ripristina
                </Button>
                <AlertDialog>
                  <AlertDialogTrigger asChild>
                    <Button variant="destructive" size="sm">
                      <Trash2 aria-hidden />
                      Elimina per sempre
                    </Button>
                  </AlertDialogTrigger>
                  <AlertDialogContent>
                    <AlertDialogHeader>
                      <AlertDialogTitle>Eliminare per sempre la voce?</AlertDialogTitle>
                      <AlertDialogDescription>
                        Non si potrà recuperare, se non da un backup o da un export.
                      </AlertDialogDescription>
                    </AlertDialogHeader>
                    <AlertDialogFooter>
                      <AlertDialogCancel>Annulla</AlertDialogCancel>
                      <AlertDialogAction
                        onClick={() =>
                          run(
                            'purge',
                            'Voce eliminata.',
                            () => void navigate('/diario/cestino', { replace: true }),
                          )
                        }
                      >
                        Elimina per sempre
                      </AlertDialogAction>
                    </AlertDialogFooter>
                  </AlertDialogContent>
                </AlertDialog>
              </>
            ) : (
              <>
                {!entry.locked && (
                  <Button asChild size="sm">
                    <Link to={`/diario/${entry.id}/modifica`}>
                      <Pencil aria-hidden />
                      Modifica
                    </Link>
                  </Button>
                )}
                <Button
                  variant="outline"
                  size="sm"
                  disabled={action.isPending}
                  onClick={() =>
                    run(
                      'trash',
                      'Voce spostata nel cestino.',
                      () => void navigate('/diario', { replace: true }),
                    )
                  }
                >
                  {action.isPending ? <QGSaving /> : <Trash2 aria-hidden />}
                  Cestina
                </Button>
              </>
            )}
          </div>
        </div>

        {inTrash && (
          <p role="status" className="qg-num rounded-lg bg-muted px-3 py-2 text-sm">
            Nel cestino dal {formatDateTime(entry.deletedAt ?? '')}: verrà eliminata dopo 30 giorni.
          </p>
        )}

        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-muted-foreground">
          {category && (
            <Link
              to={`/diario?categoryId=${String(category.id)}`}
              className="flex items-center gap-1.5 hover:text-foreground"
            >
              <CategoryIcon category={category} />
              {category.name}
            </Link>
          )}
          <time dateTime={entry.occurredAt} className="first-letter:uppercase">
            {formatLongDate(occurred)}, {formatTime(occurred)}
          </time>
          <EntryFlags entry={entry} />
        </div>
        <h1 className="qg-h1">
          {entry.locked
            ? 'Voce privata'
            : (entry.title ?? <span className="text-muted-foreground">Senza titolo</span>)}
        </h1>
        {entry.tags.length > 0 && (
          <ul className="flex flex-wrap gap-1.5" aria-label="Tag">
            {entry.tags.map((tag) => (
              <li key={tag}>
                <Link
                  to={`/diario?tag=${encodeURIComponent(tag)}`}
                  className="rounded-full bg-muted px-2.5 py-0.5 text-sm text-muted-foreground hover:text-foreground"
                >
                  #{tag}
                </Link>
              </li>
            ))}
          </ul>
        )}
      </header>

      {entry.locked ? (
        <div className="flex flex-col items-center gap-3 rounded-xl border border-dashed py-12 text-center">
          <Lock className="size-6 text-muted-foreground" aria-hidden />
          <p className="text-sm">Il contenuto è cifrato. Sblocca le voci private per leggerlo.</p>
          <Button onClick={() => setVaultOpen(true)}>Sblocca</Button>
          <VaultDialog open={vaultOpen} onOpenChange={setVaultOpen} />
        </div>
      ) : entry.body?.trim() ? (
        <MarkdownView markdown={entry.body} links={entry.links} />
      ) : (
        <p className="text-muted-foreground">Questa voce non ha testo.</p>
      )}

      <AttachmentsSection entryUid={entry.id} locked={entry.locked} />

      {category?.srsEnabled && !entry.private && entry.deletedAt === null && (
        <EntryCardsSection entryId={entry.id} />
      )}

      {(entry.backlinks.length > 0 || entry.links.some((link) => link.targets.length > 0)) && (
        <footer className="grid gap-4 border-t pt-4 md:grid-cols-2">
          <LinkList title="Collega a" items={entry.links.flatMap((link) => link.targets)} />
          <LinkList title="Citata da" items={entry.backlinks} />
        </footer>
      )}
      <p className="qg-num text-xs text-muted-foreground">
        Creata il {formatDateTime(entry.createdAt)} · ultima modifica{' '}
        {formatDateTime(entry.updatedAt)}
      </p>
    </article>
  );
}

function LinkList({ title, items }: { title: string; items: EntryDetail['backlinks'] }) {
  if (items.length === 0) return null;
  return (
    <section className="space-y-2">
      <h2 className="flex items-center gap-1.5 text-sm font-medium text-muted-foreground">
        <Link2 className="size-4" aria-hidden />
        {title}
      </h2>
      <ul className="space-y-1">
        {items.map((item) => (
          <li key={item.id}>
            <Link to={`/diario/${item.id}`} className="text-sm hover:underline">
              {item.title ?? 'Senza titolo'}
            </Link>
            <span className="qg-num ml-2 text-xs text-muted-foreground">
              {formatDateTime(item.occurredAt)}
            </span>
          </li>
        ))}
      </ul>
    </section>
  );
}
