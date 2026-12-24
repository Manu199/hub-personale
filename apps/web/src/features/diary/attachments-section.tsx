import { useQueryClient } from '@tanstack/react-query';
import { Download, Eye, Lock, Paperclip, Plus, Trash2 } from 'lucide-react';
import { useRef } from 'react';
import { Button } from '@/components/ui/button';
import {
  attachmentUrl,
  driveKeys,
  useAttachments,
  useDeleteAttachment,
  useDriveStatus,
} from '@/features/drive/api';
import { QGCollapse } from '@/components/qg-rows';
import { deleteWithUndo, usePendingDeletes } from '@/lib/undo';
import { FileIcon } from '@/features/drive/file-icon';
import { previewKind } from '@/features/drive/file-types';
import { uploadManager, useUploads } from '@/features/drive/upload-manager';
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
  const deleting = usePendingDeletes();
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
              <QGCollapse
                as="li"
                key={attachment.id}
                closed={deleting.has(`attachment:${String(attachment.id)}`)}
                className="flex items-center gap-3 px-3 py-2"
              >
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
                    onClick={() =>
                      void deleteWithUndo(
                        `attachment:${String(attachment.id)}`,
                        `«${attachment.fileName}» eliminato.`,
                        () => remove.mutateAsync(attachment.id),
                      )
                    }
                  >
                    <Trash2 aria-hidden />
                  </Button>
                )}
              </QGCollapse>
            );
          })}
        </ul>
      )}
    </section>
  );
}
