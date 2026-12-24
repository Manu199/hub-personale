import { toast } from 'sonner';
import { errorMessage } from '@/lib/api';
import { offerUndo } from '@/lib/undo';
import { useDeleteTask, useRestoreTask } from './api';

/**
 * Puts a to-do in the trash (`onGone`) and offers to take it back: resolves to true when it was,
 * rejects when the to-do could not be deleted.
 */
export function useTrashTask() {
  const remove = useDeleteTask();
  const restore = useRestoreTask();
  const trash = async (uid: string, onGone?: () => void) => {
    try {
      // mutateAsync: the row or the window that asked for it is gone before the request settles.
      await remove.mutateAsync(uid);
    } catch (error) {
      toast.error(errorMessage(error));
      throw error;
    }
    onGone?.();
    return offerUndo('Attività spostata nel cestino.', () => restore.mutateAsync(uid));
  };
  return { trash, pending: remove.isPending };
}
