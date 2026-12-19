import { ArrowDownLeft, ArrowUpRight, RefreshCw, Repeat, Settings2 } from 'lucide-react';
import { useId, useState } from 'react';
import { toast } from 'sonner';
import { formatEuro, type WalletMonth, type WalletOverview, type WalletRecord } from '@qg/shared';
import { Field } from '@/components/field';
import { FormError } from '@/components/form-error';
import { QueryState } from '@/components/query-state';
import { Sensitive } from '@/components/sensitive';
import { Badge } from '@/components/ui/badge';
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
import { Label } from '@/components/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Skeleton } from '@/components/ui/skeleton';
import { errorMessage } from '@/lib/api';
import { formatCalendarDate, formatTime } from '@/lib/format';
import {
  useRefreshWallet,
  useRetryWallet,
  useSaveWalletSync,
  useWalletCategories,
  useWalletMonth,
  useWalletOverview,
  useWalletStatus,
} from './api';
import { QGAnimatedMark, QGSaving } from '@/components/qg-motion';

/** Formats a signed amount in another currency («−12,30 USD»). */
function formatMoney(cents: number, currency: string): string {
  if (currency === 'EUR') return formatEuro(cents);
  return new Intl.NumberFormat('it-IT', { style: 'currency', currency }).format(cents / 100);
}

function signed(cents: number): string {
  return `${cents > 0 ? '+' : cents < 0 ? '−' : ''}${formatEuro(Math.abs(cents))}`;
}

/** The «Wallet» tab of the Spese page: balances, the month by category, the records. */
export function WalletView({ month, qgCategories }: { month: string; qgCategories: string[] }) {
  const status = useWalletStatus();
  const configured = status.data?.configured === true;
  const overview = useWalletOverview(configured);
  const data = useWalletMonth(month, configured);
  const { refresh, refreshing } = useRefreshWallet(month);

  if (status.data && !configured) {
    return (
      <Card>
        <CardContent className="space-y-2 py-6 text-sm">
          <p className="font-medium">Wallet non è collegato.</p>
          <p className="text-muted-foreground">
            Crea un token nell’app web di Wallet (Impostazioni → API Tokens, serve Premium) e
            salvalo come <code>WALLET_API_TOKEN</code> nel file <code>.env</code> del server, poi
            riavvia QG.
          </p>
        </CardContent>
      </Card>
    );
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-end gap-2">
        <SyncSettingsButton qgCategories={qgCategories} />
        <Button
          variant="outline"
          size="sm"
          disabled={refreshing}
          onClick={() => {
            refresh().catch((error: unknown) => toast.error(errorMessage(error)));
          }}
        >
          {refreshing ? <QGAnimatedMark variant="refresh" size={15} /> : <RefreshCw aria-hidden />}
          Aggiorna
        </Button>
      </div>
      <SyncStatusNotice />
      <QueryState
        query={overview}
        label="i conti di Wallet"
        skeleton={<Skeleton className="h-32" />}
      >
        {(value) => <Accounts overview={value} />}
      </QueryState>
      <QueryState
        query={data}
        label="i movimenti di Wallet"
        skeleton={<Skeleton className="h-64" />}
      >
        {(value) => <MonthDetail data={value} />}
      </QueryState>
    </div>
  );
}

function Stale({ fetchedAt }: { fetchedAt: string }) {
  return (
    <p className="text-xs text-warning">
      Wallet non risponde: dati delle {formatTime(new Date(fetchedAt))}.
    </p>
  );
}

function Accounts({ overview }: { overview: WalletOverview }) {
  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-baseline justify-between gap-2 text-base">
          <h2>Conti</h2>
          <span className="text-xl font-semibold tabular-nums">
            <Sensitive>{formatEuro(overview.totalEurCents)}</Sensitive>
          </span>
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-2">
        <ul className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3" aria-label="Saldi dei conti">
          {overview.accounts.map((account) => (
            <li key={account.id} className="flex items-center gap-3 rounded-lg border px-3 py-2">
              <span
                className="size-2.5 shrink-0 rounded-full bg-muted-foreground"
                style={account.color ? { backgroundColor: account.color } : undefined}
                aria-hidden
              />
              <span className="min-w-0 flex-1 truncate text-sm">{account.name}</span>
              <span className="text-right text-sm font-medium tabular-nums">
                <Sensitive>{formatMoney(account.balanceCents, account.currency)}</Sensitive>
                {account.currency !== 'EUR' && account.balanceEurCents !== null && (
                  <span className="block text-xs font-normal text-muted-foreground">
                    <Sensitive>{formatEuro(account.balanceEurCents)}</Sensitive>
                  </span>
                )}
              </span>
            </li>
          ))}
        </ul>
        {overview.accounts.some((account) => account.excludedFromTotal) && (
          <p className="text-xs text-muted-foreground">
            I conti esclusi dalle statistiche in Wallet non contano nel totale.
          </p>
        )}
        {overview.stale && <Stale fetchedAt={overview.fetchedAt} />}
      </CardContent>
    </Card>
  );
}

function MonthDetail({ data }: { data: WalletMonth }) {
  const difference = data.expenseCents - data.previousExpenseCents;
  const max = Math.max(
    1,
    ...data.byCategory.flatMap((item) => [item.totalCents, item.previousCents]),
  );
  const days = new Map<string, WalletRecord[]>();
  for (const record of data.records)
    days.set(record.date, [...(days.get(record.date) ?? []), record]);

  return (
    <div className="space-y-4">
      <div className="grid gap-4 sm:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle className="text-sm font-medium text-muted-foreground">Uscite</CardTitle>
          </CardHeader>
          <CardContent>
            <p className="text-3xl font-semibold tabular-nums">
              <Sensitive>{formatEuro(data.expenseCents)}</Sensitive>
            </p>
            <p className="text-sm text-muted-foreground">
              <Sensitive>{signed(difference)}</Sensitive> rispetto al mese prima (
              <Sensitive>{formatEuro(data.previousExpenseCents)}</Sensitive>)
            </p>
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle className="text-sm font-medium text-muted-foreground">Entrate</CardTitle>
          </CardHeader>
          <CardContent>
            <p className="text-3xl font-semibold tabular-nums">
              <Sensitive>{formatEuro(data.incomeCents)}</Sensitive>
            </p>
            <p className="text-sm text-muted-foreground">
              Saldo del mese <Sensitive>{signed(data.incomeCents - data.expenseCents)}</Sensitive>
            </p>
          </CardContent>
        </Card>
      </div>
      {data.stale && <Stale fetchedAt={data.fetchedAt} />}

      {data.records.length === 0 && data.byCategory.length === 0 ? (
        <div className="flex flex-col items-center gap-3 rounded-xl border border-dashed px-4 py-10 text-center text-sm text-muted-foreground">
          <QGAnimatedMark variant="idle" size={36} />
          <p>Nessun movimento in Wallet in questo mese.</p>
        </div>
      ) : (
        <div className="grid gap-4 md:grid-cols-[1fr_1.4fr]">
          <Card>
            <CardHeader>
              <CardTitle className="text-base">
                <h2>Per categoria</h2>
              </CardTitle>
              <p className="flex gap-4 text-xs text-muted-foreground">
                <span className="flex items-center gap-1.5">
                  <span className="h-2 w-4 rounded-full bg-primary/70" aria-hidden /> questo mese
                </span>
                <span className="flex items-center gap-1.5">
                  <span className="h-2 w-4 rounded-full bg-muted-foreground/40" aria-hidden /> mese
                  prima
                </span>
              </p>
            </CardHeader>
            <CardContent>
              <ul className="space-y-3" aria-label="Uscite per categoria">
                {data.byCategory.map((item) => (
                  <li key={item.category} className="space-y-1">
                    <div className="flex justify-between gap-2 text-sm">
                      <span className="flex min-w-0 items-center gap-2">
                        <span
                          className="size-2 shrink-0 rounded-full bg-muted-foreground"
                          style={item.color ? { backgroundColor: item.color } : undefined}
                          aria-hidden
                        />
                        <span className="truncate">{item.category}</span>
                      </span>
                      <span className="shrink-0 text-right tabular-nums">
                        <Sensitive>{formatEuro(item.totalCents)}</Sensitive>
                        <span className="block text-xs text-muted-foreground">
                          prima <Sensitive>{formatEuro(item.previousCents)}</Sensitive>
                        </span>
                      </span>
                    </div>
                    <div className="space-y-0.5" aria-hidden>
                      <div className="h-2 rounded-full bg-muted">
                        <div
                          className="h-2 rounded-full bg-primary/70"
                          style={{ width: `${String((item.totalCents / max) * 100)}%` }}
                        />
                      </div>
                      <div className="h-1 rounded-full bg-muted">
                        <div
                          className="h-1 rounded-full bg-muted-foreground/40"
                          style={{ width: `${String((item.previousCents / max) * 100)}%` }}
                        />
                      </div>
                    </div>
                  </li>
                ))}
              </ul>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="text-base">
                <h2>Movimenti</h2>
              </CardTitle>
            </CardHeader>
            <CardContent>
              <ul className="space-y-4" aria-label="Movimenti di Wallet">
                {[...days.entries()].map(([date, items]) => (
                  <li key={date}>
                    <h3 className="mb-1 text-xs font-medium text-muted-foreground first-letter:uppercase">
                      {formatCalendarDate(date)}
                    </h3>
                    <ul className="divide-y">
                      {items.map((record) => (
                        <RecordRow key={record.id} record={record} />
                      ))}
                    </ul>
                  </li>
                ))}
              </ul>
            </CardContent>
          </Card>
        </div>
      )}
    </div>
  );
}

function RecordRow({ record }: { record: WalletRecord }) {
  const Icon = record.transfer ? Repeat : record.amountCents < 0 ? ArrowUpRight : ArrowDownLeft;
  const detail = [record.accountName, record.counterParty, record.note].filter(Boolean).join(' · ');
  return (
    <li className="flex items-center gap-3 py-2">
      <Icon
        className={
          record.transfer
            ? 'size-4 shrink-0 text-muted-foreground'
            : record.amountCents < 0
              ? 'size-4 shrink-0 text-muted-foreground'
              : 'size-4 shrink-0 text-success'
        }
        aria-hidden
      />
      <div className="min-w-0 flex-1">
        <p className="flex items-center gap-2 text-sm">
          <span className="truncate">{record.transfer ? 'Trasferimento' : record.category}</span>
          {record.fromQg && (
            <Badge variant="secondary" className="shrink-0">
              da QG
            </Badge>
          )}
        </p>
        {detail && <p className="truncate text-xs text-muted-foreground">{detail}</p>}
      </div>
      <span
        className={
          record.amountCents > 0 && !record.transfer
            ? 'text-sm font-medium text-success tabular-nums'
            : 'text-sm font-medium tabular-nums'
        }
      >
        <Sensitive>
          {record.currency === 'EUR'
            ? signed(record.amountCents)
            : `${record.amountCents > 0 ? '+' : ''}${formatMoney(record.amountCents, record.currency)}`}
        </Sensitive>
      </span>
    </li>
  );
}

/** Pending and refused copies, and Wallet's last complaint. */
function SyncStatusNotice() {
  const status = useWalletStatus();
  const retry = useRetryWallet();
  const data = status.data;
  if (!data?.sync.enabled || (data.pending === 0 && data.failed === 0)) return null;
  return (
    <div
      role="status"
      className="flex flex-wrap items-center gap-3 rounded-lg border border-warning/40 bg-warning/10 px-3 py-2 text-sm"
    >
      <p className="flex-1">
        {data.failed > 0
          ? `${String(data.failed)} ${data.failed === 1 ? 'spesa rifiutata' : 'spese rifiutate'} da Wallet.`
          : `${String(data.pending)} ${data.pending === 1 ? 'modifica' : 'modifiche'} in attesa di arrivare su Wallet.`}
        {data.lastError && <span className="block text-muted-foreground">{data.lastError}</span>}
      </p>
      <Button
        size="sm"
        variant="outline"
        disabled={retry.isPending}
        onClick={() => {
          retry
            .mutateAsync()
            .then((next) =>
              next.failed === 0 && next.pending === 0
                ? toast.success('Spese copiate su Wallet.')
                : toast.error(next.lastError ?? 'Wallet non le ha ancora accettate.'),
            )
            .catch((error: unknown) => toast.error(errorMessage(error)));
        }}
      >
        {retry.isPending && <QGSaving />}
        Riprova ora
      </Button>
    </div>
  );
}

function SyncSettingsButton({ qgCategories }: { qgCategories: string[] }) {
  const [open, setOpen] = useState(false);
  const status = useWalletStatus();
  return (
    <>
      <Button variant="outline" size="sm" onClick={() => setOpen(true)} disabled={!status.data}>
        <Settings2 aria-hidden />
        Copia su Wallet{status.data?.sync.enabled ? ': attiva' : ''}
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-h-[90dvh] overflow-y-auto">
          {open && status.data && (
            <SyncSettingsForm
              initial={status.data.sync}
              qgCategories={qgCategories}
              onDone={() => setOpen(false)}
            />
          )}
        </DialogContent>
      </Dialog>
    </>
  );
}

const NO_CATEGORY = 'nessuna';

function SyncSettingsForm({
  initial,
  qgCategories,
  onDone,
}: {
  initial: { enabled: boolean; accountId: string | null; categoryMap: Record<string, string> };
  qgCategories: string[];
  onDone: () => void;
}) {
  const id = useId();
  const overview = useWalletOverview(true);
  const categories = useWalletCategories(true);
  const save = useSaveWalletSync();
  const [enabled, setEnabled] = useState(initial.enabled);
  const [chosenAccount, setAccountId] = useState(initial.accountId);
  const [map, setMap] = useState(initial.categoryMap);
  const euroAccounts = (overview.data?.accounts ?? []).filter(
    (account) => account.currency === 'EUR',
  );
  // The bank accounts reach Wallet on their own: by default only cash is written by hand.
  const accountId =
    chosenAccount ?? euroAccounts.find((account) => account.type === 'Cash')?.id ?? null;
  const names = [...new Set([...qgCategories, ...Object.keys(initial.categoryMap)])];

  const submit = (event: React.SyntheticEvent) => {
    event.preventDefault();
    save
      .mutateAsync({ enabled, accountId, categoryMap: map })
      .then(() => {
        toast.success(enabled ? 'Copia su Wallet attiva.' : 'Copia su Wallet disattivata.');
        onDone();
      })
      .catch(() => undefined);
  };

  return (
    <form onSubmit={submit} className="space-y-4" noValidate>
      <DialogHeader>
        <DialogTitle>Copia su Wallet</DialogTitle>
        <DialogDescription>
          Le spese che scrivi a mano in QG (anche dalla cattura rapida) da ora in poi diventano
          movimenti del conto contanti di Wallet; modifiche ed eliminazioni le seguono. I conti
          bancari si aggiornano da soli in Wallet. Le spese già presenti non vengono copiate.
        </DialogDescription>
      </DialogHeader>
      <div className="flex items-center gap-2">
        <Checkbox
          id={`${id}-enabled`}
          checked={enabled}
          onCheckedChange={(checked) => setEnabled(checked === true)}
        />
        <Label htmlFor={`${id}-enabled`} className="font-normal">
          Copia le nuove spese su Wallet
        </Label>
      </div>
      <Field id={`${id}-account`} label="Conto dei contanti in Wallet">
        <Select value={accountId ?? undefined} onValueChange={setAccountId}>
          <SelectTrigger id={`${id}-account`} className="w-full">
            <SelectValue placeholder={overview.isPending ? 'Carico i conti…' : 'Scegli un conto'} />
          </SelectTrigger>
          <SelectContent>
            {euroAccounts.map((account) => (
              <SelectItem key={account.id} value={account.id}>
                {account.name}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </Field>
      {names.length > 0 && (
        <fieldset className="space-y-2">
          <legend className="text-sm font-medium">Categorie</legend>
          <p className="text-xs text-muted-foreground">
            Senza abbinamento la spesa arriva su Wallet senza categoria, con quella di QG nella
            nota.
          </p>
          <ul className="space-y-2">
            {names.map((name) => (
              <li key={name} className="grid grid-cols-[1fr_1.4fr] items-center gap-2">
                <Label htmlFor={`${id}-cat-${name}`} className="truncate font-normal">
                  {name}
                </Label>
                <Select
                  value={map[name] ?? NO_CATEGORY}
                  onValueChange={(value) =>
                    setMap((current) => {
                      const next: Record<string, string> = {};
                      for (const [key, id] of Object.entries(current)) {
                        if (key !== name) next[key] = id;
                      }
                      if (value !== NO_CATEGORY) next[name] = value;
                      return next;
                    })
                  }
                >
                  <SelectTrigger id={`${id}-cat-${name}`} className="w-full">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value={NO_CATEGORY}>Nessuna</SelectItem>
                    {(categories.data ?? []).map((category) => (
                      <SelectItem key={category.id} value={category.id}>
                        {category.group ? `${category.group} › ${category.name}` : category.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </li>
            ))}
          </ul>
        </fieldset>
      )}
      <FormError error={save.error ?? overview.error ?? categories.error} />
      <DialogFooter>
        <Button type="button" variant="outline" onClick={onDone}>
          Annulla
        </Button>
        <Button type="submit" disabled={save.isPending}>
          {save.isPending && <QGSaving />}
          Salva
        </Button>
      </DialogFooter>
    </form>
  );
}
