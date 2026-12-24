import { useEffect, useRef, useState } from 'react';
import { toast } from 'sonner';
import { errorMessage } from '@/lib/api';
import { motionOff } from '@/lib/qg-motion';
import { offerUndo } from '@/lib/undo';
import { useCompleteTask } from './api';

/** The title is struck through first, then the row folds away. */
const FOLD_AFTER_MS = 700;

/**
 * 14. Ticks a to-do in a list: `ticked` while its title is struck through, then `folded` until the
 * refreshed list drops the row. «Annulla» brings it back.
 */
export function useTickOff() {
  const complete = useCompleteTask({ linger: true });
  const [state, setState] = useState<'idle' | 'ticked' | 'folded'>('idle');
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(
    () => () => {
      clearTimeout(timer.current);
    },
    [],
  );

  const setCompleted = (uid: string, completed: boolean, title: string, folds = true) => {
    if (completed && folds && !motionOff()) {
      setState('ticked');
      timer.current = setTimeout(setState, FOLD_AFTER_MS, 'folded');
    }
    // mutateAsync, not mutate's callbacks: a completed to-do leaves the list (and its row
    // unmounts) before the request settles, and «Annulla» must still appear.
    complete.mutateAsync({ uid, completed }).then(
      () => {
        setState('idle');
        if (!completed) return;
        void offerUndo(`Completata: ${title}`, () =>
          complete.mutateAsync({ uid, completed: false }),
        );
      },
      (error: unknown) => {
        clearTimeout(timer.current);
        setState('idle');
        toast.error(errorMessage(error));
      },
    );
  };
  /** Whether to show a to-do as completed: what was just asked, without waiting for the server. */
  const shown = (uid: string, completed: boolean) =>
    complete.isPending && complete.variables.uid === uid ? complete.variables.completed : completed;
  return {
    shown,
    ticked: state !== 'idle',
    folded: state === 'folded',
    pending: complete.isPending,
    setCompleted,
  };
}
