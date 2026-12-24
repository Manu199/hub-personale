import { DndContext, closestCenter, type Announcements, type DragEndEvent } from '@dnd-kit/core';
import {
  SortableContext,
  arrayMove,
  useSortable,
  verticalListSortingStrategy,
} from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import { useState, type ReactNode, type SyntheticEvent } from 'react';
import { toast } from 'sonner';
import { errorMessage } from '@/lib/api';
import { dragEnded, dragStarted, useHoldToDragSensors } from '@/lib/drag';
import { AnimatedItem, AnimatedList } from '@/lib/motion';
import { cn } from '@/lib/utils';
import { DragLayer } from './drag-layer';
import { QGCollapse } from './qg-rows';

type Id = string | number;

/**
 * A list whose rows move with a hold and a drag, like the Home cards. Every row also needs
 * another way to move (buttons or menu items): a drag is not possible with a keyboard.
 *
 * `onReorder` gets the whole new list. When it returns a promise the new order stays on screen
 * while it is being saved, and goes back if saving fails.
 */
export function SortableList<T>({
  items,
  getId,
  onReorder,
  children,
  className,
  rowClassName,
  cards = false,
  disabled = false,
  hint = false,
  ordered = false,
  closed,
  'aria-label': label,
}: {
  items: readonly T[];
  getId: (item: T) => Id;
  onReorder: (items: T[], from: number, to: number) => Promise<unknown> | undefined;
  /** Content of a row; the copy that follows the finger is drawn with it too. */
  children: (item: T, index: number) => ReactNode;
  className?: string;
  rowClassName?: string | ((item: T) => string);
  /** Rows are already cards: the dragged copy needs no box of its own. */
  cards?: boolean;
  disabled?: boolean;
  /** Explains the gesture under the list. */
  hint?: boolean;
  ordered?: boolean;
  /** Rows folded away: deleted, but the deletion can still be taken back. */
  closed?: (item: T) => boolean;
  'aria-label'?: string;
}) {
  const sensors = useHoldToDragSensors();
  const [active, setActive] = useState<Id | null>(null);
  /** Order being saved. */
  const [saving, setSaving] = useState<Id[] | null>(null);

  const placeOf = (item: T) => {
    const at = saving?.indexOf(getId(item)) ?? -1;
    return at === -1 ? items.length : at;
  };
  const list = saving ? [...items].sort((a, b) => placeOf(a) - placeOf(b)) : [...items];
  const ids = list.map(getId);
  const still = disabled || list.length < 2;

  const onDragEnd = ({ active: moved, over }: DragEndEvent) => {
    dragEnded();
    setActive(null);
    const from = ids.indexOf(moved.id);
    const to = over ? ids.indexOf(over.id) : -1;
    if (from < 0 || to < 0 || from === to) return;
    const saved = onReorder(arrayMove(list, from, to), from, to);
    if (!saved) return;
    const order = arrayMove(ids, from, to);
    setSaving(order);
    saved
      .catch((error: unknown) => toast.error(errorMessage(error)))
      .finally(() => {
        // A second drag may have started its own saving meanwhile.
        setSaving((current) => (current === order ? null : current));
      });
  };

  const activeIndex = active === null ? -1 : ids.indexOf(active);
  const activeItem = list[activeIndex];
  const classOf = (item: T) =>
    typeof rowClassName === 'function' ? rowClassName(item) : rowClassName;
  const List = ordered ? 'ol' : 'ul';
  return (
    <>
      <DndContext
        sensors={sensors}
        collisionDetection={closestCenter}
        accessibility={{ announcements: announcements(ids) }}
        onDragStart={({ active: picked }) => {
          dragStarted();
          setActive(picked.id);
        }}
        onDragEnd={onDragEnd}
        onDragCancel={() => {
          dragEnded();
          setActive(null);
        }}
      >
        <SortableContext items={ids} strategy={verticalListSortingStrategy}>
          <List className={className} aria-label={label}>
            <AnimatedList>
              {list.map((item, index) => (
                // No layout animation and no clipping: the row slides by the drag's transform.
                <AnimatedItem
                  key={getId(item)}
                  layout={false}
                  className={cn('group/row overflow-visible', closed?.(item) && 'qg-row-closed')}
                >
                  <QGCollapse closed={closed?.(item) ?? false}>
                    <SortableRow id={getId(item)} disabled={still} className={classOf(item)}>
                      {children(item, index)}
                    </SortableRow>
                  </QGCollapse>
                </AnimatedItem>
              ))}
            </AnimatedList>
          </List>
        </SortableContext>
        <DragLayer dropAnimation={{ duration: 220, easing: 'cubic-bezier(0.22, 1, 0.36, 1)' }}>
          {activeItem !== undefined && (
            <div
              className={cn(
                'scale-[1.02] cursor-grabbing rounded-xl shadow-2xl',
                !cards && 'border bg-card',
              )}
              // Only a picture of the row, for the eyes.
              aria-hidden
              inert
            >
              <div className={classOf(activeItem)}>{children(activeItem, activeIndex)}</div>
            </div>
          )}
        </DragLayer>
      </DndContext>
      {hint && !still && <SortHint />}
    </>
  );
}

export function SortHint() {
  return (
    <p className="mt-2 text-center text-xs text-muted-foreground">
      Tieni premuto un elemento e trascinalo per cambiare l&apos;ordine.
    </p>
  );
}

/** Fields keep their own long press (select, paste). */
const OWN_PRESS = 'input, textarea, select, [contenteditable]';

function SortableRow({
  id,
  disabled,
  className,
  children,
}: {
  id: Id;
  disabled: boolean;
  className: string | undefined;
  children: ReactNode;
}) {
  const { setNodeRef, listeners, isDragging, transform, transition } = useSortable({
    id,
    disabled,
  });
  const press = (name: 'onMouseDown' | 'onTouchStart') => (event: SyntheticEvent) => {
    const target = event.target;
    // Menus and dialogs opened by the row bubble here through React, but are not inside it.
    if (!(target instanceof Element) || !event.currentTarget.contains(target)) return;
    if (target.closest(OWN_PRESS)) return;
    listeners?.[name]?.(event);
  };
  return (
    // Not a control: the row's own buttons do the same job from the keyboard.
    // eslint-disable-next-line jsx-a11y-x/no-static-element-interactions
    <div
      ref={setNodeRef}
      onMouseDown={press('onMouseDown')}
      onTouchStart={press('onTouchStart')}
      style={{ transform: CSS.Translate.toString(transform), transition }}
      className={cn(
        !disabled && 'touch-manipulation pointer-coarse:select-none [-webkit-touch-callout:none]',
        className,
        isDragging && 'relative z-10 opacity-30',
      )}
    >
      {children}
    </div>
  );
}

function announcements(ids: Id[]): Announcements {
  const place = (id: Id | undefined) =>
    id === undefined ? '' : `posizione ${String(ids.indexOf(id) + 1)} di ${String(ids.length)}`;
  return {
    onDragStart: ({ active }) => `Elemento sollevato, ${place(active.id)}.`,
    onDragOver: ({ over }) => (over ? `Sopra la ${place(over.id)}.` : undefined),
    onDragEnd: ({ over }) => (over ? `Elemento lasciato in ${place(over.id)}.` : undefined),
    onDragCancel: () => 'Spostamento annullato.',
  };
}
