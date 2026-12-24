import { RowsSkeleton } from '@/components/skeletons';
import {
  ChevronRight,
  CloudOff,
  Download,
  Eye,
  FolderInput,
  FolderPlus,
  HardDrive,
  Link2,
  MoreHorizontal,
  Pencil,
  RotateCcw,
  Settings2,
  Trash2,
  Upload,
} from 'lucide-react';
import { useRef, useState, type DragEvent } from 'react';
import { Link, useSearchParams } from 'react-router';
import { toast } from 'sonner';
import { normalizeDrivePath, parentOf, type DriveEntry, type DriveStatus } from '@qg/shared';
import { QueryState } from '@/components/query-state';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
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
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { errorMessage } from '@/lib/api';
import { formatBytes, formatRelative } from '@/lib/format';
import { cn } from '@/lib/utils';
import {
  fileUrl,
  previewUrl,
  useCreateFolder,
  useDeleteItem,
  useDriveList,
  useDriveStatus,
  useMoveItem,
  useQuickFolders,
} from './api';
import { MoveDialog, NameDialog, PreviewDialog, ShareDialog } from './drive-dialogs';
import { FileIcon } from './file-icon';
import { previewKind } from './file-types';
import { QuickFoldersDialog } from './quick-folders-dialog';
import { uploadManager } from './upload-manager';
import { useQueryClient } from '@tanstack/react-query';
import { driveKeys } from './api';

type Dialog =
  | { kind: 'new-folder' }
  | { kind: 'rename'; entry: DriveEntry }
  | { kind: 'move'; entry: DriveEntry }
  | { kind: 'share'; entry: DriveEntry }
  | { kind: 'delete'; entry: DriveEntry }
  | { kind: 'preview'; entry: DriveEntry }
  | { kind: 'quick-folders' };

export function DrivePage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const path = normalizeDrivePath(searchParams.get('path') ?? '/') ?? '/';
  const status = useDriveStatus();
  const ready = status.data?.configured === true;
  const list = useDriveList(path, ready);
  const [dialog, setDialog] = useState<Dialog | null>(null);
  const [dragging, setDragging] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);
  const queryClient = useQueryClient();

  const open = (target: string) => {
    setSearchParams(target === '/' ? {} : { path: target });
  };

  const upload = (files: FileList | File[]) => {
    const list = [...files];
    if (list.length === 0) return;
    uploadManager.add(list, path, {
      onDone: () => {
        void queryClient.invalidateQueries({ queryKey: driveKeys.all });
      },
    });
  };

  const onDrop = (event: DragEvent) => {
    event.preventDefault();
    setDragging(false);
    // Folders dropped from the desktop have no File data: only plain files are uploaded.
    const files = [...event.dataTransfer.files].filter((file) => file.size > 0 || file.type !== '');
    if (files.length < event.dataTransfer.files.length) {
      toast.warning('Le cartelle non si possono trascinare: carica i file al loro interno.');
    }
    upload(files);
  };

  return (
    <div
      className="relative space-y-4"
      onDragOver={(event) => {
        if (!ready || !event.dataTransfer.types.includes('Files')) return;
        event.preventDefault();
        setDragging(true);
      }}
      onDragLeave={(event) => {
        if (event.currentTarget === event.target) setDragging(false);
      }}
      onDrop={ready ? onDrop : undefined}
    >
      <header className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="qg-display">Drive</h1>
        {ready && (
          <div className="flex items-center gap-2">
            <Button variant="outline" onClick={() => setDialog({ kind: 'new-folder' })}>
              <FolderPlus aria-hidden />
              <span className="max-sm:sr-only">Nuova cartella</span>
            </Button>
            <Button onClick={() => fileInput.current?.click()}>
              <Upload aria-hidden />
              Carica
            </Button>
            <input
              ref={fileInput}
              type="file"
              multiple
              className="hidden"
              aria-label="Scegli i file da caricare"
              onChange={(event) => {
                if (event.target.files) upload(event.target.files);
                event.target.value = '';
              }}
            />
          </div>
        )}
      </header>

      <QueryState
        query={status}
        label="lo stato del Drive"
        skeleton={<RowsSkeleton rows={6} lead="picture" />}
      >
        {(data) => <StatusBanner status={data} onRetry={() => void status.refetch()} />}
      </QueryState>

      {ready && (
        <>
          <QuickFolders
            current={path}
            onOpen={open}
            onManage={() => setDialog({ kind: 'quick-folders' })}
          />
          <Breadcrumb path={path} onOpen={open} />
          <QueryState
            query={list}
            label="la cartella"
            skeleton={<RowsSkeleton rows={6} lead="picture" />}
          >
            {(data) =>
              data.entries.length === 0 ? (
                <div className="rounded-xl border border-dashed py-14 text-center text-sm text-muted-foreground">
                  <p>La cartella è vuota.</p>
                  <p className="mt-1">Trascina qui dei file o usa «Carica».</p>
                </div>
              ) : (
                <ul className="divide-y rounded-xl border bg-card">
                  {data.entries.map((entry) => (
                    <EntryRow
                      key={entry.path}
                      entry={entry}
                      onOpen={() =>
                        entry.kind === 'folder'
                          ? open(entry.path)
                          : previewKind(entry.mime) === 'pdf'
                            ? window.open(fileUrl(entry.path, true), '_blank', 'noopener')
                            : previewKind(entry.mime)
                              ? setDialog({ kind: 'preview', entry })
                              : window.location.assign(fileUrl(entry.path))
                      }
                      onAction={(kind) => setDialog({ kind, entry })}
                    />
                  ))}
                </ul>
              )
            }
          </QueryState>
          {list.data && (
            <p className="text-xs text-muted-foreground">
              {list.data.entries.length === 1
                ? '1 elemento'
                : `${String(list.data.entries.length)} elementi`}{' '}
              · {formatBytes(list.data.folder.size)}
            </p>
          )}
        </>
      )}

      {dragging && (
        <div
          aria-hidden
          className="pointer-events-none fixed inset-0 z-40 flex items-center justify-center bg-primary/10 backdrop-blur-[1px]"
        >
          <p className="rounded-xl border-2 border-dashed border-primary bg-background px-6 py-4 text-lg font-medium">
            Rilascia per caricare in {path === '/' ? 'Nextcloud' : path.split('/').pop()}
          </p>
        </div>
      )}

      <Dialogs dialog={dialog} path={path} onClose={() => setDialog(null)} onOpen={open} />
    </div>
  );
}

function StatusBanner({ status, onRetry }: { status: DriveStatus; onRetry: () => void }) {
  if (!status.configured) {
    return (
      <Alert>
        <HardDrive aria-hidden />
        <AlertTitle>Il Drive non è ancora collegato a Nextcloud</AlertTitle>
        <AlertDescription>
          <p>
            Aggiungi al file <code>.env</code> <code>NEXTCLOUD_URL</code>,{' '}
            <code>NEXTCLOUD_USER</code> e <code>NEXTCLOUD_APP_PASSWORD</code> (una password per app
            creata in Nextcloud → Impostazioni personali → Sicurezza), poi riavvia il container.
          </p>
        </AlertDescription>
      </Alert>
    );
  }
  if (!status.online) {
    return (
      <Alert variant="destructive">
        <CloudOff aria-hidden />
        <AlertTitle>Nextcloud non è raggiungibile</AlertTitle>
        <AlertDescription>
          <p>
            {status.error ?? 'Nessuna risposta.'} Il resto del sito funziona; il Drive torna da solo
            appena Nextcloud risponde.
          </p>
          <Button variant="outline" size="sm" className="mt-2" onClick={onRetry}>
            <RotateCcw aria-hidden />
            Controlla adesso
          </Button>
        </AlertDescription>
      </Alert>
    );
  }
  if (status.quota && status.quota.available !== null) {
    const total = status.quota.used + status.quota.available;
    const percent = total > 0 ? Math.round((status.quota.used / total) * 100) : 0;
    return (
      <p className="text-xs text-muted-foreground">
        Spazio usato: {formatBytes(status.quota.used)} di {formatBytes(total)} ({String(percent)}%)
      </p>
    );
  }
  return null;
}

function QuickFolders({
  current,
  onOpen,
  onManage,
}: {
  current: string;
  onOpen: (path: string) => void;
  onManage: () => void;
}) {
  const folders = useQuickFolders();
  return (
    <nav
      aria-label="Cartelle rapide"
      className="-mx-4 overflow-x-auto px-4 md:mx-0 md:px-0"
      data-no-swipe
    >
      <ul className="flex w-max items-center gap-2">
        {(folders.data ?? []).map((folder) => (
          <li key={folder.path}>
            <Button
              variant={current === folder.path ? 'secondary' : 'outline'}
              size="sm"
              onClick={() => onOpen(folder.path)}
              aria-current={current === folder.path ? 'page' : undefined}
            >
              {folder.label}
            </Button>
          </li>
        ))}
        <li>
          <Button
            variant="ghost"
            size="icon"
            className="size-8"
            aria-label="Gestisci le cartelle rapide"
            onClick={onManage}
          >
            <Settings2 aria-hidden />
          </Button>
        </li>
      </ul>
    </nav>
  );
}

function Breadcrumb({ path, onOpen }: { path: string; onOpen: (path: string) => void }) {
  const parts = path === '/' ? [] : path.split('/').filter(Boolean);
  return (
    <nav aria-label="Percorso" className="flex flex-wrap items-center gap-1 text-sm">
      <Link
        to="/drive"
        className={cn('rounded px-1 hover:underline', parts.length === 0 && 'font-medium')}
      >
        Nextcloud
      </Link>
      {parts.map((part, index) => {
        const target = `/${parts.slice(0, index + 1).join('/')}`;
        const last = index === parts.length - 1;
        return (
          <span key={target} className="flex items-center gap-1">
            <ChevronRight className="size-3.5 text-muted-foreground" aria-hidden />
            {last ? (
              <span className="px-1 font-medium" aria-current="page">
                {part}
              </span>
            ) : (
              <button
                type="button"
                className="rounded px-1 hover:underline"
                onClick={() => onOpen(target)}
              >
                {part}
              </button>
            )}
          </span>
        );
      })}
    </nav>
  );
}

function EntryRow({
  entry,
  onOpen,
  onAction,
}: {
  entry: DriveEntry;
  onOpen: () => void;
  onAction: (kind: 'rename' | 'move' | 'share' | 'delete' | 'preview') => void;
}) {
  const [thumbFailed, setThumbFailed] = useState(false);
  const canPreview = entry.kind === 'file' && previewKind(entry.mime) !== null;
  return (
    <li className="qg-row flex items-center gap-3 px-3 py-2">
      <button
        type="button"
        onClick={onOpen}
        className="qg-row-main flex min-w-0 flex-1 items-center gap-3 text-left"
      >
        <span className="flex size-10 shrink-0 items-center justify-center overflow-hidden rounded-md bg-muted">
          {entry.hasPreview && !thumbFailed ? (
            <img
              src={previewUrl(entry.path, 80)}
              alt=""
              loading="lazy"
              className="size-full object-cover"
              onError={() => setThumbFailed(true)}
            />
          ) : (
            <FileIcon
              entry={entry}
              className={cn(
                'size-5',
                entry.kind === 'folder' ? 'text-primary' : 'text-muted-foreground',
              )}
            />
          )}
        </span>
        <span className="min-w-0">
          <span className="block truncate font-medium">{entry.name}</span>
          <span className="block text-xs text-muted-foreground">
            {entry.kind === 'folder' ? 'Cartella' : formatBytes(entry.size)}
            {entry.modifiedAt && ` · ${formatRelative(entry.modifiedAt)}`}
          </span>
        </span>
      </button>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button variant="ghost" size="icon" aria-label={`Azioni per ${entry.name}`}>
            <MoreHorizontal aria-hidden />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          {canPreview && (
            <DropdownMenuItem
              onSelect={() => (previewKind(entry.mime) === 'pdf' ? onOpen() : onAction('preview'))}
            >
              <Eye aria-hidden />
              Anteprima
            </DropdownMenuItem>
          )}
          {entry.kind === 'file' && (
            <DropdownMenuItem asChild>
              <a href={fileUrl(entry.path)} download={entry.name}>
                <Download aria-hidden />
                Scarica
              </a>
            </DropdownMenuItem>
          )}
          <DropdownMenuItem onSelect={() => onAction('rename')}>
            <Pencil aria-hidden />
            Rinomina
          </DropdownMenuItem>
          <DropdownMenuItem onSelect={() => onAction('move')}>
            <FolderInput aria-hidden />
            Sposta
          </DropdownMenuItem>
          <DropdownMenuItem onSelect={() => onAction('share')}>
            <Link2 aria-hidden />
            Condividi
          </DropdownMenuItem>
          <DropdownMenuSeparator />
          <DropdownMenuItem variant="destructive" onSelect={() => onAction('delete')}>
            <Trash2 aria-hidden />
            Elimina
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    </li>
  );
}

function Dialogs({
  dialog,
  path,
  onClose,
  onOpen,
}: {
  dialog: Dialog | null;
  path: string;
  onClose: () => void;
  onOpen: (path: string) => void;
}) {
  const createFolder = useCreateFolder();
  const move = useMoveItem();
  const remove = useDeleteItem();
  if (!dialog) return null;
  switch (dialog.kind) {
    case 'new-folder':
      return (
        <NameDialog
          title="Nuova cartella"
          label="Nome della cartella"
          initial=""
          pending={createFolder.isPending}
          error={createFolder.error}
          onClose={onClose}
          onSubmit={(name) =>
            createFolder.mutate(
              { parent: path, name },
              {
                onSuccess: (folder) => {
                  toast.success('Cartella creata.');
                  onClose();
                  onOpen(folder.path);
                },
              },
            )
          }
        />
      );
    case 'rename':
      return (
        <NameDialog
          title="Rinomina"
          label="Nuovo nome"
          initial={dialog.entry.name}
          pending={move.isPending}
          error={move.error}
          onClose={onClose}
          onSubmit={(name) =>
            move.mutate(
              { from: dialog.entry.path, toFolder: parentOf(dialog.entry.path), name },
              {
                onSuccess: () => {
                  toast.success('Rinominato.');
                  onClose();
                },
              },
            )
          }
        />
      );
    case 'move':
      return (
        <MoveDialog
          entry={dialog.entry}
          pending={move.isPending}
          error={move.error}
          onClose={onClose}
          onMove={(toFolder) =>
            move.mutate(
              { from: dialog.entry.path, toFolder },
              {
                onSuccess: () => {
                  toast.success('Spostato.');
                  onClose();
                },
              },
            )
          }
        />
      );
    case 'share':
      return <ShareDialog entry={dialog.entry} onClose={onClose} />;
    case 'preview':
      return <PreviewDialog entry={dialog.entry} onClose={onClose} />;
    case 'quick-folders':
      return <QuickFoldersDialog current={path} onClose={onClose} />;
    case 'delete':
      return (
        <AlertDialog open onOpenChange={(open) => !open && onClose()}>
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>Eliminare «{dialog.entry.name}»?</AlertDialogTitle>
              <AlertDialogDescription>
                {dialog.entry.kind === 'folder'
                  ? 'La cartella e tutto il suo contenuto finiscono'
                  : 'Il file finisce'}{' '}
                nel cestino di Nextcloud, da dove puoi ancora ripristinarlo.
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel>Annulla</AlertDialogCancel>
              <AlertDialogAction
                onClick={() =>
                  remove.mutate(dialog.entry.path, {
                    onSuccess: () => toast.success('Spostato nel cestino di Nextcloud.'),
                    onError: (error) => toast.error(errorMessage(error)),
                  })
                }
              >
                Elimina
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      );
  }
}
