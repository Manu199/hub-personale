import { Loader2, ShieldCheck, ShieldOff } from 'lucide-react';
import { useState } from 'react';
import { toast } from 'sonner';
import type { SecurityStatus, TotpSetupResponse } from '@qg/shared';
import { Field } from '@/components/field';
import { FormError } from '@/components/form-error';
import { PasswordInput } from '@/components/password-input';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { formatDateTime } from '@/lib/format';
import {
  useRegenerateRecoveryCodes,
  useTotpDisable,
  useTotpEnable,
  useTotpSetup,
} from '@/features/auth/api';
import { RecoveryCodesView } from './recovery-codes-view';

type DialogKind = 'enable' | 'regenerate' | 'disable' | null;

export function TwoFactorCard({ status }: { status: SecurityStatus }) {
  const [dialog, setDialog] = useState<DialogKind>(null);
  const lowCodes = status.totpEnabled && status.recoveryCodesLeft <= 3;

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex flex-wrap items-center gap-2">
          {status.totpEnabled ? (
            <ShieldCheck className="size-4" aria-hidden />
          ) : (
            <ShieldOff className="size-4" aria-hidden />
          )}
          Verifica in due passaggi
          <Badge variant={status.totpEnabled ? 'secondary' : 'outline'}>
            {status.totpEnabled ? 'Attiva' : 'Non attiva'}
          </Badge>
        </CardTitle>
        <CardDescription>
          {status.totpEnabled
            ? `Attiva dal ${formatDateTime(status.totpEnabledAt ?? '')}. Al login serve anche il codice dell’app di autenticazione.`
            : 'Oltre alla password, all’accesso servirà il codice a 6 cifre di un’app come Aegis, 2FAS, Bitwarden o Google Authenticator.'}
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        {status.totpEnabled && (
          <p
            className={
              lowCodes ? 'text-sm font-medium text-amber-600' : 'text-sm text-muted-foreground'
            }
          >
            Codici di recupero rimasti: {status.recoveryCodesLeft} su 10.
            {lowCodes && ' Generane di nuovi prima di restare senza.'}
          </p>
        )}
        <div className="flex flex-wrap gap-2">
          {status.totpEnabled ? (
            <>
              <Button variant="outline" onClick={() => setDialog('regenerate')}>
                Nuovi codici di recupero
              </Button>
              <Button variant="destructive" onClick={() => setDialog('disable')}>
                Disattiva
              </Button>
            </>
          ) : (
            <Button onClick={() => setDialog('enable')}>Attiva</Button>
          )}
        </div>
      </CardContent>

      <Dialog open={dialog !== null} onOpenChange={(open) => !open && setDialog(null)}>
        <DialogContent className="max-h-[90dvh] overflow-y-auto">
          {dialog === 'enable' && <EnableFlow onClose={() => setDialog(null)} />}
          {dialog === 'regenerate' && <RegenerateFlow onClose={() => setDialog(null)} />}
          {dialog === 'disable' && <DisableFlow onClose={() => setDialog(null)} />}
        </DialogContent>
      </Dialog>
    </Card>
  );
}

/** Step 1: password → step 2: scan QR + confirm code → step 3: recovery codes. */
function EnableFlow({ onClose }: { onClose: () => void }) {
  const setup = useTotpSetup();
  const enable = useTotpEnable();
  const [password, setPassword] = useState('');
  const [code, setCode] = useState('');
  const [pending, setPending] = useState<TotpSetupResponse | null>(null);
  const [codes, setCodes] = useState<string[] | null>(null);

  if (codes) {
    return (
      <>
        <DialogHeader>
          <DialogTitle>Verifica in due passaggi attiva</DialogTitle>
          <DialogDescription>Ultimo passo: salva i codici di recupero.</DialogDescription>
        </DialogHeader>
        <RecoveryCodesView
          codes={codes}
          onDone={() => {
            toast.success('Verifica in due passaggi attivata.');
            onClose();
          }}
        />
      </>
    );
  }

  if (pending) {
    return (
      <>
        <DialogHeader>
          <DialogTitle>Collega l&apos;app di autenticazione</DialogTitle>
          <DialogDescription>
            Inquadra il codice QR con l&apos;app, poi scrivi il codice a 6 cifre che ti mostra.
          </DialogDescription>
        </DialogHeader>
        <form
          className="space-y-4"
          onSubmit={(event) => {
            event.preventDefault();
            enable.mutate(
              { code },
              {
                onSuccess: (result) => {
                  setCodes(result.codes);
                },
              },
            );
          }}
        >
          <img
            src={pending.qrCode}
            alt="Codice QR da inquadrare con l'app di autenticazione"
            className="mx-auto size-48 rounded-lg bg-white p-2"
          />
          <details className="text-sm">
            <summary className="cursor-pointer text-muted-foreground">
              Non riesci a inquadrarlo? Inserisci la chiave a mano
            </summary>
            <p className="mt-2 rounded-md bg-muted p-2 font-mono text-xs break-all select-all">
              {pending.secret}
            </p>
          </details>
          <Field id="totp-first-code" label="Codice a 6 cifre">
            <Input
              id="totp-first-code"
              value={code}
              onChange={(event) => setCode(event.target.value.replace(/\D/g, '').slice(0, 6))}
              inputMode="numeric"
              autoComplete="one-time-code"
              className="w-32 font-mono tracking-widest"
            />
          </Field>
          <FormError error={enable.error} />
          <Button type="submit" className="w-full" disabled={code.length !== 6 || enable.isPending}>
            {enable.isPending && <Loader2 className="animate-spin" aria-hidden />}
            Conferma e attiva
          </Button>
        </form>
      </>
    );
  }

  return (
    <>
      <DialogHeader>
        <DialogTitle>Attiva la verifica in due passaggi</DialogTitle>
        <DialogDescription>Per sicurezza, conferma prima la tua password.</DialogDescription>
      </DialogHeader>
      <form
        className="space-y-4"
        onSubmit={(event) => {
          event.preventDefault();
          setup.mutate(password, { onSuccess: setPending });
        }}
      >
        <Field id="totp-password" label="Password attuale">
          <PasswordInput
            id="totp-password"
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            autoComplete="current-password"
          />
        </Field>
        <FormError error={setup.error} />
        <Button type="submit" className="w-full" disabled={password === '' || setup.isPending}>
          {setup.isPending && <Loader2 className="animate-spin" aria-hidden />}
          Continua
        </Button>
      </form>
    </>
  );
}

/** Password + current code form shared by "regenerate codes" and "disable". */
function ConfirmBothFactors({
  submitLabel,
  destructive,
  isPending,
  error,
  onSubmit,
}: {
  submitLabel: string;
  destructive?: boolean;
  isPending: boolean;
  error: unknown;
  onSubmit: (values: { currentPassword: string; code: string }) => void;
}) {
  const [currentPassword, setCurrentPassword] = useState('');
  const [code, setCode] = useState('');
  return (
    <form
      className="space-y-4"
      onSubmit={(event) => {
        event.preventDefault();
        onSubmit({ currentPassword, code });
      }}
    >
      <Field id="confirm-password-2fa" label="Password attuale">
        <PasswordInput
          id="confirm-password-2fa"
          value={currentPassword}
          onChange={(event) => setCurrentPassword(event.target.value)}
          autoComplete="current-password"
        />
      </Field>
      <Field id="confirm-code-2fa" label="Codice dell'app di autenticazione">
        <Input
          id="confirm-code-2fa"
          value={code}
          onChange={(event) => setCode(event.target.value.replace(/\D/g, '').slice(0, 6))}
          inputMode="numeric"
          autoComplete="one-time-code"
          className="w-32 font-mono tracking-widest"
        />
      </Field>
      <FormError error={error} />
      <Button
        type="submit"
        variant={destructive ? 'destructive' : 'default'}
        className="w-full"
        disabled={currentPassword === '' || code.length !== 6 || isPending}
      >
        {isPending && <Loader2 className="animate-spin" aria-hidden />}
        {submitLabel}
      </Button>
    </form>
  );
}

function RegenerateFlow({ onClose }: { onClose: () => void }) {
  const regenerate = useRegenerateRecoveryCodes();
  const [codes, setCodes] = useState<string[] | null>(null);
  return (
    <>
      <DialogHeader>
        <DialogTitle>Nuovi codici di recupero</DialogTitle>
        <DialogDescription>
          {codes
            ? 'I codici precedenti non valgono più.'
            : 'I codici attuali smetteranno di funzionare. Conferma con password e codice.'}
        </DialogDescription>
      </DialogHeader>
      {codes ? (
        <RecoveryCodesView codes={codes} onDone={onClose} />
      ) : (
        <ConfirmBothFactors
          submitLabel="Genera nuovi codici"
          isPending={regenerate.isPending}
          error={regenerate.error}
          onSubmit={(values) => {
            regenerate.mutate(values, {
              onSuccess: (result) => {
                setCodes(result.codes);
              },
            });
          }}
        />
      )}
    </>
  );
}

function DisableFlow({ onClose }: { onClose: () => void }) {
  const disable = useTotpDisable();
  return (
    <>
      <DialogHeader>
        <DialogTitle>Disattivare la verifica in due passaggi?</DialogTitle>
        <DialogDescription>
          Basterà di nuovo la sola password per entrare. Se il sito è raggiungibile da internet è
          sconsigliato.
        </DialogDescription>
      </DialogHeader>
      <ConfirmBothFactors
        submitLabel="Disattiva"
        destructive
        isPending={disable.isPending}
        error={disable.error}
        onSubmit={(values) => {
          disable.mutate(values, {
            onSuccess: () => {
              toast.success('Verifica in due passaggi disattivata.');
              onClose();
            },
          });
        }}
      />
    </>
  );
}
