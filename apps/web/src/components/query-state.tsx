import type { UseQueryResult } from '@tanstack/react-query';
import { RotateCcw } from 'lucide-react';
import type { ReactNode } from 'react';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { errorMessage } from '@/lib/api';
import { QGError } from '@/components/qg-motion';

/**
 * Standard loading / error / data rendering for a query, so every page handles the three states
 * the same way. `label` completes "Impossibile caricare …".
 */
export function QueryState<T>({
  query,
  label,
  skeleton,
  children,
}: {
  query: UseQueryResult<T>;
  label: string;
  skeleton?: ReactNode;
  children: (data: T) => ReactNode;
}) {
  if (query.isPending) {
    return (
      skeleton ?? (
        <div role="status" aria-label="Caricamento in corso" className="space-y-3">
          <Skeleton className="h-32 w-full" />
          <Skeleton className="h-32 w-full" />
        </div>
      )
    );
  }
  if (query.isError) {
    return (
      <Alert variant="destructive">
        <QGError />
        <AlertTitle>Impossibile caricare {label}</AlertTitle>
        <AlertDescription>
          <p>{errorMessage(query.error)}</p>
          <Button variant="outline" size="sm" className="mt-2" onClick={() => void query.refetch()}>
            <RotateCcw aria-hidden />
            Riprova
          </Button>
        </AlertDescription>
      </Alert>
    );
  }
  return children(query.data);
}
