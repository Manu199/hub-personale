import { BellRing, Plus, Trash2 } from 'lucide-react';
import { deleteWithUndo, usePendingDeletes } from '@/lib/undo';
import { QGCollapse, QGDeleteRow } from '@/components/qg-rows';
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
import { QGSaveButton } from '@/components/qg-save-button';
import { useAfterSaved } from '@/lib/use-after-saved';
import { formatDateTime } from '@/lib/format';
import { useAlerts, useCreateAlert, useDeleteAlert, useToggleAlert } from './api';
import { formatDecimal } from './format';
import { QGEmpty } from '@/components/qg-motion';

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
  const deleting = usePendingDeletes();
  const erase = (alert: { id: number; symbol: string }) =>
    deleteWithUndo(`alert:${String(alert.id)}`, `Avviso su ${alert.symbol} eliminato.`, () =>
      remove.mutateAsync(alert.id),
    );
  const [adding, setAdding] = useState(false);
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm text-muted-foreground">Arrivano come notifica.</p>
        <Button variant="outline" onClick={() => setAdding(true)}>
          <Plus aria-hidden />
          Nuovo avviso
        </Button>
      </div>
      <QueryState query={alerts} label="gli avvisi">
        {(list) =>
          list.length === 0 ? (
            <QGEmpty className="rounded-xl border border-dashed py-8 text-center text-sm text-muted-foreground">
              <p>Nessun avviso.</p>
            </QGEmpty>
          ) : (
            <ul className="divide-y rounded-xl border bg-card">
              {list.map((alert) => (
                <QGCollapse
                  as="li"
                  key={alert.id}
                  closed={deleting.has(`alert:${String(alert.id)}`)}
                >
                  <QGDeleteRow
                    flat
                    className="flex flex-wrap items-center gap-3 px-3 py-2.5"
                    onDelete={() => erase(alert)}
                  >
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
                      <span className="qg-num block text-xs text-muted-foreground">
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
                      onClick={() => void erase(alert)}
                    >
                      <Trash2 aria-hidden />
                    </Button>
                  </QGDeleteRow>
                </QGCollapse>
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
  const afterSaved = useAfterSaved();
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
                afterSaved(onClose);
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
            <QGSaveButton type="submit" mutation={create}>
              Crea avviso
            </QGSaveButton>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
