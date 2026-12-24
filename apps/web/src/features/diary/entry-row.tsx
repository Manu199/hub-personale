import { Trash2 } from 'lucide-react';
import type { ComponentProps } from 'react';
import { toast } from 'sonner';
import { QGSwipeRow } from '@/components/qg-rows';
import { errorMessage } from '@/lib/api';
import { offerUndo } from '@/lib/undo';
import { useEntryAction } from './api';
import { EntryCard } from './entry-card';

/** An entry of the lists: on a phone a swipe to the left puts it in the trash. */
export function EntryRow(props: ComponentProps<typeof EntryCard>) {
  const action = useEntryAction();
  const { id } = props.entry;
  const trash = async () => {
    try {
      await action.mutateAsync({ id, action: 'trash' });
    } catch (error) {
      toast.error(errorMessage(error));
      throw error;
    }
    void offerUndo('Voce spostata nel cestino.', () =>
      action.mutateAsync({ id, action: 'restore' }),
    );
  };
  return (
    <QGSwipeRow
      label="Cestina"
      icon={<Trash2 className="size-5" aria-hidden />}
      tone="danger"
      onAction={trash}
    >
      <EntryCard {...props} />
    </QGSwipeRow>
  );
}
