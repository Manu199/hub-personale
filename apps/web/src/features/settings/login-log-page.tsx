import { useState } from 'react';
import type { LoginOutcome } from '@qg/shared';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Label } from '@/components/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Skeleton } from '@/components/ui/skeleton';
import { formatDateTime } from '@/lib/format';
import { describeUserAgent } from '@qg/shared';
import { useLoginLog, type LoginLogFilter } from '@/features/auth/api';
import { errorMessage } from '@/lib/api';
import { QGSaving } from '@/components/qg-motion';

const OUTCOMES: Record<
  LoginOutcome,
  { label: string; variant: 'secondary' | 'destructive' | 'outline' }
> = {
  success: { label: 'Accesso riuscito', variant: 'secondary' },
  totp_required: { label: 'Password corretta, in attesa del codice', variant: 'outline' },
  bad_password: { label: 'Password errata', variant: 'destructive' },
  bad_totp: { label: 'Codice errato', variant: 'destructive' },
  bad_recovery_code: { label: 'Codice di recupero errato', variant: 'destructive' },
  bad_setup_code: { label: 'Codice di configurazione errato', variant: 'destructive' },
  locked: { label: 'Bloccato (troppi tentativi)', variant: 'destructive' },
};

const FILTERS: { value: LoginLogFilter; label: string }[] = [
  { value: 'all', label: 'Tutti' },
  { value: 'success', label: 'Riusciti' },
  { value: 'failure', label: 'Falliti' },
];

export function LoginLogPage() {
  const [filter, setFilter] = useState<LoginLogFilter>('all');
  const log = useLoginLog(filter);
  const entries = log.data?.pages.flatMap((page) => page.entries) ?? [];

  return (
    <Card>
      <CardHeader className="flex flex-row flex-wrap items-end justify-between gap-3">
        <div className="space-y-1.5">
          <CardTitle>Registro accessi</CardTitle>
          <CardDescription>Ogni tentativo di accesso degli ultimi 12 mesi.</CardDescription>
        </div>
        <div className="flex items-center gap-2">
          <Label htmlFor="log-filter" className="text-muted-foreground">
            Mostra
          </Label>
          <Select value={filter} onValueChange={(value) => setFilter(value as LoginLogFilter)}>
            <SelectTrigger id="log-filter" className="w-32">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {FILTERS.map((option) => (
                <SelectItem key={option.value} value={option.value}>
                  {option.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      </CardHeader>
      <CardContent className="space-y-4">
        {log.isPending ? (
          <div role="status" aria-label="Caricamento in corso" className="space-y-2">
            {[0, 1, 2, 3].map((row) => (
              <Skeleton key={row} className="h-12 w-full" />
            ))}
          </div>
        ) : log.isError ? (
          <Alert variant="destructive">
            <AlertDescription>{errorMessage(log.error)}</AlertDescription>
          </Alert>
        ) : entries.length === 0 ? (
          <p className="py-8 text-center text-sm text-muted-foreground">
            Nessun tentativo da mostrare con questo filtro.
          </p>
        ) : (
          <ul className="divide-y rounded-lg border">
            {entries.map((entry) => {
              const outcome = OUTCOMES[entry.outcome];
              return (
                <li
                  key={entry.id}
                  className="flex flex-wrap items-center gap-x-4 gap-y-1 p-3 text-sm"
                >
                  <time dateTime={entry.at} className="w-36 shrink-0 qg-num">
                    {formatDateTime(entry.at)}
                  </time>
                  <Badge variant={outcome.variant}>{outcome.label}</Badge>
                  <span className="text-muted-foreground">
                    {entry.ip} · {describeUserAgent(entry.userAgent)}
                  </span>
                </li>
              );
            })}
          </ul>
        )}
        {log.hasNextPage && (
          <Button
            variant="outline"
            onClick={() => void log.fetchNextPage()}
            disabled={log.isFetchingNextPage}
          >
            {log.isFetchingNextPage && <QGSaving />}
            Carica altri
          </Button>
        )}
      </CardContent>
    </Card>
  );
}
