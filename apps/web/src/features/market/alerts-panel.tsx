import { BellRing, Plus, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router';
import { toast } from 'sonner';
import type { AlertInput, PriceAlert } from '@qg/shared';
import { Field } from '@/components/field';
import { FormError } from '@/components/form-error';
import { QueryState } from '@/components/query-state';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { errorMessage } from '@/lib/api';
import { formatDateTime } from '@/lib/format';
import { useAlerts, useCreateAlert, useDeleteAlert, useToggleAlert } from './api';
import { formatDecimal } from './format';
import { QGAnimatedMark, QGSaving } from '@/components/qg-motion';

const KIND_LABELS: Record<PriceAlert['kind'], string> = {
  above: 'Sale sopra',
  below: 'Scende sotto',
  change: 'Si muove oggi di più del',
};

function describe(alert: PriceAlert): string {
  const value = formatDecimal(alert.threshold);
  return alert.kind === 'change'
    ? `${KIND_LABELS.change} ${value}%`
    : `${KIND_LABELS[alert.kind]} ${value}`;
}

/** Price alerts (all, or one symbol's), with a dialog to add new ones. */
export function AlertsPanel({ symbol }: { symbol?: string }) {
  const alerts = useAlerts(symbol);
  const toggle = useToggleAlert();
  const remove = useDeleteAlert();
  const [adding, setAdding] = useState(false);
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm text-muted-foreground">
          Arrivano come notifica (Impostazioni → Notifiche) quando la condizione si verifica.
        </p>
        <Button variant="outline" onClick={() => setAdding(true)}>
          <Plus aria-hidden />
          Nuovo avviso
        </Button>
      </div>
      <QueryState query={alerts} label="gli avvisi">
        {(list) =>
          list.length === 0 ? (
            <div className="flex flex-col items-center gap-3 rounded-xl border border-dashed py-8 text-center text-sm text-muted-foreground">
              <QGAnimatedMark variant="idle" size={36} />
              <p>Nessun avviso.</p>
            </div>
          ) : (
            <ul className="divide-y rounded-xl border bg-card">
              {list.map((alert) => (
                <li key={alert.id} className="flex flex-wrap items-center gap-3 px-3 py-2.5">
                  <BellRing className="size-4 shrink-0 text-muted-foreground" aria-hidden />
                  <span className="min-w-0 flex-1">
                    <span className="block text-sm font-medium">
                      {!symbol && (
                        <Link
                          to={`/mercati/${encodeURIComponent(alert.symbol)}`}
                          className="mr-1 font-semibold hover:underline"
                        >
                          {alert.symbol}
                        </Link>
                      )}
                      {describe(alert)}
                    </span>
                    <span className="block text-xs text-muted-foreground">
                      {alert.rearm ? 'Si ripete' : 'Una volta sola'}
                      {alert.lastTriggeredAt &&
                        ` · ultimo avviso ${formatDateTime(alert.lastTriggeredAt)}`}
                    </span>
                  </span>
                  <div className="flex items-center gap-2">
                    <Checkbox
                      id={`alert-active-${String(alert.id)}`}
                      checked={alert.active}
                      onCheckedChange={(checked) =>
                        toggle.mutate({ id: alert.id, active: checked === true })
                      }
                    />
                    <Label htmlFor={`alert-active-${String(alert.id)}`} className="font-normal">
                      Attivo
                    </Label>
                  </div>
                  <Button
                    variant="ghost"
                    size="icon"
                    className="text-destructive hover:text-destructive"
                    aria-label={`Elimina l’avviso ${alert.symbol} ${describe(alert)}`}
                    onClick={() =>
                      remove.mutate(alert.id, {
                        onSuccess: () => toast.success('Avviso eliminato.'),
                        onError: (error) => toast.error(errorMessage(error)),
                      })
                    }
                  >
                    <Trash2 aria-hidden />
                  </Button>
                </li>
              ))}
            </ul>
          )
        }
      </QueryState>
      {adding && <AlertDialog symbol={symbol} onClose={() => setAdding(false)} />}
    </div>
  );
}

function AlertDialog({ symbol, onClose }: { symbol?: string | undefined; onClose: () => void }) {
  const create = useCreateAlert();
  const [form, setForm] = useState<AlertInput>({
    symbol: symbol ?? '',
    kind: 'above',
    threshold: '',
    rearm: false,
  });
  const set = (patch: Partial<AlertInput>) => setForm((current) => ({ ...current, ...patch }));
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Nuovo avviso di prezzo</DialogTitle>
          <DialogDescription>
            Ti avviso con una notifica quando la condizione si verifica.
          </DialogDescription>
        </DialogHeader>
        <form
          className="space-y-4"
          onSubmit={(event) => {
            event.preventDefault();
            create.mutate(form, {
              onSuccess: () => {
                toast.success('Avviso creato.');
                onClose();
              },
            });
          }}
        >
          {!symbol && (
            <Field id="alert-symbol" label="Simbolo">
              <Input
                id="alert-symbol"
                value={form.symbol}
                onChange={(event) => set({ symbol: event.target.value.toUpperCase() })}
                required
                autoComplete="off"
              />
            </Field>
          )}
          <Field id="alert-kind" label="Quando">
            <Select
              value={form.kind}
              onValueChange={(kind) => set({ kind: kind as AlertInput['kind'] })}
            >
              <SelectTrigger id="alert-kind" className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="above">Il prezzo sale sopra…</SelectItem>
                <SelectItem value="below">Il prezzo scende sotto…</SelectItem>
                <SelectItem value="change">La variazione di oggi supera (in %)…</SelectItem>
              </SelectContent>
            </Select>
          </Field>
          <Field id="alert-threshold" label={form.kind === 'change' ? 'Percentuale' : 'Prezzo'}>
            <Input
              id="alert-threshold"
              inputMode="decimal"
              value={form.threshold}
              onChange={(event) => set({ threshold: event.target.value })}
              required
            />
          </Field>
          <div className="flex items-start gap-2">
            <Checkbox
              id="alert-rearm"
              checked={form.rearm}
              onCheckedChange={(checked) => set({ rearm: checked === true })}
            />
            <Label htmlFor="alert-rearm" className="leading-snug font-normal">
              Ripeti: avvisami di nuovo dopo che la condizione è tornata falsa
            </Label>
          </div>
          <FormError error={create.error} />
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose}>
              Annulla
            </Button>
            <Button type="submit" disabled={create.isPending}>
              {create.isPending && <QGSaving />}
              Crea avviso
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
