import { ArrowDown, ArrowUp, GripVertical, Plus, X } from 'lucide-react';
import { useState } from 'react';
import { toast } from 'sonner';
import { normalizeDrivePath, type QuickFolder } from '@qg/shared';
import { FormError } from '@/components/form-error';
import { SortableList } from '@/components/sortable-list';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { QGSaveButton } from '@/components/qg-save-button';
import { useAfterSaved } from '@/lib/use-after-saved';
import { moved } from '@/lib/moved';
import { useQuickFolders, useSaveQuickFolders } from './api';

/** `key` follows the row while its name, path and place change. */
type Row = QuickFolder & { key: number };

/** Edits the shortcut buttons shown above the folder list (and offered as upload targets). */
export function QuickFoldersDialog({ current, onClose }: { current: string; onClose: () => void }) {
  const saved = useQuickFolders();
  const save = useSaveQuickFolders();
  const afterSaved = useAfterSaved();
  const [folders, setFolders] = useState<Row[] | null>(null);
  const list = folders ?? (saved.data ?? []).map((folder, key) => ({ ...folder, key }));
  const set = (next: Row[]) => setFolders(next);
  const valid = list.every(
    (folder) => folder.label.trim() !== '' && normalizeDrivePath(folder.path) !== null,
  );

  const move = (index: number, delta: number) => {
    set(moved(list, index, delta));
  };

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Cartelle rapide</DialogTitle>
          <DialogDescription>
            Se una cartella non esiste, viene creata al primo caricamento. Tieni premuti i puntini
            per spostarla.
          </DialogDescription>
        </DialogHeader>
        <SortableList
          items={list}
          getId={(folder) => folder.key}
          onReorder={(next) => {
            set(next);
            return undefined;
          }}
          className="space-y-2"
          rowClassName="flex items-center gap-2"
        >
          {(folder, index) => (
            <>
              {/* The fields keep their own long press: this is the part to hold. */}
              <span
                className="-my-1 flex h-11 w-6 shrink-0 cursor-grab items-center justify-center text-muted-foreground"
                aria-hidden
              >
                <GripVertical className="size-4" />
              </span>
              <Input
                aria-label="Nome"
                value={folder.label}
                maxLength={40}
                onChange={(event) =>
                  set(
                    list.map((item, i) =>
                      i === index ? { ...item, label: event.target.value } : item,
                    ),
                  )
                }
                className="w-32"
              />
              <Input
                aria-label="Percorso"
                value={folder.path}
                maxLength={1024}
                onChange={(event) =>
                  set(
                    list.map((item, i) =>
                      i === index ? { ...item, path: event.target.value } : item,
                    ),
                  )
                }
                aria-invalid={normalizeDrivePath(folder.path) === null}
              />
              <Button
                variant="ghost"
                size="icon"
                className="hidden size-8 shrink-0 sm:inline-flex"
                aria-label={`Sposta su ${folder.label}`}
                disabled={index === 0}
                onClick={() => move(index, -1)}
              >
                <ArrowUp aria-hidden />
              </Button>
              <Button
                variant="ghost"
                size="icon"
                className="hidden size-8 shrink-0 sm:inline-flex"
                aria-label={`Sposta giù ${folder.label}`}
                disabled={index === list.length - 1}
                onClick={() => move(index, 1)}
              >
                <ArrowDown aria-hidden />
              </Button>
              <Button
                variant="ghost"
                size="icon"
                className="size-8 shrink-0"
                aria-label={`Togli ${folder.label}`}
                onClick={() => set(list.filter((_, i) => i !== index))}
              >
                <X aria-hidden />
              </Button>
            </>
          )}
        </SortableList>
        {list.length < 12 && (
          <Button
            variant="outline"
            onClick={() =>
              set([
                ...list,
                {
                  key: Math.max(-1, ...list.map((folder) => folder.key)) + 1,
                  label: current === '/' ? 'Nuova' : (current.split('/').pop() ?? 'Nuova'),
                  path: current,
                },
              ])
            }
          >
            <Plus aria-hidden />
            Aggiungi la cartella corrente
          </Button>
        )}
        <FormError error={save.error} />
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            Annulla
          </Button>
          <QGSaveButton
            mutation={save}
            disabled={!valid}
            onClick={() =>
              save.mutate(
                list.map((folder) => ({
                  label: folder.label.trim(),
                  path: normalizeDrivePath(folder.path) ?? '/',
                })),
                {
                  onSuccess: () => {
                    toast.success('Cartelle rapide salvate.');
                    afterSaved(onClose);
                  },
                },
              )
            }
          >
            Salva
          </QGSaveButton>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
