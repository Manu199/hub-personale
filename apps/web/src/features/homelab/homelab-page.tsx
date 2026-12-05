import {
  ArrowDown,
  ArrowUp,
  Box,
  Cpu,
  ExternalLink,
  Loader2,
  Monitor,
  MoreHorizontal,
  Pencil,
  Plus,
  RefreshCw,
  Server,
  Trash2,
} from 'lucide-react';
import { useId, useState } from 'react';
import { useSearchParams } from 'react-router';
import { toast } from 'sonner';
import {
  SERVICE_HISTORY_HOURS,
  SERVICE_NAME_MAX,
  type ProxmoxStatus,
  type Service,
} from '@qg/shared';
import { Field } from '@/components/field';
import { FormError } from '@/components/form-error';
import { QueryState } from '@/components/query-state';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Checkbox } from '@/components/ui/checkbox';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { ApiError, errorMessage } from '@/lib/api';
import { formatBytes, formatDuration, formatRelative } from '@/lib/format';
import { cn } from '@/lib/utils';
import {
  useCheckService,
  useDeleteService,
  useHomelab,
  useReorderServices,
  useSaveService,
} from './api';

const STATUS_TEXT: Record<Service['status'], string> = {
  up: 'Online',
  down: 'Non risponde',
  unknown: 'In verifica',
};

export function HomelabPage() {
  const homelab = useHomelab();
  const [searchParams, setSearchParams] = useSearchParams();
  const [editing, setEditing] = useState<Service | null>(null);
  const [dialogOpen, setDialogOpen] = useState(searchParams.get('nuovo') === '1');

  const openEditor = (service: Service | null) => {
    setEditing(service);
    setDialogOpen(true);
  };

  return (
    <div className="space-y-6">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div className="space-y-1">
          <h1 className="text-2xl font-semibold tracking-tight">Homelab</h1>
          <p className="text-sm text-muted-foreground">
            Ogni minuto controllo che i servizi rispondano; se uno cade ti arriva una notifica.
          </p>
        </div>
        <Button onClick={() => openEditor(null)}>
          <Plus aria-hidden />
          Aggiungi servizio
        </Button>
      </header>

      <QueryState query={homelab} label="lo stato dell’homelab">
        {(data) => (
          <>
            <ProxmoxCard status={data.proxmox} />
            <section className="space-y-3" aria-labelledby="services-title">
              <h2 id="services-title" className="text-lg font-medium">
                Servizi
              </h2>
              {data.services.length === 0 ? (
                <div className="flex flex-col items-center gap-3 rounded-xl border border-dashed px-4 py-10 text-center text-sm text-muted-foreground">
                  <Server className="size-6" aria-hidden />
                  <p>
                    Nessun servizio. Aggiungi Nextcloud, Immich, Nginx Proxy Manager… con il loro
                    indirizzo nella rete di casa.
                  </p>
                  <Button variant="outline" onClick={() => openEditor(null)}>
                    <Plus aria-hidden />
                    Aggiungi il primo
                  </Button>
                </div>
              ) : (
                <ul className="space-y-3" aria-label="Servizi">
                  {data.services.map((service, index) => (
                    <ServiceCard
                      key={service.id}
                      service={service}
                      services={data.services}
                      index={index}
                      onEdit={() => openEditor(service)}
                    />
                  ))}
                </ul>
              )}
            </section>
          </>
        )}
      </QueryState>

      <Dialog
        open={dialogOpen}
        onOpenChange={(open) => {
          setDialogOpen(open);
          if (!open && searchParams.has('nuovo')) setSearchParams({}, { replace: true });
        }}
      >
        <DialogContent>
          {dialogOpen && (
            <ServiceForm
              key={editing?.id ?? 'new'}
              service={editing}
              onDone={() => {
                setDialogOpen(false);
                if (searchParams.has('nuovo')) setSearchParams({}, { replace: true });
              }}
            />
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}

// --- Proxmox ---------------------------------------------------------------------------------

function Meter({ label, value, detail }: { label: string; value: number; detail: string }) {
  const percent = Math.max(0, Math.min(100, Math.round(value * 100)));
  return (
    <div className="space-y-1">
      <div className="flex justify-between gap-2 text-sm">
        <span>{label}</span>
        <span className="text-muted-foreground tabular-nums">{detail}</span>
      </div>
      <div
        role="meter"
        aria-label={label}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={percent}
        aria-valuetext={`${String(percent)}%, ${detail}`}
        className="h-2 rounded-full bg-muted"
      >
        <div
          className={cn(
            'h-2 rounded-full',
            percent >= 90 ? 'bg-destructive' : percent >= 75 ? 'bg-amber-500' : 'bg-primary/70',
          )}
          style={{ width: `${String(percent)}%` }}
        />
      </div>
    </div>
  );
}

function ProxmoxCard({ status }: { status: ProxmoxStatus }) {
  if (!status.configured) {
    return (
      <Alert>
        <Cpu aria-hidden />
        <AlertTitle>Proxmox non collegato</AlertTitle>
        <AlertDescription>
          <p>
            Per vedere CPU, memoria e container del nodo crea in Proxmox un token API in sola
            lettura (ruolo PVEAuditor) e imposta PROXMOX_URL, PROXMOX_TOKEN_ID, PROXMOX_TOKEN_SECRET
            e PROXMOX_TLS_FINGERPRINT nel file .env. I passaggi sono nel README.
          </p>
        </AlertDescription>
      </Alert>
    );
  }
  if (status.error !== null || status.node === null) {
    return (
      <Alert variant="destructive">
        <Cpu aria-hidden />
        <AlertTitle>Proxmox non leggibile</AlertTitle>
        <AlertDescription>
          <p>{status.error ?? 'Nessun dato dal nodo.'}</p>
        </AlertDescription>
      </Alert>
    );
  }
  const { node, guests } = status;
  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex flex-wrap items-center gap-2 text-base">
          <Cpu className="size-4" aria-hidden />
          <h2>Nodo {node.name}</h2>
          <span className="text-xs font-normal text-muted-foreground">
            acceso da {formatDuration(node.uptimeS)}
            {node.version ? ` · ${node.version.split('/').slice(0, 2).join(' ')}` : ''}
          </span>
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-5">
        <div className="grid gap-4 sm:grid-cols-3">
          <Meter
            label="CPU"
            value={node.cpu}
            detail={`${String(Math.round(node.cpu * 100))}% di ${String(node.cpus)} core · carico ${node.loadAverage
              .map((load) => load.toLocaleString('it-IT', { maximumFractionDigits: 2 }))
              .join(' ')}`}
          />
          <Meter
            label="Memoria"
            value={node.memTotal === 0 ? 0 : node.memUsed / node.memTotal}
            detail={`${formatBytes(node.memUsed)} di ${formatBytes(node.memTotal)}`}
          />
          <Meter
            label="Disco di sistema"
            value={node.diskTotal === 0 ? 0 : node.diskUsed / node.diskTotal}
            detail={`${formatBytes(node.diskUsed)} di ${formatBytes(node.diskTotal)}`}
          />
        </div>
        {guests.length > 0 && (
          <div className="space-y-2">
            <h3 className="text-sm font-medium">Container e macchine virtuali</h3>
            <ul className="divide-y rounded-lg border" aria-label="Container e macchine virtuali">
              {guests.map((guest) => {
                const running = guest.status === 'running';
                return (
                  <li
                    key={guest.vmid}
                    className="flex flex-wrap items-center gap-x-3 gap-y-1 px-3 py-2 text-sm"
                  >
                    {guest.type === 'lxc' ? (
                      <Box className="size-4 text-muted-foreground" aria-label="Container" />
                    ) : (
                      <Monitor
                        className="size-4 text-muted-foreground"
                        aria-label="Macchina virtuale"
                      />
                    )}
                    <span className="min-w-0 flex-1 truncate">
                      <span className="text-muted-foreground tabular-nums">{guest.vmid}</span>{' '}
                      {guest.name}
                    </span>
                    <span
                      className={cn(
                        'rounded-full px-2 py-0.5 text-xs',
                        running
                          ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300'
                          : 'bg-muted text-muted-foreground',
                      )}
                    >
                      {running ? 'acceso' : guest.status === 'stopped' ? 'spento' : guest.status}
                    </span>
                    {running && (
                      <span className="w-full text-xs text-muted-foreground tabular-nums sm:w-auto">
                        CPU {Math.round(guest.cpu * 100)}% · RAM {formatBytes(guest.memUsed)} di{' '}
                        {formatBytes(guest.memTotal)} · da {formatDuration(guest.uptimeS)}
                      </span>
                    )}
                  </li>
                );
              })}
            </ul>
          </div>
        )}
      </CardContent>
    </Card>
  );
}

// --- Services --------------------------------------------------------------------------------

function StatusDot({ status }: { status: Service['status'] }) {
  return (
    <span
      className={cn(
        'inline-block size-2.5 shrink-0 rounded-full',
        status === 'up' && 'bg-emerald-500',
        status === 'down' && 'bg-destructive',
        status === 'unknown' && 'bg-muted-foreground/50',
      )}
      aria-hidden
    />
  );
}

function HistoryStrip({ history }: { history: (number | null)[] }) {
  const slotHours = SERVICE_HISTORY_HOURS / history.length;
  return (
    <ol
      className="flex h-6 items-stretch gap-px"
      aria-label={`Ultime ${String(SERVICE_HISTORY_HOURS)} ore`}
    >
      {history.map((value, index) => {
        const hoursAgo = (history.length - index) * slotHours;
        const label =
          value === null
            ? 'nessun controllo'
            : value === 1
              ? 'sempre online'
              : value === 0
                ? 'sempre offline'
                : `online ${String(Math.round(value * 100))}% del tempo`;
        return (
          <li
            key={index}
            title={`${String(hoursAgo)} h fa: ${label}`}
            className={cn(
              'flex-1 rounded-[2px]',
              value === null && 'bg-muted',
              value === 1 && 'bg-emerald-500/80',
              value !== null && value < 1 && value >= 0.9 && 'bg-amber-400',
              value !== null && value < 0.9 && 'bg-destructive/80',
            )}
          >
            <span className="sr-only">
              {hoursAgo} ore fa: {label}
            </span>
          </li>
        );
      })}
    </ol>
  );
}

function ServiceCard({
  service,
  services,
  index,
  onEdit,
}: {
  service: Service;
  services: Service[];
  index: number;
  onEdit: () => void;
}) {
  const check = useCheckService();
  const reorder = useReorderServices();
  const remove = useDeleteService();
  const [confirming, setConfirming] = useState(false);

  const move = (delta: number) => {
    const ids = services.map((item) => item.id);
    const [moved] = ids.splice(index, 1);
    if (moved === undefined) return;
    ids.splice(index + delta, 0, moved);
    reorder.mutate(ids, { onError: (error) => toast.error(errorMessage(error)) });
  };

  return (
    <li>
      <Card className="gap-3 p-4">
        <div className="flex items-start gap-3">
          <div className="min-w-0 flex-1">
            <h3 className="flex items-center gap-2 font-medium">
              <StatusDot status={service.status} />
              {service.openUrl === null ? (
                <span className="truncate">{service.name}</span>
              ) : (
                <a
                  href={service.openUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex min-w-0 items-center gap-1 rounded-sm hover:underline focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
                >
                  <span className="truncate">{service.name}</span>
                  <ExternalLink className="size-3.5 shrink-0 text-muted-foreground" aria-hidden />
                  <span className="sr-only">(apri in una nuova scheda)</span>
                </a>
              )}
            </h3>
            <p className="truncate text-xs text-muted-foreground">{service.url}</p>
          </div>
          <div className="text-right text-sm">
            <p
              className={cn(
                'font-medium',
                service.status === 'down' && 'text-destructive',
                service.status === 'up' && 'text-emerald-700 dark:text-emerald-400',
              )}
            >
              {STATUS_TEXT[service.status]}
            </p>
            <p className="text-xs text-muted-foreground tabular-nums">
              {service.latencyMs !== null && service.status === 'up'
                ? `${String(service.latencyMs)} ms`
                : ''}
              {service.uptime24h !== null &&
                `${service.latencyMs !== null && service.status === 'up' ? ' · ' : ''}${service.uptime24h.toLocaleString('it-IT')}% in 24 h`}
            </p>
          </div>
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button variant="ghost" size="icon" aria-label={`Azioni per ${service.name}`}>
                <MoreHorizontal aria-hidden />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              <DropdownMenuItem
                onSelect={() =>
                  check.mutate(service.id, {
                    onSuccess: (result) =>
                      result.status === 'up'
                        ? toast.success(`${result.name} risponde.`)
                        : toast.error(`${result.name}: ${result.lastError ?? 'nessuna risposta'}.`),
                    onError: (error) => toast.error(errorMessage(error)),
                  })
                }
              >
                <RefreshCw aria-hidden />
                Controlla adesso
              </DropdownMenuItem>
              <DropdownMenuItem onSelect={onEdit}>
                <Pencil aria-hidden />
                Modifica
              </DropdownMenuItem>
              <DropdownMenuItem disabled={index === 0} onSelect={() => move(-1)}>
                <ArrowUp aria-hidden />
                Sposta su
              </DropdownMenuItem>
              <DropdownMenuItem disabled={index === services.length - 1} onSelect={() => move(1)}>
                <ArrowDown aria-hidden />
                Sposta giù
              </DropdownMenuItem>
              <DropdownMenuSeparator />
              <DropdownMenuItem variant="destructive" onSelect={() => setConfirming(true)}>
                <Trash2 aria-hidden />
                Elimina
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
        <HistoryStrip history={service.history} />
        <p className="text-xs text-muted-foreground" aria-live="polite">
          {check.isPending ? (
            <span className="inline-flex items-center gap-1">
              <Loader2 className="size-3 animate-spin" aria-hidden />
              Controllo in corso…
            </span>
          ) : (
            <>
              {service.lastCheckedAt
                ? `Ultimo controllo ${formatRelative(service.lastCheckedAt)}`
                : 'Mai controllato'}
              {service.lastChangeAt &&
                ` · ${service.status === 'down' ? 'giù' : 'su'} da ${formatRelative(service.lastChangeAt)}`}
              {service.lastError && service.status !== 'up' && ` · ${service.lastError}`}
            </>
          )}
        </p>
      </Card>

      <AlertDialog open={confirming} onOpenChange={setConfirming}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Eliminare «{service.name}»?</AlertDialogTitle>
            <AlertDialogDescription>
              Smetto di controllarlo e cancello la sua cronologia. Il servizio vero non viene
              toccato.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Annulla</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => {
                remove
                  .mutateAsync(service.id)
                  .then(() => toast.success('Servizio eliminato.'))
                  .catch((error: unknown) => toast.error(errorMessage(error)));
              }}
            >
              Elimina
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </li>
  );
}

function ServiceForm({ service, onDone }: { service: Service | null; onDone: () => void }) {
  const id = useId();
  const [name, setName] = useState(service?.name ?? '');
  const [url, setUrl] = useState(service?.url ?? '');
  const [openUrl, setOpenUrl] = useState(service?.openUrl ?? '');
  const [skipTlsVerify, setSkipTlsVerify] = useState(service?.skipTlsVerify ?? false);
  const [notify, setNotify] = useState(service?.notify ?? true);
  const save = useSaveService();
  const issues = save.error instanceof ApiError ? save.error.issues : [];
  const issue = (field: string) => issues.find((item) => item.path.startsWith(field))?.message;
  const isHttps = url.trim().toLowerCase().startsWith('https:');

  const submit = (event: React.SyntheticEvent) => {
    event.preventDefault();
    save.mutate(
      {
        id: service?.id ?? null,
        input: {
          name,
          url: url.trim(),
          openUrl: openUrl.trim(),
          skipTlsVerify: isHttps && skipTlsVerify,
          notify,
        },
      },
      {
        onSuccess: (result) => {
          toast.success(
            result.status === 'up'
              ? `${result.name} aggiunto: risponde.`
              : `${result.name} salvato. Primo controllo: ${result.lastError ?? 'nessuna risposta'}.`,
          );
          onDone();
        },
      },
    );
  };

  return (
    <form onSubmit={submit} className="space-y-4" noValidate>
      <DialogHeader>
        <DialogTitle>{service ? 'Modifica servizio' : 'Nuovo servizio'}</DialogTitle>
        <DialogDescription>
          Un indirizzo http(s) è online se risponde (anche con una pagina di login); per altro usa
          tcp://host:porta, per esempio tcp://192.168.1.10:22.
        </DialogDescription>
      </DialogHeader>
      <Field id={`${id}-name`} label="Nome" error={issue('name')}>
        <Input
          id={`${id}-name`}
          value={name}
          maxLength={SERVICE_NAME_MAX}
          placeholder="Nextcloud"
          onChange={(event) => setName(event.target.value)}
          required
        />
      </Field>
      <Field id={`${id}-url`} label="Indirizzo" error={issue('url')}>
        <Input
          id={`${id}-url`}
          value={url}
          inputMode="url"
          placeholder="http://192.168.1.50:8080"
          onChange={(event) => setUrl(event.target.value)}
          required
        />
      </Field>
      <Field
        id={`${id}-open`}
        label="Indirizzo da aprire (facoltativo)"
        hint="Il link nella Home, per esempio quello pubblico. Vuoto: nessun link."
        error={issue('openUrl')}
      >
        <Input
          id={`${id}-open`}
          value={openUrl}
          inputMode="url"
          placeholder="https://musica.example.org"
          onChange={(event) => setOpenUrl(event.target.value)}
        />
      </Field>
      {isHttps && (
        <div className="flex items-start gap-2">
          <Checkbox
            id={`${id}-tls`}
            checked={skipTlsVerify}
            onCheckedChange={(checked) => setSkipTlsVerify(checked === true)}
          />
          <Label htmlFor={`${id}-tls`} className="leading-snug font-normal">
            Accetta certificati autofirmati (Proxmox, router…). Solo per questo controllo.
          </Label>
        </div>
      )}
      <div className="flex items-start gap-2">
        <Checkbox
          id={`${id}-notify`}
          checked={notify}
          onCheckedChange={(checked) => setNotify(checked === true)}
        />
        <Label htmlFor={`${id}-notify`} className="leading-snug font-normal">
          Avvisami quando non risponde e quando torna online
        </Label>
      </div>
      <FormError error={issues.length > 0 ? null : save.error} />
      <DialogFooter>
        <Button type="button" variant="outline" onClick={onDone}>
          Annulla
        </Button>
        <Button type="submit" disabled={save.isPending}>
          {save.isPending && <Loader2 className="animate-spin" aria-hidden />}
          {save.isPending ? 'Controllo…' : 'Salva'}
        </Button>
      </DialogFooter>
    </form>
  );
}
