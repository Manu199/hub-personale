import type { UseQueryResult } from '@tanstack/react-query';
import { RotateCcw } from 'lucide-react';
import type { ReactNode } from 'react';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { RowsSkeleton } from '@/components/skeletons';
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
    return skeleton ?? <RowsSkeleton />;
  }
  if (query.isError) {
    return (
      <Alert variant="destructive">
        <AlertTitle className="flex items-center gap-2">
          <QGError />
          Impossibile caricare {label}
        </AlertTitle>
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
