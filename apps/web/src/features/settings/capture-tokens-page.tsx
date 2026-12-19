import { Check, Copy, KeyRound, Plus, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { toast } from 'sonner';
import type { CaptureToken } from '@qg/shared';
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
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { errorMessage } from '@/lib/api';
import { formatRelative } from '@/lib/format';
import { useCaptureTokens, useCreateCaptureToken, useRevokeCaptureToken } from './capture-api';
import { IconSwap } from '@/lib/motion';
import { QGAnimatedMark, QGSaving } from '@/components/qg-motion';

/** Personal tokens for POST /api/capture (iOS Shortcuts, scripts, other devices). */
export function CaptureTokensPage() {
  const tokens = useCaptureTokens();
  const create = useCreateCaptureToken();
  const revoke = useRevokeCaptureToken();
  const [name, setName] = useState('');
  const [secret, setSecret] = useState<string | null>(null);
  const [revoking, setRevoking] = useState<CaptureToken | null>(null);

  return (
    <div className="space-y-4">
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <KeyRound className="size-4" aria-hidden />
            Cattura esterna
          </CardTitle>
          <CardDescription>
            Un token personale permette a un Comando rapido dell’iPhone o a uno script di scrivere
            nella cattura veloce della Home senza fare il login. Il token può solo aggiungere (note,
            to-do, eventi, link, spese): non legge niente. Creane uno per dispositivo, così puoi
            revocarlo da solo se lo perdi.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <form
            className="flex flex-wrap items-end gap-2"
            onSubmit={(event) => {
              event.preventDefault();
              create.mutate(name.trim(), {
                onSuccess: (result) => {
                  setName('');
                  setSecret(result.secret);
                },
              });
            }}
          >
            <div className="min-w-48 flex-1">
              <Field id="capture-token-name" label="Nome">
                <Input
                  id="capture-token-name"
                  value={name}
                  onChange={(event) => setName(event.target.value)}
                  placeholder="es. iPhone"
                  maxLength={60}
                  required
                />
              </Field>
            </div>
            <Button type="submit" disabled={create.isPending || name.trim() === ''}>
              {create.isPending ? <QGSaving /> : <Plus aria-hidden />}
              Crea token
            </Button>
          </form>
          <FormError error={create.error} />
        </CardContent>
      </Card>

      <QueryState query={tokens} label="i token">
        {(list) =>
          list.length === 0 ? (
            <div className="flex flex-col items-center gap-3 rounded-xl border border-dashed py-10 text-center text-sm text-muted-foreground">
              <QGAnimatedMark variant="idle" size={36} />
              <p>Nessun token attivo.</p>
            </div>
          ) : (
            <ul className="divide-y rounded-xl border bg-card">
              {list.map((token) => (
                <li key={token.id} className="flex items-center gap-3 p-3">
                  <div className="min-w-0 flex-1">
                    <p className="font-medium">{token.name}</p>
                    <p className="text-xs text-muted-foreground">
                      <span className="font-mono">{token.hint}</span>
                      {' · creato '}
                      {formatRelative(token.createdAt)}
                      {' · '}
                      {token.lastUsedAt
                        ? `usato ${formatRelative(token.lastUsedAt)}${token.lastUsedIp ? ` da ${token.lastUsedIp}` : ''}`
                        : 'mai usato'}
                    </p>
                  </div>
                  <Button
                    variant="ghost"
                    size="icon"
                    className="text-destructive hover:text-destructive"
                    aria-label={`Revoca ${token.name}`}
                    onClick={() => setRevoking(token)}
                  >
                    <Trash2 aria-hidden />
                  </Button>
                </li>
              ))}
            </ul>
          )
        }
      </QueryState>

      <CaptureHelp />

      {secret && <SecretDialog secret={secret} onClose={() => setSecret(null)} />}
      <AlertDialog open={revoking !== null} onOpenChange={(open) => !open && setRevoking(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Revocare «{revoking?.name}»?</AlertDialogTitle>
            <AlertDialogDescription>
              Il token smette subito di funzionare: i Comandi rapidi o gli script che lo usano
              riceveranno un errore.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Annulla</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => {
                if (!revoking) return;
                revoke.mutate(revoking.id, {
                  onSuccess: () => toast.success('Token revocato.'),
                  onError: (error) => toast.error(errorMessage(error)),
                });
              }}
            >
              Revoca
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

function CaptureHelp() {
  const endpoint = `${window.location.origin}/api/capture`;
  return (
    <Card>
      <CardHeader>
        <CardTitle>Come usarlo</CardTitle>
        <CardDescription>
          Una richiesta <span className="font-mono">POST</span> a{' '}
          <span className="font-mono break-all">{endpoint}</span> con l’intestazione{' '}
          <span className="font-mono">Authorization: Bearer qgc_…</span> e il corpo JSON{' '}
          <span className="font-mono">{'{"text": "…"}'}</span>.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4 text-sm">
        <div className="space-y-1">
          <p className="font-medium">Comando rapido sull’iPhone</p>
          <ol className="list-decimal space-y-1 pl-5 text-muted-foreground">
            <li>Nuovo comando → azione «Chiedi input» (testo).</li>
            <li>
              Azione «Ottieni contenuto dell’URL»: URL qui sopra, metodo POST, intestazione{' '}
              <span className="font-mono">Authorization</span> ={' '}
              <span className="font-mono">Bearer</span> seguito dal token, corpo JSON con il campo{' '}
              <span className="font-mono">text</span> = «Input fornito».
            </li>
            <li>Azione «Mostra notifica» con il risultato, se vuoi la conferma.</li>
          </ol>
        </div>
        <div className="space-y-1">
          <p className="font-medium">Da terminale</p>
          <pre className="overflow-x-auto rounded-lg bg-muted p-3 font-mono text-xs">
            {`curl -X POST ${endpoint} \\
  -H "Authorization: Bearer qgc_…" \\
  -H "Content-Type: application/json" \\
  -d '{"text": "t: domani comprare il latte"}'`}
          </pre>
        </div>
        <div className="space-y-1">
          <p className="font-medium">Cosa puoi scrivere</p>
          <ul className="list-disc space-y-1 pl-5 text-muted-foreground">
            <li>testo libero → una voce del diario;</li>
            <li>
              <span className="font-mono">t: …</span> → un to-do (anche «domani», «venerdì»);
            </li>
            <li>
              <span className="font-mono">e: …</span> → un evento («e: giovedì 15:30 dentista»);
            </li>
            <li>un link (anche con #tag) → da leggere nei Segnalibri;</li>
            <li>
              <span className="font-mono">s: 12,50 cibo pranzo</span> → una spesa.
            </li>
          </ul>
        </div>
      </CardContent>
    </Card>
  );
}

/** The secret is stored only as a hash: show it once. */
function SecretDialog({ secret, onClose }: { secret: string; onClose: () => void }) {
  const [copied, setCopied] = useState(false);
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Il tuo token</DialogTitle>
          <DialogDescription>
            Copialo adesso: per sicurezza non viene salvato e non potrà essere mostrato di nuovo.
            Trattalo come una password.
          </DialogDescription>
        </DialogHeader>
        <div className="flex gap-2">
          <Input
            value={secret}
            readOnly
            aria-label="Token"
            className="font-mono"
            onFocus={(event) => event.target.select()}
          />
          <Button
            variant="outline"
            size="icon"
            aria-label="Copia il token"
            onClick={() => {
              void navigator.clipboard.writeText(secret).then(
                () => {
                  setCopied(true);
                  toast.success('Token copiato.');
                },
                () => toast.error('Copia non riuscita: seleziona il testo e copialo a mano.'),
              );
            }}
          >
            <IconSwap swapKey={copied ? 'done' : 'copy'}>
              {copied ? <Check aria-hidden /> : <Copy aria-hidden />}
            </IconSwap>
          </Button>
        </div>
        <DialogFooter>
          <Button onClick={onClose}>Fatto</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
