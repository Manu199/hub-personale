import { AlertTriangle } from 'lucide-react';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { errorMessage } from '@/lib/api';

/** The Italian message of a failed request, in a destructive alert (announced by screen readers). */
export function FormError({ error, children }: { error: unknown; children?: React.ReactNode }) {
  if (!error) return null;
  return (
    <Alert variant="destructive">
      <AlertTriangle aria-hidden />
      <AlertDescription>
        {errorMessage(error)}
        {children}
      </AlertDescription>
    </Alert>
  );
}
