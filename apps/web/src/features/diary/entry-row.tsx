import type { ComponentProps } from 'react';
import { toast } from 'sonner';
import { QGDeleteRow } from '@/components/qg-rows';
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
    return offerUndo('Voce spostata nel cestino.', () =>
      action.mutateAsync({ id, action: 'restore' }),
    );
  };
  return (
    <QGDeleteRow label="Cestina" onDelete={trash}>
      <EntryCard {...props} />
    </QGDeleteRow>
  );
}
