import { AlertTriangle, Clock, Database, RefreshCw, Server } from 'lucide-react';
import type { ReactNode } from 'react';
import type { SystemStatus } from '@qg/shared';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { ApiError } from '@/lib/api';
import { formatBytes, formatDateTime, formatDuration } from '@/lib/format';
import { useSystemStatus } from './use-system-status';
import { QGAnimatedMark } from '@/components/qg-motion';

const ENVIRONMENT_LABELS: Record<SystemStatus['app']['environment'], string> = {
  production: 'Produzione',
  development: 'Sviluppo',
  test: 'Test',
};

export function StatusPage() {
  const { data, error, isPending, isFetching, refetch } = useSystemStatus();

  return (
    <section aria-labelledby="status-title" className="space-y-6">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 id="status-title" className="text-lg font-semibold">
            Stato del sistema
          </h2>
          <p className="text-sm text-muted-foreground">
            Versione dell&apos;app, database e orologio del server.
          </p>
        </div>
        <Button
          variant="outline"
          onClick={() => void refetch()}
          disabled={isFetching}
          aria-busy={isFetching}
        >
          {isFetching ? <QGAnimatedMark variant="refresh" size={15} /> : <RefreshCw aria-hidden />}
          Aggiorna
        </Button>
      </header>

      {error && (
        <Alert variant="destructive">
          <AlertTriangle aria-hidden />
          <AlertTitle>Impossibile leggere lo stato</AlertTitle>
          <AlertDescription>
            {error instanceof ApiError ? error.message : 'Errore imprevisto. Riprova.'}
            {data && ' I dati qui sotto potrebbero non essere aggiornati.'}
          </AlertDescription>
        </Alert>
      )}

      {isPending ? <StatusSkeleton /> : data ? <StatusCards status={data} /> : null}
    </section>
  );
}

function StatusCards({ status }: { status: SystemStatus }) {
  const { app, database, time } = status;
  return (
    <div className="grid gap-4 md:grid-cols-2">
      <StatusCard icon={<Server aria-hidden />} title="Applicazione" description={app.name}>
        <Row label="Versione" value={app.version} />
        <Row label="Ambiente" value={ENVIRONMENT_LABELS[app.environment]} />
        <Row label="Node.js" value={app.nodeVersion} />
        <Row label="Avviata" value={formatDateTime(app.startedAt)} />
        <Row label="Attiva da" value={formatDuration(app.uptimeSeconds)} />
      </StatusCard>

      <StatusCard
        icon={<Database aria-hidden />}
        title="Database"
        description="SQLite"
        badge={
          database.ok ? (
            <span className="text-sm text-muted-foreground">Operativo</span>
          ) : (
            <Badge variant="destructive">Non raggiungibile</Badge>
          )
        }
      >
        <Row label="Versione SQLite" value={database.sqliteVersion} />
        <Row label="Modalità journal" value={database.journalMode.toUpperCase()} />
        <Row label="Dimensione" value={formatBytes(database.sizeBytes)} />
        <Row label="Migrazioni applicate" value={String(database.migrations.applied)} />
        <Row label="Ultima migrazione" value={database.migrations.latest ?? '—'} />
      </StatusCard>

      <StatusCard icon={<Clock aria-hidden />} title="Orologio" description={time.timezone}>
        <Row label="Ora del server" value={formatDateTime(time.now)} />
        <Row label="Fuso orario" value={time.timezone} />
      </StatusCard>
    </div>
  );
}

function StatusCard({
  icon,
  title,
  description,
  badge,
  children,
}: {
  icon: ReactNode;
  title: string;
  description: string;
  badge?: ReactNode;
  children: ReactNode;
}) {
  return (
    <Card>
      <CardHeader className="flex flex-row items-start justify-between gap-2">
        <div className="flex items-center gap-3">
          <span className="flex size-9 items-center justify-center rounded-lg bg-muted text-muted-foreground [&_svg]:size-4">
            {icon}
          </span>
          <div>
            <CardTitle>{title}</CardTitle>
            <CardDescription>{description}</CardDescription>
          </div>
        </div>
        {badge}
      </CardHeader>
      <CardContent>
        <dl className="divide-y text-sm">{children}</dl>
      </CardContent>
    </Card>
  );
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-baseline justify-between gap-4 py-2 first:pt-0 last:pb-0">
      <dt className="text-muted-foreground">{label}</dt>
      <dd className="text-right font-medium qg-num">{value}</dd>
    </div>
  );
}

function StatusSkeleton() {
  return (
    <div
      role="status"
      aria-label="Caricamento in corso"
      aria-busy="true"
      className="grid gap-4 md:grid-cols-2"
    >
      {[5, 5, 2].map((rows, card) => (
        <Card key={card}>
          <CardHeader className="flex flex-row items-center gap-3">
            <Skeleton className="size-9 rounded-lg" />
            <div className="space-y-2">
              <Skeleton className="h-4 w-28" />
              <Skeleton className="h-3 w-20" />
            </div>
          </CardHeader>
          <CardContent className="space-y-3">
            {Array.from({ length: rows }, (_, row) => (
              <div key={row} className="flex justify-between">
                <Skeleton className="h-4 w-24" />
                <Skeleton className="h-4 w-20" />
              </div>
            ))}
          </CardContent>
        </Card>
      ))}
    </div>
  );
}
