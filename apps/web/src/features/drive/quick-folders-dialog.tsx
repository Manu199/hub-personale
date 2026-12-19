import { ArrowDown, ArrowUp, Plus, X } from 'lucide-react';
import { useState } from 'react';
import { toast } from 'sonner';
import { normalizeDrivePath, type QuickFolder } from '@qg/shared';
import { FormError } from '@/components/form-error';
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
import { useQuickFolders, useSaveQuickFolders } from './api';
import { QGSaving } from '@/components/qg-motion';

/** Edits the shortcut buttons shown above the folder list (and offered as upload targets). */
export function QuickFoldersDialog({ current, onClose }: { current: string; onClose: () => void }) {
  const saved = useQuickFolders();
  const save = useSaveQuickFolders();
  const [folders, setFolders] = useState<QuickFolder[] | null>(null);
  const list = folders ?? saved.data ?? [];
  const set = (next: QuickFolder[]) => setFolders(next);
  const valid = list.every(
    (folder) => folder.label.trim() !== '' && normalizeDrivePath(folder.path) !== null,
  );

  const move = (index: number, delta: number) => {
    const next = [...list];
    const [item] = next.splice(index, 1);
    if (!item) return;
    next.splice(index + delta, 0, item);
    set(next);
  };

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Cartelle rapide</DialogTitle>
          <DialogDescription>
            Scorciatoie alle cartelle che usi di più. Se una cartella non esiste ancora, viene
            creata al primo caricamento.
          </DialogDescription>
        </DialogHeader>
        <ul className="space-y-2">
          {list.map((folder, index) => (
            <li key={String(index)} className="flex items-center gap-2">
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
                className="size-8 shrink-0"
                aria-label={`Sposta su ${folder.label}`}
                disabled={index === 0}
                onClick={() => move(index, -1)}
              >
                <ArrowUp aria-hidden />
              </Button>
              <Button
                variant="ghost"
                size="icon"
                className="size-8 shrink-0"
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
            </li>
          ))}
        </ul>
        {list.length < 12 && (
          <Button
            variant="outline"
            onClick={() =>
              set([
                ...list,
                {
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
          <Button
            disabled={!valid || save.isPending}
            onClick={() =>
              save.mutate(
                list.map((folder) => ({
                  label: folder.label.trim(),
                  path: normalizeDrivePath(folder.path) ?? '/',
                })),
                {
                  onSuccess: () => {
                    toast.success('Cartelle rapide salvate.');
                    onClose();
                  },
                },
              )
            }
          >
            {save.isPending && <QGSaving />}
            Salva
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
