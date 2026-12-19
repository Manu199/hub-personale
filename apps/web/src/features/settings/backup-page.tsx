import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { AlertTriangle, CheckCircle2, Download, Play } from 'lucide-react';
import { toast } from 'sonner';
import {
  BACKUP_KIND_LABELS,
  BACKUP_RETENTION,
  backupListSchema,
  backupSchema,
  type Backup,
} from '@qg/shared';
import { QueryState } from '@/components/query-state';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { fileUrl } from '@/features/drive/api';
import { apiRequest, errorMessage } from '@/lib/api';
import { formatBytes, formatDateTime } from '@/lib/format';
import { QGAnimatedMark, QGSaving } from '@/components/qg-motion';

const backupKeys = { list: ['system', 'backups'] as const };

function useBackups() {
  return useQuery({
    queryKey: backupKeys.list,
    queryFn: ({ signal }) => apiRequest('/api/system/backups', backupListSchema, { signal }),
    // While one runs (also the nightly one), follow it.
    refetchInterval: (query) =>
      query.state.data?.backups.some((backup) => backup.status === 'running') ? 3000 : false,
  });
}

function useRunBackup() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: () => apiRequest('/api/system/backups', backupSchema, { method: 'POST' }),
    onSettled: () => queryClient.invalidateQueries({ queryKey: backupKeys.list }),
  });
}

/** Nightly backups of the database on Nextcloud: list, manual run, how to restore. */
export function BackupPage() {
  const backups = useBackups();
  const run = useRunBackup();

  const start = () =>
    run.mutate(undefined, {
      onSuccess: (backup) => {
        if (backup.status === 'ok') toast.success('Backup salvato su Nextcloud.');
        else toast.error(backup.error ?? 'Backup non riuscito.');
      },
      onError: (error) => toast.error(errorMessage(error)),
    });

  return (
    <div className="space-y-4">
      <Card>
        <CardHeader>
          <CardTitle>Backup</CardTitle>
          <CardDescription>
            Ogni notte alle 03:30 una copia compressa del database va su Nextcloud. Si tengono{' '}
            {BACKUP_RETENTION.daily} copie giornaliere, {BACKUP_RETENTION.weekly} settimanali (della
            domenica) e le ultime {BACKUP_RETENTION.manual} manuali. I file del Drive sono già su
            Nextcloud e non servono qui.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <QueryState query={backups} label="i backup">
            {(data) => (
              <>
                {!data.configured && (
                  <Alert variant="destructive">
                    <AlertTriangle aria-hidden />
                    <AlertTitle>Nextcloud non è configurato</AlertTitle>
                    <AlertDescription>
                      Senza Nextcloud i backup non hanno dove andare: imposta NEXTCLOUD_URL,
                      NEXTCLOUD_USER e NEXTCLOUD_APP_PASSWORD nel file .env.
                    </AlertDescription>
                  </Alert>
                )}
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <p className="text-sm text-muted-foreground">
                    Cartella <code className="rounded bg-muted px-1">{data.folder}</code> · prossimo
                    backup automatico {formatDateTime(data.nextRunAt)}
                  </p>
                  <Button onClick={start} disabled={!data.configured || run.isPending}>
                    {run.isPending ? <QGSaving /> : <Play aria-hidden />}
                    {run.isPending ? 'Backup in corso…' : 'Esegui un backup ora'}
                  </Button>
                </div>
                {data.backups.length === 0 ? (
                  <div className="flex flex-col items-center gap-3 rounded-lg border border-dashed px-4 py-6 text-center text-sm text-muted-foreground">
                    <QGAnimatedMark variant="idle" size={36} />
                    <p>Ancora nessun backup.</p>
                  </div>
                ) : (
                  <ul className="divide-y rounded-lg border" aria-label="Backup recenti">
                    {data.backups.map((backup) => (
                      <BackupRow key={backup.id} backup={backup} folder={data.folder} />
                    ))}
                  </ul>
                )}
              </>
            )}
          </QueryState>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Come ripristinare</CardTitle>
          <CardDescription>
            Il ripristino sostituisce tutto il database con quello del backup: quello che hai
            scritto dopo va perso. Il database attuale resta conservato a parte, nella cartella dei
            dati, così puoi tornare indietro.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-3 text-sm">
          <ol className="list-decimal space-y-3 pl-5">
            <li>
              Sul server, nella cartella di QG, ferma l’app:
              <Command>docker compose stop qg</Command>
            </li>
            <li>
              Guarda i backup disponibili su Nextcloud:
              <Command>docker compose run --rm qg node dist/cli.js restore --elenco</Command>
            </li>
            <li>
              Ripristina l’ultimo (oppure aggiungi il nome di un file dopo{' '}
              <code className="rounded bg-muted px-1">--nextcloud</code>):
              <Command>
                docker compose run --rm qg node dist/cli.js restore --nextcloud --conferma
              </Command>
              Se Nextcloud non risponde, <code className="rounded bg-muted px-1">--locale</code> usa
              l’ultima copia rimasta nella cartella dei dati.
            </li>
            <li>
              Riavvia l’app:
              <Command>docker compose start qg</Command>
            </li>
          </ol>
        </CardContent>
      </Card>
    </div>
  );
}

function Command({ children }: { children: React.ReactNode }) {
  return (
    <pre className="mt-1.5 overflow-x-auto rounded-md bg-muted px-3 py-2 font-mono text-xs">
      {children}
    </pre>
  );
}

function BackupRow({ backup, folder }: { backup: Backup; folder: string }) {
  return (
    <li className="flex flex-wrap items-center gap-3 px-3 py-2.5 text-sm">
      {backup.status === 'ok' ? (
        <CheckCircle2 className="size-4 shrink-0 text-success" aria-label="Riuscito" />
      ) : backup.status === 'running' ? (
        <QGAnimatedMark variant="loader" size={16} className="shrink-0" label="In corso" />
      ) : (
        <AlertTriangle className="size-4 shrink-0 text-destructive" aria-label="Non riuscito" />
      )}
      <div className="min-w-0 flex-1">
        <p className="flex flex-wrap items-center gap-2">
          <span>{formatDateTime(backup.startedAt)}</span>
          <Badge variant="secondary">{BACKUP_KIND_LABELS[backup.kind]}</Badge>
          {backup.sizeBytes !== null && (
            <span className="text-muted-foreground">{formatBytes(backup.sizeBytes)}</span>
          )}
        </p>
        {backup.error && <p className="text-destructive">{backup.error}</p>}
      </div>
      {backup.status === 'ok' && backup.fileName && (
        <Button variant="ghost" size="icon" asChild>
          <a
            href={fileUrl(`${folder}/${backup.fileName}`)}
            download={backup.fileName}
            aria-label={`Scarica ${backup.fileName}`}
          >
            <Download aria-hidden />
          </a>
        </Button>
      )}
    </li>
  );
}
