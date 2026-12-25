import { useId, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Checkbox } from '@/components/ui/checkbox';
import { Label } from '@/components/ui/label';
import { setPrivacyHidden, setShakeEnabled, setStartHidden, usePrivacy } from '@/lib/privacy';
import { requestMotionPermission, shakeSupport, useMotionStatus } from '@/lib/shake';

export function PrivacyPage() {
  const id = useId();
  const { hidden, shake, startHidden } = usePrivacy();
  return (
    <div className="space-y-6">
      <Card>
        <CardHeader>
          <CardTitle>Modalità privacy</CardTitle>
          <CardDescription>
            Nasconde soldi e ore di lavoro su questo dispositivo. La attivi anche con l&apos;occhio
            in alto o toccando lo schermo con due dita.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          <div className="flex items-center gap-2">
            <Checkbox
              id={`${id}-hidden`}
              checked={hidden}
              onCheckedChange={(checked) => setPrivacyHidden(checked === true)}
            />
            <Label htmlFor={`${id}-hidden`} className="font-normal">
              Nascondi i dati sensibili
            </Label>
          </div>
          <div className="flex items-center gap-2">
            <Checkbox
              id={`${id}-start`}
              checked={startHidden}
              onCheckedChange={(checked) => setStartHidden(checked === true)}
            />
            <Label htmlFor={`${id}-start`} className="font-normal">
              Riparti sempre nascosto
            </Label>
          </div>
        </CardContent>
      </Card>
      <ShakeCard enabled={shake} />
    </div>
  );
}

function ShakeCard({ enabled }: { enabled: boolean }) {
  const id = useId();
  const support = shakeSupport();
  const status = useMotionStatus();
  const [asking, setAsking] = useState(false);
  const usable = support === 'available' || support === 'needs-permission';
  // iOS forgets the permission when the app is closed; it is asked again only from this button.
  const paused = enabled && support === 'needs-permission' && status === 'unknown';

  const onChange = (checked: boolean) => {
    if (!checked) {
      setShakeEnabled(false);
      return;
    }
    // iOS: the question must come from this tap, so it is asked here and not later.
    setAsking(true);
    void requestMotionPermission().then((answer) => {
      setAsking(false);
      if (answer === 'granted') setShakeEnabled(true);
    });
  };

  return (
    <Card>
      <CardHeader>
        <CardTitle>Scuoti per nascondere</CardTitle>
        <CardDescription>Funziona da qualsiasi pagina.</CardDescription>
      </CardHeader>
      <CardContent className="space-y-3">
        <div className="flex items-center gap-2">
          <Checkbox
            id={`${id}-shake`}
            checked={enabled && usable}
            disabled={!usable || asking}
            onCheckedChange={(checked) => onChange(checked === true)}
          />
          <Label htmlFor={`${id}-shake`} className="font-normal">
            Scuoti per nascondere
          </Label>
        </div>
        <p className="text-sm text-muted-foreground" aria-live="polite">
          {describe(support, status, enabled)}
        </p>
        {paused && (
          <Button
            variant="outline"
            disabled={asking}
            onClick={() => {
              onChange(true);
            }}
          >
            Riattiva
          </Button>
        )}
      </CardContent>
    </Card>
  );
}

function describe(
  support: ReturnType<typeof shakeSupport>,
  status: ReturnType<typeof useMotionStatus>,
  enabled: boolean,
): string {
  if (support === 'unsupported') {
    return 'Questo browser non dà accesso al sensore di movimento: lo scuotimento non è disponibile.';
  }
  if (support === 'insecure') {
    return 'Il sensore di movimento funziona solo con una connessione HTTPS: apri QG dal suo indirizzo https.';
  }
  if (status === 'denied') {
    return 'Il permesso per il sensore di movimento è stato negato. Su iPhone: chiudi e riapri QG, poi riattiva l’interruttore e scegli «Consenti».';
  }
  if (!enabled) {
    return support === 'needs-permission'
      ? 'Attivandolo, il telefono chiederà il permesso di usare il sensore di movimento.'
      : 'Disattivato.';
  }
  if (status === 'receiving') return 'Attivo: il sensore di movimento risponde.';
  if (support === 'needs-permission') {
    return status === 'unknown'
      ? 'In pausa: iPhone dimentica il permesso ogni volta che chiudi QG. Riattivalo, oppure tocca lo schermo con due dita: non serve alcun permesso.'
      : 'Attivo finché non chiudi QG.';
  }
  return 'Attivo. Se scuotendo non succede nulla, questo dispositivo non ha un sensore di movimento.';
}
