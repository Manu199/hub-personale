import { KeyRound, Loader2, Lock, LockOpen } from 'lucide-react';
import { useState } from 'react';
import { toast } from 'sonner';
import { VAULT_PASSPHRASE_MIN } from '@qg/shared';
import { Field } from '@/components/field';
import { FormError } from '@/components/form-error';
import { PasswordInput } from '@/components/password-input';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Skeleton } from '@/components/ui/skeleton';
import {
  useVaultChangePassphrase,
  useVaultLock,
  useVaultNewRecoveryKey,
  useVaultSetup,
  useVaultStatus,
  useVaultUnlock,
} from './api';

/** Setup, unlock, lock and passphrase management for private entries, in one dialog. */
export function VaultDialog({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const status = useVaultStatus();
  const close = () => onOpenChange(false);
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto">
        {status.isPending ? (
          <Skeleton className="h-40 w-full" />
        ) : !status.data?.configured ? (
          <SetupFlow onDone={close} />
        ) : status.data.unlocked ? (
          <UnlockedView onDone={close} />
        ) : (
          <UnlockForm onDone={close} />
        )}
      </DialogContent>
    </Dialog>
  );
}

function SetupFlow({ onDone }: { onDone: () => void }) {
  const setup = useVaultSetup();
  const [passphrase, setPassphrase] = useState('');
  const [confirm, setConfirm] = useState('');
  const [recoveryKey, setRecoveryKey] = useState<string | null>(null);
  const tooShort = passphrase.length > 0 && passphrase.length < VAULT_PASSPHRASE_MIN;
  const mismatch = confirm.length > 0 && confirm !== passphrase;

  if (recoveryKey) {
    return (
      <RecoveryKeyView recoveryKey={recoveryKey} onDone={onDone} title="Voci private attive" />
    );
  }
  return (
    <>
      <DialogHeader>
        <DialogTitle>Voci private</DialogTitle>
        <DialogDescription>
          Le voci con il lucchetto vengono cifrate con una passphrase solo tua, diversa dalla
          password di accesso: restano illeggibili nel database e nei backup. Senza passphrase né
          chiave di recupero non si possono più leggere.
        </DialogDescription>
      </DialogHeader>
      <form
        className="space-y-4"
        onSubmit={(event) => {
          event.preventDefault();
          setup.mutate(passphrase, { onSuccess: (result) => setRecoveryKey(result.recoveryKey) });
        }}
      >
        <Field
          id="vault-passphrase"
          label="Passphrase"
          hint={`Almeno ${String(VAULT_PASSPHRASE_MIN)} caratteri: una frase di più parole è l'ideale.`}
          error={tooShort ? `Almeno ${String(VAULT_PASSPHRASE_MIN)} caratteri.` : undefined}
        >
          <PasswordInput
            id="vault-passphrase"
            value={passphrase}
            onChange={(event) => setPassphrase(event.target.value)}
            autoComplete="new-password"
          />
        </Field>
        <Field
          id="vault-passphrase-confirm"
          label="Ripeti la passphrase"
          error={mismatch ? 'Le due passphrase non coincidono.' : undefined}
        >
          <PasswordInput
            id="vault-passphrase-confirm"
            value={confirm}
            onChange={(event) => setConfirm(event.target.value)}
            autoComplete="new-password"
          />
        </Field>
        <FormError error={setup.error} />
        <Button
          type="submit"
          className="w-full"
          disabled={
            passphrase.length < VAULT_PASSPHRASE_MIN || confirm !== passphrase || setup.isPending
          }
        >
          {setup.isPending && <Loader2 className="animate-spin" aria-hidden />}
          Attiva le voci private
        </Button>
      </form>
    </>
  );
}

function RecoveryKeyView({
  recoveryKey,
  onDone,
  title,
}: {
  recoveryKey: string;
  onDone: () => void;
  title: string;
}) {
  const [saved, setSaved] = useState(false);
  return (
    <>
      <DialogHeader>
        <DialogTitle>{title}</DialogTitle>
        <DialogDescription>
          Questa è la chiave di recupero: sblocca le voci private se dimentichi la passphrase.
          Salvala nel password manager, perché non la vedrai più.
        </DialogDescription>
      </DialogHeader>
      <p className="rounded-lg border bg-muted/40 p-4 text-center font-mono text-sm tracking-wider break-all select-all">
        {recoveryKey}
      </p>
      <Button
        type="button"
        variant="outline"
        onClick={() =>
          void navigator.clipboard.writeText(recoveryKey).then(
            () => toast.success('Chiave copiata.'),
            () => toast.error('Copia non riuscita: selezionala e copiala a mano.'),
          )
        }
      >
        Copia la chiave
      </Button>
      <div className="flex items-center gap-2">
        <Checkbox
          id="recovery-saved"
          checked={saved}
          onCheckedChange={(checked) => setSaved(checked === true)}
        />
        <Label htmlFor="recovery-saved" className="font-normal">
          Ho salvato la chiave di recupero
        </Label>
      </div>
      <Button className="w-full" disabled={!saved} onClick={onDone}>
        Fatto
      </Button>
    </>
  );
}

function UnlockForm({ onDone }: { onDone: () => void }) {
  const unlock = useVaultUnlock();
  const [mode, setMode] = useState<'passphrase' | 'recovery'>('passphrase');
  const [value, setValue] = useState('');
  return (
    <>
      <DialogHeader>
        <DialogTitle className="flex items-center gap-2">
          <Lock className="size-4" aria-hidden />
          Sblocca le voci private
        </DialogTitle>
        <DialogDescription>
          Restano visibili su questo dispositivo per 10 minuti di attività, poi si bloccano da sole.
        </DialogDescription>
      </DialogHeader>
      <form
        className="space-y-4"
        onSubmit={(event) => {
          event.preventDefault();
          unlock.mutate(mode === 'passphrase' ? { passphrase: value } : { recoveryKey: value }, {
            onSuccess: () => {
              toast.success('Voci private sbloccate.');
              onDone();
            },
          });
        }}
      >
        <Field
          id="vault-unlock"
          label={mode === 'passphrase' ? 'Passphrase' : 'Chiave di recupero'}
        >
          {mode === 'passphrase' ? (
            <PasswordInput
              id="vault-unlock"
              value={value}
              onChange={(event) => setValue(event.target.value)}
              autoComplete="current-password"
            />
          ) : (
            <Input
              id="vault-unlock"
              value={value}
              onChange={(event) => setValue(event.target.value)}
              className="font-mono"
              autoComplete="off"
              spellCheck={false}
            />
          )}
        </Field>
        <FormError error={unlock.error} />
        <Button type="submit" className="w-full" disabled={value === '' || unlock.isPending}>
          {unlock.isPending ? (
            <Loader2 className="animate-spin" aria-hidden />
          ) : (
            <LockOpen aria-hidden />
          )}
          Sblocca
        </Button>
        <Button
          type="button"
          variant="link"
          className="w-full"
          onClick={() => {
            setValue('');
            unlock.reset();
            setMode(mode === 'passphrase' ? 'recovery' : 'passphrase');
          }}
        >
          <KeyRound aria-hidden />
          {mode === 'passphrase' ? 'Ho dimenticato la passphrase' : 'Usa la passphrase'}
        </Button>
      </form>
    </>
  );
}

function UnlockedView({ onDone }: { onDone: () => void }) {
  const lock = useVaultLock();
  const change = useVaultChangePassphrase();
  const newKey = useVaultNewRecoveryKey();
  const [next, setNext] = useState('');
  const [recoveryKey, setRecoveryKey] = useState<string | null>(null);

  if (recoveryKey) {
    return (
      <RecoveryKeyView recoveryKey={recoveryKey} onDone={onDone} title="Nuova chiave di recupero" />
    );
  }
  return (
    <>
      <DialogHeader>
        <DialogTitle className="flex items-center gap-2">
          <LockOpen className="size-4" aria-hidden />
          Voci private sbloccate
        </DialogTitle>
        <DialogDescription>Si bloccano da sole dopo 10 minuti senza attività.</DialogDescription>
      </DialogHeader>
      <Button
        onClick={() =>
          lock.mutate(undefined, {
            onSuccess: () => {
              toast.success('Voci private bloccate.');
              onDone();
            },
          })
        }
      >
        <Lock aria-hidden />
        Blocca adesso
      </Button>
      <form
        className="space-y-3 border-t pt-4"
        onSubmit={(event) => {
          event.preventDefault();
          change.mutate(next, {
            onSuccess: () => {
              toast.success('Passphrase cambiata.');
              setNext('');
            },
          });
        }}
      >
        <Field id="vault-new-passphrase" label="Nuova passphrase">
          <PasswordInput
            id="vault-new-passphrase"
            value={next}
            onChange={(event) => setNext(event.target.value)}
            autoComplete="new-password"
          />
        </Field>
        <FormError error={change.error} />
        <Button
          type="submit"
          variant="outline"
          disabled={next.length < VAULT_PASSPHRASE_MIN || change.isPending}
        >
          Cambia passphrase
        </Button>
      </form>
      <div className="space-y-2 border-t pt-4">
        <p className="text-sm text-muted-foreground">
          Hai perso la chiave di recupero? Generane una nuova: quella vecchia smetterà di
          funzionare.
        </p>
        <FormError error={newKey.error} />
        <Button
          variant="outline"
          disabled={newKey.isPending}
          onClick={() =>
            newKey.mutate(undefined, { onSuccess: (result) => setRecoveryKey(result.recoveryKey) })
          }
        >
          Nuova chiave di recupero
        </Button>
      </div>
    </>
  );
}
