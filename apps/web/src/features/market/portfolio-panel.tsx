import { CardsSkeleton } from '@/components/skeletons';
import { Pencil, Plus, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router';
import { toast } from 'sonner';
import { CURRENCIES, type Position, type PositionInput } from '@qg/shared';
import { Field } from '@/components/field';
import { FormError } from '@/components/form-error';
import { QueryState } from '@/components/query-state';
import { Sensitive } from '@/components/sensitive';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { QGSaveButton } from '@/components/qg-save-button';
import { useAfterSaved } from '@/lib/use-after-saved';
import { formatCalendarDate } from '@/lib/format';
import { QGCollapse, QGDeleteRow } from '@/components/qg-rows';
import { deleteWithUndo, usePendingDeletes } from '@/lib/undo';
import { cn } from '@/lib/utils';
import { useDeletePosition, usePortfolio, useSavePosition } from './api';
import { formatDecimal, formatEur, formatPrice } from './format';
import { QuoteState } from './quote-parts';
import { changeClass } from './style';
import { QGEmpty } from '@/components/qg-motion';

export function PortfolioPanel() {
  const portfolio = usePortfolio();
  const [editing, setEditing] = useState<Position | 'new' | null>(null);
  const remove = useDeletePosition();
  const deleting = usePendingDeletes();
  const erase = (position: { id: number; symbol: string }) =>
    deleteWithUndo(
      `position:${String(position.id)}`,
      `Posizione ${position.symbol} eliminata.`,
      () => remove.mutateAsync(position.id),
    );

  return (
    <QueryState
      query={portfolio}
      label="il portafoglio"
      skeleton={<CardsSkeleton lines={1} className="grid gap-3 sm:grid-cols-3" />}
    >
      {(data) => (
        <div className="space-y-4">
          <section aria-label="Totali" className="grid gap-3 sm:grid-cols-3">
            <Total label="Valore" value={formatEur(data.totals.marketValueEur)} />
            <Total
              label="Oggi"
              value={formatEur(data.totals.dayChangeEur, { signed: true })}
              className={changeClass(Number(data.totals.dayChangeEur))}
            />
            <Total
              label="Guadagno / perdita"
              value={`${formatEur(data.totals.totalPlEur, { signed: true })}${
                data.totals.totalPlPercent === null
                  ? ''
                  : ` (${data.totals.totalPlPercent.replace('.', ',')}%)`
              }`}
              className={changeClass(Number(data.totals.totalPlEur))}
            />
          </section>
          {data.totals.missing > 0 && (
            <p className="text-sm text-warning">
              {data.totals.missing === 1
                ? '1 posizione non è'
                : `${String(data.totals.missing)} posizioni non sono`}{' '}
              nei totali: manca il prezzo o il cambio.
            </p>
          )}
          <div className="flex justify-end">
            <Button onClick={() => setEditing('new')}>
              <Plus aria-hidden />
              Aggiungi posizione
            </Button>
          </div>
          {data.positions.length === 0 ? (
            <QGEmpty className="rounded-xl border border-dashed py-12 text-center text-sm text-muted-foreground">
              <p>Nessuna posizione. Aggiungi le azioni che possiedi.</p>
            </QGEmpty>
          ) : (
            <ul className="divide-y rounded-xl border bg-card">
              {data.positions.map((position) => (
                <QGCollapse
                  as="li"
                  key={position.id}
                  closed={deleting.has(`position:${String(position.id)}`)}
                >
                  <QGDeleteRow
                    flat
                    className="qg-row flex flex-wrap items-center gap-3 px-3 py-2.5"
                    onDelete={() => erase(position)}
                  >
                    <Link
                      to={`/mercati/${encodeURIComponent(position.symbol)}`}
                      className="qg-row-main min-w-0 flex-1"
                    >
                      <span className="block font-semibold">{position.symbol}</span>
                      <span className="qg-num block text-xs text-muted-foreground">
                        <Sensitive>
                          {formatDecimal(position.quantity)} ×{' '}
                          {formatPrice(Number(position.avgPrice), position.currency)} medio
                        </Sensitive>
                      </span>
                    </Link>
                    <span className="text-right">
                      <span className="block font-semibold qg-num">
                        <Sensitive>{formatEur(position.marketValueEur)}</Sensitive>
                      </span>
                      <span
                        className={cn(
                          'block text-xs qg-num',
                          changeClass(Number(position.totalPlEur)),
                        )}
                      >
                        <Sensitive>
                          {formatEur(position.totalPlEur, { signed: true })}
                          {position.totalPlPercent !== null &&
                            ` (${position.totalPlPercent.replace('.', ',')}%)`}
                        </Sensitive>
                      </span>
                    </span>
                    <span className="hidden md:block">
                      <QuoteState quote={position.quote} />
                    </span>
                    <Button
                      variant="ghost"
                      size="icon"
                      aria-label={`Modifica ${position.symbol}`}
                      onClick={() => setEditing(position)}
                    >
                      <Pencil aria-hidden />
                    </Button>
                    <Button
                      variant="ghost"
                      size="icon"
                      className="text-destructive hover:text-destructive"
                      aria-label={`Elimina la posizione ${position.symbol}`}
                      onClick={() => void erase(position)}
                    >
                      <Trash2 aria-hidden />
                    </Button>
                  </QGDeleteRow>
                </QGCollapse>
              ))}
            </ul>
          )}
          {data.fx.date && (
            <p className="text-xs text-muted-foreground">
              Valori in euro con i cambi di riferimento BCE del {formatCalendarDate(data.fx.date)}
              {data.fx.rates.USD ? ` (1 € = ${data.fx.rates.USD.toLocaleString('it-IT')} $)` : ''}.
            </p>
          )}
          {editing && (
            <PositionDialog
              position={editing === 'new' ? undefined : editing}
              onClose={() => setEditing(null)}
            />
          )}
        </div>
      )}
    </QueryState>
  );
}

function Total({ label, value, className }: { label: string; value: string; className?: string }) {
  return (
    <div className="rounded-xl border bg-card p-3">
      <p className="text-xs text-muted-foreground">{label}</p>
      <p className={cn('text-lg font-semibold qg-num', className)}>
        <Sensitive>{value}</Sensitive>
      </p>
    </div>
  );
}

function PositionDialog({
  position,
  onClose,
}: {
  position?: Position | undefined;
  onClose: () => void;
}) {
  const save = useSavePosition();
  const afterSaved = useAfterSaved();
  const [form, setForm] = useState<PositionInput>({
    symbol: position?.symbol ?? '',
    quantity: position?.quantity.replace('.', ',') ?? '',
    avgPrice: position?.avgPrice.replace('.', ',') ?? '',
    currency: (position?.currency as PositionInput['currency'] | undefined) ?? 'EUR',
    note: position?.note ?? '',
  });
  const set = (patch: Partial<PositionInput>) => setForm((current) => ({ ...current, ...patch }));
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{position ? `Modifica ${position.symbol}` : 'Nuova posizione'}</DialogTitle>
          <DialogDescription>
            Quante azioni hai e a che prezzo medio le hai comprate.
          </DialogDescription>
        </DialogHeader>
        <form
          className="space-y-4"
          onSubmit={(event) => {
            event.preventDefault();
            save.mutate(
              { ...(position ? { id: position.id } : {}), input: form },
              {
                onSuccess: () => {
                  toast.success(position ? 'Posizione aggiornata.' : 'Posizione aggiunta.');
                  afterSaved(onClose);
                },
              },
            );
          }}
        >
          <Field
            id="position-symbol"
            label="Simbolo"
            hint="Come su Yahoo Finance: AAPL, ENI.MI, VWCE.DE…"
          >
            <Input
              id="position-symbol"
              value={form.symbol}
              onChange={(event) => set({ symbol: event.target.value.toUpperCase() })}
              required
              autoCapitalize="characters"
              autoComplete="off"
            />
          </Field>
          <div className="grid grid-cols-2 gap-3">
            <Field id="position-quantity" label="Quantità">
              <Input
                id="position-quantity"
                inputMode="decimal"
                value={form.quantity}
                onChange={(event) => set({ quantity: event.target.value })}
                required
              />
            </Field>
            <Field id="position-price" label="Prezzo medio">
              <Input
                id="position-price"
                inputMode="decimal"
                value={form.avgPrice}
                onChange={(event) => set({ avgPrice: event.target.value })}
                required
              />
            </Field>
          </div>
          <Field id="position-currency" label="Valuta del prezzo">
            <Select
              value={form.currency}
              onValueChange={(currency) => set({ currency: currency as PositionInput['currency'] })}
            >
              <SelectTrigger id="position-currency" className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {CURRENCIES.map((currency) => (
                  <SelectItem key={currency} value={currency}>
                    {currency}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </Field>
          <Field id="position-note" label="Nota (facoltativa)">
            <Input
              id="position-note"
              value={form.note}
              onChange={(event) => set({ note: event.target.value })}
              maxLength={500}
            />
          </Field>
          <FormError error={save.error} />
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose}>
              Annulla
            </Button>
            <QGSaveButton type="submit" mutation={save}>
              Salva
            </QGSaveButton>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
