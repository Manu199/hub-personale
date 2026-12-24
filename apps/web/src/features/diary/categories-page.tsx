import { ArrowDown, ArrowLeft, ArrowUp, Pencil, Plus, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router';
import { toast } from 'sonner';
import { CATEGORY_ICONS, type Category, type CategoryInput } from '@qg/shared';
import { Field } from '@/components/field';
import { FormError } from '@/components/form-error';
import { SortableList } from '@/components/sortable-list';
import { QueryState } from '@/components/query-state';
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
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { QGSaveButton } from '@/components/qg-save-button';
import { useAfterSaved } from '@/lib/use-after-saved';
import { errorMessage } from '@/lib/api';
import { moved } from '@/lib/moved';
import { cn } from '@/lib/utils';
import { useCategories, useDeleteCategory, useReorderCategories, useSaveCategory } from './api';
import { CategoryIcon } from './category-icon';
import { CATEGORY_ICON_COMPONENTS } from './category-icons';

const PALETTE = [
  '#2563eb',
  '#0d9488',
  '#7c3aed',
  '#db2777',
  '#d97706',
  '#64748b',
  '#16a34a',
  '#dc2626',
  '#0ea5e9',
  '#a16207',
];

const EMPTY: CategoryInput = {
  name: '',
  color: PALETTE[0] ?? '#2563eb',
  icon: 'folder',
  template: '',
  srsEnabled: false,
};

export function CategoriesPage() {
  const categories = useCategories();
  const reorder = useReorderCategories();
  const [editing, setEditing] = useState<Category | 'new' | null>(null);
  const [deleting, setDeleting] = useState<Category | null>(null);

  const move = (list: Category[], index: number, delta: number) => {
    const ids = list.map((c) => c.id);
    reorder.mutate(moved(ids, index, delta), {
      onError: (error) => toast.error(errorMessage(error)),
    });
  };

  return (
    <div className="space-y-5">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <Button asChild variant="ghost" size="icon" aria-label="Torna al diario">
            <Link to="/diario">
              <ArrowLeft aria-hidden />
            </Link>
          </Button>
          <h1 className="qg-display">Categorie</h1>
        </div>
        <Button onClick={() => setEditing('new')}>
          <Plus aria-hidden />
          Nuova categoria
        </Button>
      </header>
      <QueryState query={categories} label="le categorie">
        {(list) => (
          <SortableList
            items={list}
            getId={(category) => category.id}
            onReorder={(next) => reorder.mutateAsync(next.map((category) => category.id))}
            className="divide-y rounded-xl border bg-card"
            rowClassName="flex items-center gap-3 p-3"
            hint
          >
            {(category, index) => (
              <>
                <CategoryIcon category={category} className="size-5" />
                <div className="min-w-0 flex-1">
                  <p className="font-medium">{category.name}</p>
                  <p className="text-xs text-muted-foreground">
                    {category.entryCount === 1 ? '1 voce' : `${String(category.entryCount)} voci`}
                    {category.template.trim() && ' · con modello'}
                    {category.srsEnabled && ' · ripasso'}
                  </p>
                </div>
                <Button
                  variant="ghost"
                  size="icon"
                  disabled={index === 0 || reorder.isPending}
                  onClick={() => move(list, index, -1)}
                  aria-label={`Sposta ${category.name} in su`}
                >
                  <ArrowUp aria-hidden />
                </Button>
                <Button
                  variant="ghost"
                  size="icon"
                  disabled={index === list.length - 1 || reorder.isPending}
                  onClick={() => move(list, index, 1)}
                  aria-label={`Sposta ${category.name} in giù`}
                >
                  <ArrowDown aria-hidden />
                </Button>
                <Button
                  variant="ghost"
                  size="icon"
                  onClick={() => setEditing(category)}
                  aria-label={`Modifica ${category.name}`}
                >
                  <Pencil aria-hidden />
                </Button>
                <Button
                  variant="ghost"
                  size="icon"
                  onClick={() => setDeleting(category)}
                  aria-label={`Elimina ${category.name}`}
                  disabled={list.length === 1}
                >
                  <Trash2 aria-hidden />
                </Button>
              </>
            )}
          </SortableList>
        )}
      </QueryState>
      {editing !== null && (
        <CategoryDialog
          category={editing === 'new' ? undefined : editing}
          onClose={() => setEditing(null)}
        />
      )}
      {deleting && categories.data && (
        <DeleteCategoryDialog
          category={deleting}
          others={categories.data.filter((c) => c.id !== deleting.id)}
          onClose={() => setDeleting(null)}
        />
      )}
    </div>
  );
}

function CategoryDialog({
  category,
  onClose,
}: {
  category?: Category | undefined;
  onClose: () => void;
}) {
  const save = useSaveCategory();
  const afterSaved = useAfterSaved();
  const [form, setForm] = useState<CategoryInput>(
    category
      ? {
          name: category.name,
          color: category.color,
          icon: category.icon,
          template: category.template,
          srsEnabled: category.srsEnabled,
        }
      : EMPTY,
  );
  const set = <K extends keyof CategoryInput>(key: K, value: CategoryInput[K]) => {
    setForm((current) => ({ ...current, [key]: value }));
  };

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{category ? 'Modifica categoria' : 'Nuova categoria'}</DialogTitle>
          <DialogDescription>Il modello compare quando inizi una voce.</DialogDescription>
        </DialogHeader>
        <form
          className="space-y-4"
          onSubmit={(event) => {
            event.preventDefault();
            save.mutate(
              {
                ...(category ? { id: category.id } : {}),
                input: { ...form, name: form.name.trim() },
              },
              {
                onSuccess: () => {
                  toast.success(category ? 'Categoria aggiornata.' : 'Categoria creata.');
                  afterSaved(onClose);
                },
              },
            );
          }}
        >
          <Field id="category-name" label="Nome">
            <Input
              id="category-name"
              value={form.name}
              onChange={(event) => set('name', event.target.value)}
              maxLength={40}
              required
            />
          </Field>
          <fieldset className="space-y-2">
            <legend className="text-sm font-medium">Colore</legend>
            <div className="flex flex-wrap items-center gap-2">
              {PALETTE.map((color) => (
                <button
                  key={color}
                  type="button"
                  onClick={() => set('color', color)}
                  aria-label={`Colore ${color}`}
                  aria-pressed={form.color === color}
                  className={cn(
                    'size-7 rounded-full border-2',
                    form.color === color ? 'border-foreground' : 'border-transparent',
                  )}
                  style={{ backgroundColor: color }}
                />
              ))}
              <Label className="flex items-center gap-1 text-xs text-muted-foreground">
                altro
                <input
                  type="color"
                  value={form.color}
                  onChange={(event) => set('color', event.target.value)}
                  className="size-7 cursor-pointer rounded border bg-transparent"
                />
              </Label>
            </div>
          </fieldset>
          <fieldset className="space-y-2">
            <legend className="text-sm font-medium">Icona</legend>
            <div className="grid grid-cols-10 gap-1">
              {CATEGORY_ICONS.map((icon) => {
                const Icon = CATEGORY_ICON_COMPONENTS[icon];
                return (
                  <button
                    key={icon}
                    type="button"
                    onClick={() => set('icon', icon)}
                    aria-label={`Icona ${icon}`}
                    aria-pressed={form.icon === icon}
                    className={cn(
                      'flex aspect-square items-center justify-center rounded-md border',
                      form.icon === icon
                        ? 'border-primary bg-accent'
                        : 'border-transparent hover:bg-accent/60',
                    )}
                  >
                    <Icon className="size-4" style={{ color: form.color }} aria-hidden />
                  </button>
                );
              })}
            </div>
          </fieldset>
          <Field id="category-template" label="Modello (Markdown, facoltativo)">
            <textarea
              id="category-template"
              value={form.template}
              onChange={(event) => set('template', event.target.value)}
              rows={5}
              className="w-full rounded-lg border border-input bg-card dark:bg-input/30 px-3 py-2 font-mono text-sm focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
              placeholder={'## Cosa ho imparato\n\n## Perché conta'}
            />
          </Field>
          <div className="flex items-center gap-2">
            <Checkbox
              id="category-srs"
              checked={form.srsEnabled}
              onCheckedChange={(checked) => set('srsEnabled', checked === true)}
            />
            <Label htmlFor="category-srs" className="font-normal">
              Le voci possono diventare schede di ripasso
            </Label>
          </div>
          <FormError error={save.error} />
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose}>
              Annulla
            </Button>
            <QGSaveButton type="submit" mutation={save} disabled={form.name.trim() === ''}>
              Salva
            </QGSaveButton>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function DeleteCategoryDialog({
  category,
  others,
  onClose,
}: {
  category: Category;
  others: Category[];
  onClose: () => void;
}) {
  const remove = useDeleteCategory();
  const [moveTo, setMoveTo] = useState<string>(String(others[0]?.id ?? ''));
  const hasEntries = category.entryCount > 0;
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Eliminare &ldquo;{category.name}&rdquo;?</DialogTitle>
          <DialogDescription>
            {hasEntries
              ? 'Le sue voci non vengono eliminate: scegli in quale categoria spostarle.'
              : 'La categoria non contiene voci.'}
          </DialogDescription>
        </DialogHeader>
        {hasEntries && (
          <Field id="move-to" label="Sposta le voci in">
            <Select value={moveTo} onValueChange={setMoveTo}>
              <SelectTrigger id="move-to" className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {others.map((other) => (
                  <SelectItem key={other.id} value={String(other.id)}>
                    {other.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </Field>
        )}
        <FormError error={remove.error} />
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            Annulla
          </Button>
          <Button
            variant="destructive"
            disabled={remove.isPending}
            onClick={() =>
              remove.mutate(
                { id: category.id, ...(hasEntries ? { moveTo: Number(moveTo) } : {}) },
                {
                  onSuccess: () => {
                    toast.success('Categoria eliminata.');
                    onClose();
                  },
                },
              )
            }
          >
            Elimina
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
