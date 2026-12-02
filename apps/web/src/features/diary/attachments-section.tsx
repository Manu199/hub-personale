import { useQueryClient } from '@tanstack/react-query';
import { Download, Eye, Lock, Paperclip, Plus, Trash2 } from 'lucide-react';
import { useRef, useState } from 'react';
import { toast } from 'sonner';
import type { Attachment } from '@qg/shared';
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
  attachmentUrl,
  driveKeys,
  useAttachments,
  useDeleteAttachment,
  useDriveStatus,
} from '@/features/drive/api';
import { FileIcon } from '@/features/drive/file-icon';
import { previewKind } from '@/features/drive/file-types';
import { uploadManager, useUploads } from '@/features/drive/upload-manager';
import { errorMessage } from '@/lib/api';
import { formatBytes } from '@/lib/format';

/**
 * Files attached to an entry. They are stored on Nextcloud (/QG/Diario/Allegati/…); those of
 * private entries are encrypted there and open only while the private entries are unlocked.
 */
export function AttachmentsSection({ entryUid, locked }: { entryUid: string; locked: boolean }) {
  const status = useDriveStatus();
  const attachments = useAttachments(entryUid);
  const remove = useDeleteAttachment(entryUid);
  const uploads = useUploads().filter((item) => item.entryUid === entryUid);
  const queryClient = useQueryClient();
  const input = useRef<HTMLInputElement>(null);
  const [deleting, setDeleting] = useState<Attachment | null>(null);
  const configured = status.data?.configured === true;
  const list = attachments.data ?? [];
  if (!configured && list.length === 0) return null;

  return (
    <section aria-labelledby="attachments-heading" className="space-y-2 border-t pt-4">
      <div className="flex items-center justify-between gap-2">
        <h2 id="attachments-heading" className="flex items-center gap-2 text-sm font-semibold">
          <Paperclip className="size-4" aria-hidden />
          Allegati
          {list.length > 0 && (
            <span className="font-normal text-muted-foreground">({String(list.length)})</span>
          )}
        </h2>
        {configured && !locked && (
          <>
            <Button variant="outline" size="sm" onClick={() => input.current?.click()}>
              <Plus aria-hidden />
              Aggiungi
            </Button>
            <input
              ref={input}
              type="file"
              multiple
              className="hidden"
              aria-label="Scegli i file da allegare"
              onChange={(event) => {
                const files = event.target.files ? [...event.target.files] : [];
                event.target.value = '';
                uploadManager.add(files, '/', {
                  entryUid,
                  onDone: () => {
                    void queryClient.invalidateQueries({
                      queryKey: driveKeys.attachments(entryUid),
                    });
                  },
                });
              }}
            />
          </>
        )}
      </div>
      {locked && list.length > 0 && (
        <p className="flex items-center gap-2 text-xs text-muted-foreground">
          <Lock className="size-3.5" aria-hidden />
          Gli allegati sono cifrati: sblocca le voci private per vederli.
        </p>
      )}
      {list.length === 0 && uploads.length === 0 ? (
        <p className="text-sm text-muted-foreground">Nessun allegato.</p>
      ) : (
        <ul className="divide-y rounded-lg border">
          {list.map((attachment) => {
            const viewable = !locked && previewKind(attachment.mime) !== null;
            return (
              <li key={attachment.id} className="flex items-center gap-3 px-3 py-2">
                <FileIcon
                  entry={{ kind: 'file', mime: attachment.mime }}
                  className="size-4 shrink-0 text-muted-foreground"
                />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-medium">{attachment.fileName}</span>
                  <span className="text-xs text-muted-foreground">
                    {formatBytes(attachment.size)}
                    {attachment.encrypted && ' · cifrato'}
                  </span>
                </span>
                {viewable && (
                  <Button
                    asChild
                    variant="ghost"
                    size="icon"
                    aria-label={`Apri ${attachment.fileName}`}
                  >
                    <a href={attachmentUrl(attachment.id, true)} target="_blank" rel="noopener">
                      <Eye aria-hidden />
                    </a>
                  </Button>
                )}
                {!locked && (
                  <Button
                    asChild
                    variant="ghost"
                    size="icon"
                    aria-label={`Scarica ${attachment.fileName}`}
                  >
                    <a href={attachmentUrl(attachment.id)} download={attachment.fileName}>
                      <Download aria-hidden />
                    </a>
                  </Button>
                )}
                {!locked && (
                  <Button
                    variant="ghost"
                    size="icon"
                    className="text-destructive hover:text-destructive"
                    aria-label={`Elimina ${attachment.fileName}`}
                    onClick={() => setDeleting(attachment)}
                  >
                    <Trash2 aria-hidden />
                  </Button>
                )}
              </li>
            );
          })}
        </ul>
      )}
      <AlertDialog open={deleting !== null} onOpenChange={(open) => !open && setDeleting(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Eliminare «{deleting?.fileName}»?</AlertDialogTitle>
            <AlertDialogDescription>
              Il file viene tolto dalla voce e messo nel cestino di Nextcloud.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Annulla</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => {
                if (!deleting) return;
                remove.mutate(deleting.id, {
                  onSuccess: () => toast.success('Allegato eliminato.'),
                  onError: (error) => toast.error(errorMessage(error)),
                });
              }}
            >
              Elimina
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </section>
  );
}
