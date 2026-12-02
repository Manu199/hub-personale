import { Bell, BellOff, Loader2, Send, ShieldAlert, Smartphone, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { toast } from 'sonner';
import type { NotificationSettings } from '@qg/shared';
import { Field } from '@/components/field';
import { FormError } from '@/components/form-error';
import { QueryState } from '@/components/query-state';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Checkbox } from '@/components/ui/checkbox';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { errorMessage } from '@/lib/api';
import { formatRelative } from '@/lib/format';
import {
  useNotificationSettings,
  usePushDevices,
  usePushState,
  useRemovePushDevice,
  useTestNotification,
  useTogglePush,
  useUpdateNotificationSettings,
  type PushState,
} from './notifications-api';

export function NotificationsPage() {
  const settings = useNotificationSettings();
  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <ThisDeviceCard />
      <TestCard />
      <QueryState query={settings} label="le impostazioni delle notifiche">
        {(data) => (
          <>
            <NtfyCard settings={data} />
            <AlertsCard settings={data} />
          </>
        )}
      </QueryState>
      <div className="lg:col-span-2">
        <DevicesCard />
      </div>
    </div>
  );
}

const STATE_TEXT: Record<PushState, string> = {
  on: 'Questo dispositivo riceve le notifiche dei promemoria e gli avvisi di sicurezza.',
  off: 'Le notifiche non sono attive su questo dispositivo.',
  denied:
    'Il browser blocca le notifiche di questo sito: riabilitale dalle impostazioni del sito nel browser, poi ricarica.',
  unsupported: 'Questo browser non supporta le notifiche push. Puoi usare ntfy.',
  'needs-install':
    'Su iPhone e iPad le notifiche funzionano solo dall’app installata: tocca Condividi → «Aggiungi alla schermata Home», apri QG da lì e torna qui.',
};

function ThisDeviceCard() {
  const state = usePushState();
  const toggle = useTogglePush();
  const current = state.data?.state;
  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <Smartphone className="size-4" aria-hidden />
          Questo dispositivo
        </CardTitle>
        <CardDescription>
          Notifiche push del browser (Web Push), senza servizi esterni da configurare.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-3">
        {state.isPending ? (
          <Loader2 className="size-4 animate-spin" aria-label="Verifica in corso" />
        ) : (
          <p className="text-sm">{current ? STATE_TEXT[current] : ''}</p>
        )}
        {(current === 'on' || current === 'off') && (
          <Button
            variant={current === 'on' ? 'outline' : 'default'}
            disabled={toggle.isPending}
            onClick={() =>
              toggle.mutate(current === 'off', {
                onSuccess: () =>
                  toast.success(
                    current === 'off' ? 'Notifiche attivate.' : 'Notifiche disattivate.',
                  ),
              })
            }
          >
            {toggle.isPending ? (
              <Loader2 className="animate-spin" aria-hidden />
            ) : current === 'on' ? (
              <BellOff aria-hidden />
            ) : (
              <Bell aria-hidden />
            )}
            {current === 'on' ? 'Disattiva su questo dispositivo' : 'Attiva le notifiche'}
          </Button>
        )}
        <FormError error={toggle.error} />
      </CardContent>
    </Card>
  );
}

function TestCard() {
  const test = useTestNotification();
  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <Send className="size-4" aria-hidden />
          Prova
        </CardTitle>
        <CardDescription>
          Manda subito una notifica a tutti i canali attivi, per controllare che arrivi.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-3">
        <Button
          variant="outline"
          disabled={test.isPending}
          onClick={() =>
            test.mutate(undefined, {
              onSuccess: (result) => {
                const parts: string[] = [];
                if (result.push.sent + result.push.failed > 0) {
                  parts.push(
                    `push: ${String(result.push.sent)} inviate, ${String(result.push.failed)} fallite`,
                  );
                }
                if (result.ntfy !== 'disabled')
                  parts.push(`ntfy: ${result.ntfy === 'sent' ? 'inviata' : 'fallita'}`);
                if (parts.length === 0) {
                  toast.warning('Nessun canale attivo: attiva le notifiche o configura ntfy.');
                } else if (result.error) {
                  toast.warning(`${parts.join(' · ')}. ${result.error}`);
                } else {
                  toast.success(`Inviata (${parts.join(' · ')}).`);
                }
              },
              onError: (error) => toast.error(errorMessage(error)),
            })
          }
        >
          {test.isPending ? <Loader2 className="animate-spin" aria-hidden /> : <Send aria-hidden />}
          Invia una notifica di prova
        </Button>
      </CardContent>
    </Card>
  );
}

function NtfyCard({ settings }: { settings: NotificationSettings }) {
  const update = useUpdateNotificationSettings();
  const [enabled, setEnabled] = useState(settings.ntfy.enabled);
  const [serverUrl, setServerUrl] = useState(settings.ntfy.serverUrl);
  const [topic, setTopic] = useState(settings.ntfy.topic);
  const [token, setToken] = useState('');
  const [removeToken, setRemoveToken] = useState(false);

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <Bell className="size-4" aria-hidden />
          ntfy
        </CardTitle>
        <CardDescription>
          In alternativa (o in aggiunta) alle notifiche del browser: un server ntfy, anche
          self-hosted, e la sua app sul telefono.
        </CardDescription>
      </CardHeader>
      <CardContent>
        <form
          className="space-y-4"
          onSubmit={(event) => {
            event.preventDefault();
            update.mutate(
              {
                ntfy: {
                  enabled,
                  serverUrl: serverUrl.trim(),
                  topic: topic.trim(),
                  ...(token.trim() !== ''
                    ? { token: token.trim() }
                    : removeToken
                      ? { token: null }
                      : {}),
                },
                alerts: settings.alerts,
              },
              {
                onSuccess: () => {
                  setToken('');
                  setRemoveToken(false);
                  toast.success('Impostazioni di ntfy salvate.');
                },
              },
            );
          }}
        >
          <div className="flex items-center gap-2">
            <Checkbox
              id="ntfy-enabled"
              checked={enabled}
              onCheckedChange={(checked) => setEnabled(checked === true)}
            />
            <Label htmlFor="ntfy-enabled" className="font-normal">
              Invia le notifiche anche a ntfy
            </Label>
          </div>
          <Field
            id="ntfy-server"
            label="Server"
            hint="Ad esempio https://ntfy.sh oppure il tuo server."
          >
            <Input
              id="ntfy-server"
              type="url"
              value={serverUrl}
              onChange={(event) => setServerUrl(event.target.value)}
              placeholder="https://ntfy.sh"
              required={enabled}
            />
          </Field>
          <Field
            id="ntfy-topic"
            label="Argomento"
            hint="Scegline uno lungo e difficile da indovinare se il server è pubblico."
          >
            <Input
              id="ntfy-topic"
              value={topic}
              onChange={(event) => setTopic(event.target.value)}
              pattern="[A-Za-z0-9_\-]{1,64}"
              required={enabled}
              autoComplete="off"
            />
          </Field>
          <Field
            id="ntfy-token"
            label="Token di accesso (facoltativo)"
            hint={
              settings.ntfy.hasToken
                ? 'Un token è salvato (cifrato). Scrivine uno nuovo per sostituirlo.'
                : 'Serve solo se l’argomento è protetto.'
            }
          >
            <Input
              id="ntfy-token"
              type="password"
              value={token}
              onChange={(event) => setToken(event.target.value)}
              placeholder={settings.ntfy.hasToken ? '••••••••' : ''}
              autoComplete="off"
            />
          </Field>
          {settings.ntfy.hasToken && (
            <div className="flex items-center gap-2">
              <Checkbox
                id="ntfy-remove-token"
                checked={removeToken}
                onCheckedChange={(checked) => setRemoveToken(checked === true)}
              />
              <Label htmlFor="ntfy-remove-token" className="font-normal">
                Rimuovi il token salvato
              </Label>
            </div>
          )}
          <FormError error={update.error} />
          <Button type="submit" disabled={update.isPending}>
            {update.isPending && <Loader2 className="animate-spin" aria-hidden />}
            Salva
          </Button>
        </form>
      </CardContent>
    </Card>
  );
}

function AlertsCard({ settings }: { settings: NotificationSettings }) {
  const update = useUpdateNotificationSettings();
  const save = (alerts: NotificationSettings['alerts']) =>
    update.mutate(
      {
        ntfy: {
          enabled: settings.ntfy.enabled,
          serverUrl: settings.ntfy.serverUrl,
          topic: settings.ntfy.topic,
        },
        alerts,
      },
      {
        onSuccess: () => toast.success('Avvisi aggiornati.'),
        onError: (error) => toast.error(errorMessage(error)),
      },
    );
  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <ShieldAlert className="size-4" aria-hidden />
          Avvisi di sicurezza
        </CardTitle>
        <CardDescription>Arrivano sugli stessi canali dei promemoria.</CardDescription>
      </CardHeader>
      <CardContent className="space-y-3">
        <div className="flex items-start gap-2">
          <Checkbox
            id="alert-new-device"
            checked={settings.alerts.newDevice}
            disabled={update.isPending}
            onCheckedChange={(checked) => save({ ...settings.alerts, newDevice: checked === true })}
          />
          <Label htmlFor="alert-new-device" className="leading-snug font-normal">
            Accesso da un browser mai visto prima
          </Label>
        </div>
        <div className="flex items-start gap-2">
          <Checkbox
            id="alert-brute-force"
            checked={settings.alerts.bruteForce}
            disabled={update.isPending}
            onCheckedChange={(checked) =>
              save({ ...settings.alerts, bruteForce: checked === true })
            }
          />
          <Label htmlFor="alert-brute-force" className="leading-snug font-normal">
            Molti accessi falliti in un’ora (possibile attacco)
          </Label>
        </div>
      </CardContent>
    </Card>
  );
}

function DevicesCard() {
  const state = usePushState();
  const devices = usePushDevices(state.data?.endpoint ?? null);
  const remove = useRemovePushDevice();
  const toggle = useTogglePush();
  return (
    <Card>
      <CardHeader>
        <CardTitle>Dispositivi con le notifiche attive</CardTitle>
        <CardDescription>
          Un dispositivo che non risponde più viene tolto da solo dopo alcuni tentativi.
        </CardDescription>
      </CardHeader>
      <CardContent>
        <QueryState query={devices} label="i dispositivi">
          {(list) =>
            list.length === 0 ? (
              <p className="text-sm text-muted-foreground">Nessun dispositivo.</p>
            ) : (
              <ul className="divide-y rounded-lg border">
                {list.map((device) => (
                  <li key={device.id} className="flex flex-wrap items-center gap-3 px-3 py-2">
                    <div className="min-w-0 flex-1">
                      <p className="flex items-center gap-2 text-sm font-medium">
                        {device.device}
                        {device.current && <Badge variant="secondary">questo dispositivo</Badge>}
                      </p>
                      <p className="text-xs text-muted-foreground">
                        {device.lastOkAt
                          ? `Ultima notifica consegnata ${formatRelative(device.lastOkAt)}`
                          : `Attivato ${formatRelative(device.createdAt)}`}
                        {device.failCount > 0 && ` · ${String(device.failCount)} invii falliti`}
                      </p>
                    </div>
                    <Button
                      variant="ghost"
                      size="icon"
                      className="text-destructive hover:text-destructive"
                      aria-label={`Togli ${device.device}`}
                      disabled={remove.isPending || toggle.isPending}
                      onClick={() => {
                        const callbacks = {
                          onSuccess: () => toast.success('Dispositivo tolto.'),
                          onError: (error: unknown) => toast.error(errorMessage(error)),
                        };
                        // This browser: also drop its own subscription, not just the server's copy.
                        if (device.current) toggle.mutate(false, callbacks);
                        else remove.mutate(device.id, callbacks);
                      }}
                    >
                      <Trash2 aria-hidden />
                    </Button>
                  </li>
                ))}
              </ul>
            )
          }
        </QueryState>
      </CardContent>
    </Card>
  );
}
