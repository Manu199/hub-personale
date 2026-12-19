import {
  Check,
  ChevronRight,
  Copy,
  Download,
  ExternalLink,
  Folder,
  Link2,
  Loader2,
  Trash2,
} from 'lucide-react';
import { useState } from 'react';
import { toast } from 'sonner';
import { baseName, isValidName, parentOf, type DriveEntry } from '@qg/shared';
import { Field } from '@/components/field';
import { FormError } from '@/components/form-error';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Skeleton } from '@/components/ui/skeleton';
import { errorMessage } from '@/lib/api';
import { formatCalendarDate } from '@/lib/format';
import { cn } from '@/lib/utils';
import { fileUrl, useCreateShare, useDeleteShare, useDriveList, useShares } from './api';
import { previewKind } from './file-types';
import { IconSwap } from '@/lib/motion';

const NAME_HINT = 'Niente / \\ : * ? " < > | e non può finire con un punto.';

/** New folder or rename: one name field, validated like Nextcloud does. */
export function NameDialog({
  title,
  label,
  initial,
  pending,
  error,
  onSubmit,
  onClose,
}: {
  title: string;
  label: string;
  initial: string;
  pending: boolean;
  error: unknown;
  onSubmit: (name: string) => void;
  onClose: () => void;
}) {
  const [name, setName] = useState(initial);
  const valid = isValidName(name.trim());
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="sm:max-w-sm">
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription className="sr-only">{label}</DialogDescription>
        </DialogHeader>
        <form
          className="space-y-4"
          onSubmit={(event) => {
            event.preventDefault();
            if (valid) onSubmit(name.trim());
          }}
        >
          <Field
            id="drive-name"
            label={label}
            hint={NAME_HINT}
            error={name.trim() !== '' && !valid ? 'Nome non valido.' : undefined}
          >
            <Input
              id="drive-name"
              value={name}
              onChange={(event) => setName(event.target.value)}
              maxLength={250}
              required
              onFocus={(event) => {
                // Select the name without the extension, like file managers do.
                const dot = event.target.value.lastIndexOf('.');
                event.target.setSelectionRange(0, dot > 0 ? dot : event.target.value.length);
              }}
            />
          </Field>
          <FormError error={error} />
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose}>
              Annulla
            </Button>
            <Button type="submit" disabled={!valid || pending}>
              {pending && <Loader2 className="animate-spin" aria-hidden />}
              Salva
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

/** Picks a destination folder by browsing, starting from the item's own folder. */
export function MoveDialog({
  entry,
  pending,
  error,
  onMove,
  onClose,
}: {
  entry: DriveEntry;
  pending: boolean;
  error: unknown;
  onMove: (folder: string) => void;
  onClose: () => void;
}) {
  const [folder, setFolder] = useState(parentOf(entry.path));
  const list = useDriveList(folder);
  const folders = (list.data?.entries ?? []).filter(
    (item) => item.kind === 'folder' && item.path !== entry.path,
  );
  const crumbs = folder === '/' ? [] : folder.split('/').filter(Boolean);
  const invalid =
    folder === parentOf(entry.path) || folder === entry.path || folder.startsWith(`${entry.path}/`);

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Sposta «{entry.name}»</DialogTitle>
          <DialogDescription>Scegli la cartella di destinazione.</DialogDescription>
        </DialogHeader>
        <nav aria-label="Percorso" className="flex flex-wrap items-center gap-1 text-sm">
          <button
            type="button"
            className="rounded px-1 hover:underline"
            onClick={() => setFolder('/')}
          >
            Nextcloud
          </button>
          {crumbs.map((crumb, index) => (
            <span key={`${crumb}-${String(index)}`} className="flex items-center gap-1">
              <ChevronRight className="size-3.5 text-muted-foreground" aria-hidden />
              <button
                type="button"
                className="rounded px-1 hover:underline"
                onClick={() => setFolder(`/${crumbs.slice(0, index + 1).join('/')}`)}
              >
                {crumb}
              </button>
            </span>
          ))}
        </nav>
        <ul className="max-h-64 divide-y overflow-y-auto rounded-lg border">
          {list.isPending ? (
            <li className="p-3">
              <Skeleton className="h-6 w-full" />
            </li>
          ) : folders.length === 0 ? (
            <li className="p-3 text-sm text-muted-foreground">Nessuna sottocartella.</li>
          ) : (
            folders.map((item) => (
              <li key={item.path}>
                <button
                  type="button"
                  className="flex w-full items-center gap-2 px-3 py-2 text-left text-sm hover:bg-accent focus-visible:bg-accent focus-visible:outline-none"
                  onClick={() => setFolder(item.path)}
                >
                  <Folder className="size-4 text-muted-foreground" aria-hidden />
                  {item.name}
                </button>
              </li>
            ))
          )}
        </ul>
        <FormError error={error ?? list.error} />
        <DialogFooter>
          <Button type="button" variant="outline" onClick={onClose}>
            Annulla
          </Button>
          <Button type="button" disabled={invalid || pending} onClick={() => onMove(folder)}>
            {pending && <Loader2 className="animate-spin" aria-hidden />}
            Sposta qui
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/** Public links (Nextcloud shares): create with optional expiry/password, copy, delete. */
export function ShareDialog({ entry, onClose }: { entry: DriveEntry; onClose: () => void }) {
  const shares = useShares(entry.path);
  const create = useCreateShare();
  const remove = useDeleteShare(entry.path);
  const [expires, setExpires] = useState(false);
  const [expiresOn, setExpiresOn] = useState('');
  const [protect, setProtect] = useState(false);
  const [password, setPassword] = useState('');
  const [copied, setCopied] = useState<string | null>(null);

  const copy = (url: string) => {
    void navigator.clipboard.writeText(url).then(
      () => {
        setCopied(url);
        toast.success('Link copiato.');
      },
      () => toast.error('Copia non riuscita: seleziona il link e copialo a mano.'),
    );
  };

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Condividi «{entry.name}»</DialogTitle>
          <DialogDescription>
            Chi ha il link può vedere e scaricare{' '}
            {entry.kind === 'folder' ? 'la cartella' : 'il file'}, senza account. Revocalo quando
            non serve più.
          </DialogDescription>
        </DialogHeader>
        {(shares.data ?? []).length > 0 && (
          <ul className="space-y-2">
            {shares.data?.map((share) => (
              <li key={share.id} className="space-y-1 rounded-lg border p-3">
                <div className="flex gap-2">
                  <Input
                    value={share.url}
                    readOnly
                    aria-label="Link pubblico"
                    onFocus={(event) => event.target.select()}
                  />
                  <Button
                    variant="outline"
                    size="icon"
                    aria-label="Copia il link"
                    onClick={() => copy(share.url)}
                  >
                    <IconSwap swapKey={copied === share.url ? 'done' : 'copy'}>
                      {copied === share.url ? <Check aria-hidden /> : <Copy aria-hidden />}
                    </IconSwap>
                  </Button>
                  <Button
                    variant="ghost"
                    size="icon"
                    className="text-destructive hover:text-destructive"
                    aria-label="Elimina il link"
                    disabled={remove.isPending}
                    onClick={() =>
                      remove.mutate(share.id, {
                        onSuccess: () => toast.success('Link eliminato.'),
                        onError: (error) => toast.error(errorMessage(error)),
                      })
                    }
                  >
                    <Trash2 aria-hidden />
                  </Button>
                </div>
                <p className="text-xs text-muted-foreground">
                  {share.expiresOn
                    ? `Scade il ${formatCalendarDate(share.expiresOn)}`
                    : 'Senza scadenza'}
                  {share.hasPassword && ' · protetto da password'}
                </p>
              </li>
            ))}
          </ul>
        )}
        <form
          className="space-y-3 rounded-lg border border-dashed p-3"
          onSubmit={(event) => {
            event.preventDefault();
            create.mutate(
              {
                path: entry.path,
                expiresOn: expires && expiresOn ? expiresOn : null,
                password: protect && password ? password : null,
              },
              {
                onSuccess: (share) => {
                  copy(share.url);
                  setPassword('');
                },
              },
            );
          }}
        >
          <p className="text-sm font-medium">Nuovo link</p>
          <div className="flex flex-wrap items-center gap-2">
            <Checkbox
              id="share-expires"
              checked={expires}
              onCheckedChange={(checked) => setExpires(checked === true)}
            />
            <Label htmlFor="share-expires" className="font-normal">
              Scade il
            </Label>
            {expires && (
              <Input
                type="date"
                aria-label="Data di scadenza"
                value={expiresOn}
                onChange={(event) => setExpiresOn(event.target.value)}
                className="w-auto"
                required
              />
            )}
          </div>
          <div className="flex items-center gap-2">
            <Checkbox
              id="share-protect"
              checked={protect}
              onCheckedChange={(checked) => setProtect(checked === true)}
            />
            <Label htmlFor="share-protect" className="font-normal">
              Proteggi con una password
            </Label>
          </div>
          {protect && (
            <Field
              id="share-password"
              label="Password del link"
              hint="Almeno 10 caratteri. Comunicala a parte."
            >
              <Input
                id="share-password"
                type="password"
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                minLength={10}
                autoComplete="new-password"
                required
              />
            </Field>
          )}
          <FormError error={create.error} />
          <Button type="submit" variant="secondary" disabled={create.isPending}>
            {create.isPending ? (
              <Loader2 className="animate-spin" aria-hidden />
            ) : (
              <Link2 aria-hidden />
            )}
            Crea e copia il link
          </Button>
        </form>
        <DialogFooter>
          <Button onClick={onClose}>Fatto</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/** Image, video, audio or text preview; PDFs open in a new tab (the browser's viewer). */
export function PreviewDialog({ entry, onClose }: { entry: DriveEntry; onClose: () => void }) {
  const kind = previewKind(entry.mime);
  const src = fileUrl(entry.path, true);
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-h-[95dvh] sm:max-w-4xl">
        <DialogHeader>
          <DialogTitle className="truncate pr-8">{baseName(entry.path)}</DialogTitle>
          <DialogDescription className="sr-only">Anteprima del file</DialogDescription>
        </DialogHeader>
        <div
          className={cn(
            'flex min-h-40 items-center justify-center overflow-auto rounded-lg bg-muted/40',
          )}
        >
          {kind === 'image' && (
            <img src={src} alt={entry.name} className="max-h-[70dvh] max-w-full object-contain" />
          )}
          {kind === 'video' && (
            <video src={src} controls className="max-h-[70dvh] max-w-full">
              <track kind="captions" />
            </video>
          )}
          {kind === 'audio' && (
            <audio src={src} controls className="w-full">
              <track kind="captions" />
            </audio>
          )}
          {kind === 'text' && (
            <iframe
              title={entry.name}
              src={src}
              sandbox=""
              className="h-[70dvh] w-full rounded-lg bg-background"
            />
          )}
        </div>
        <DialogFooter>
          <Button asChild variant="outline">
            <a href={src} target="_blank" rel="noopener">
              <ExternalLink aria-hidden />
              Apri in una nuova scheda
            </a>
          </Button>
          <Button asChild>
            <a href={fileUrl(entry.path)} download={entry.name}>
              <Download aria-hidden />
              Scarica
            </a>
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
