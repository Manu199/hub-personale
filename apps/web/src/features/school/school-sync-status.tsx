import { AlertTriangle, GraduationCap, RefreshCw } from 'lucide-react';
import { toast } from 'sonner';
import type { SchoolSyncState } from '@qg/shared';
import { Button } from '@/components/ui/button';
import { errorMessage } from '@/lib/api';
import { formatDateTime, formatRelative } from '@/lib/format';
import { useNow } from '@/lib/use-now';
import { useSyncSchool } from './api';
import { describeSyncResult } from './kinds';
import { QGAnimatedMark } from '@/components/qg-motion';

/**
 * The line under the calendar toolbar: when the register was last synced, whether the last
 * attempt failed (a refused login suspends the automatic sync: the message says what to do),
 * and «Sincronizza adesso».
 */
export function SchoolSyncStatus({ state }: { state: SchoolSyncState }) {
  const sync = useSyncSchool();
  const now = useNow();

  if (!state.configured) {
    return (
      <p className="flex items-center gap-2 text-xs text-muted-foreground">
        <GraduationCap className="size-3.5" aria-hidden />
        Registro scolastico non collegato.
      </p>
    );
  }

  const running = sync.isPending || state.running;
  const syncNow = () => {
    sync.mutate(undefined, {
      onSuccess: (next) => {
        toast.success(
          next.lastResult
            ? `Registro sincronizzato: ${describeSyncResult(next.lastResult)}.`
            : 'Registro sincronizzato.',
        );
      },
      onError: (error) => {
        toast.error(errorMessage(error));
      },
    });
  };
  const failed = state.lastError !== null && !running;

  return (
    <div
      className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground"
      role="status"
    >
      <span className="flex min-w-0 items-center gap-1.5">
        <GraduationCap className="size-3.5 shrink-0" aria-hidden />
        {running ? (
          <span>Sincronizzazione del registro…</span>
        ) : state.lastSuccessAt ? (
          <span title={formatDateTime(state.lastSuccessAt)}>
            Registro aggiornato {formatRelative(state.lastSuccessAt, now)}
            {state.source === 'file' && ' (da file locale)'}
          </span>
        ) : (
          <span>Registro mai sincronizzato</span>
        )}
      </span>
      {failed && (
        <span className="flex min-w-0 items-center gap-1.5 text-destructive">
          <AlertTriangle className="size-3.5 shrink-0" aria-hidden />
          {state.loginBlocked
            ? 'Accesso al registro rifiutato'
            : 'Ultimo tentativo non riuscito'}: {state.lastError}
        </span>
      )}
      <Button
        variant="ghost"
        size="sm"
        className="h-7 px-2 text-xs"
        onClick={syncNow}
        disabled={running}
      >
        {running ? (
          <QGAnimatedMark variant="refresh" size={14} />
        ) : (
          <RefreshCw className="size-3.5" aria-hidden />
        )}
        Sincronizza adesso
      </Button>
    </div>
  );
}
