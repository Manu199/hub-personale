import { CardsSkeleton } from '@/components/skeletons';
import {
  ChevronLeft,
  ChevronRight,
  CloudAlert,
  CloudCheck,
  CloudUpload,
  MoreHorizontal,
  Pencil,
  Plus,
  Trash2,
} from 'lucide-react';
import { useId, useState } from 'react';
import { useSearchParams } from 'react-router';
import { toast } from 'sonner';
import {
  centsToInput,
  EXPENSE_CATEGORY_MAX,
  EXPENSE_NOTE_MAX,
  formatEuro,
  parseEuroAmount,
  type Expense,
  type ExpenseMonth,
} from '@qg/shared';
import { Field } from '@/components/field';
import { FormError } from '@/components/form-error';
import { QueryState } from '@/components/query-state';
import { Sensitive } from '@/components/sensitive';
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
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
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
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { Input } from '@/components/ui/input';
import { ApiError, errorMessage } from '@/lib/api';
import { formatCalendarDate } from '@/lib/format';
import { SelectionIndicator } from '@/lib/motion';
import { romeToday } from '@/lib/rome-time';
import { cn } from '@/lib/utils';
import { WalletView } from '@/features/wallet/wallet-view';
import { useDeleteExpense, useExpenseMonth, useSaveExpense } from './api';
import { isMonth, monthLabel, shiftMonth, shortMonthLabel } from './months';
import { QGEmpty, QGSaving } from '@/components/qg-motion';

export function ExpensesPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const thisMonth = romeToday().slice(0, 7);
  const monthParam = searchParams.get('mese');
  const month = isMonth(monthParam) && monthParam <= thisMonth ? monthParam : thisMonth;
  const view = searchParams.get('vista') === 'wallet' ? 'wallet' : 'qg';
  const data = useExpenseMonth(month);
  const [editing, setEditing] = useState<Expense | null>(null);
  const creating = searchParams.get('nuova') === '1';
  const [dialogOpen, setDialogOpen] = useState(false);

  const goTo = (target: string) => {
    const next = new URLSearchParams();
    if (target !== thisMonth) next.set('mese', target);
    if (view === 'wallet') next.set('vista', 'wallet');
    setSearchParams(next);
  };
  const showView = (target: 'qg' | 'wallet') => {
    const next = new URLSearchParams();
    if (month !== thisMonth) next.set('mese', month);
    if (target === 'wallet') next.set('vista', 'wallet');
    setSearchParams(next);
  };
  const openNew = () => {
    setEditing(null);
    setDialogOpen(true);
  };
  const closeDialog = () => {
    setDialogOpen(false);
    if (creating) {
      const next = new URLSearchParams(searchParams);
      next.delete('nuova');
      setSearchParams(next, { replace: true });
    }
  };

  return (
    <div className="space-y-6">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div className="space-y-1">
          <h1 className="qg-display">Spese</h1>
          <p className="text-sm text-muted-foreground">Il riepilogo del mese.</p>
        </div>
        <Button onClick={openNew}>
          <Plus aria-hidden />
          Nuova spesa
        </Button>
      </header>

      <div
        role="tablist"
        aria-label="Origine delle spese"
        className="flex w-max gap-1 rounded-lg bg-muted p-1"
      >
        {(
          [
            { id: 'qg', label: 'QG' },
            { id: 'wallet', label: 'Wallet' },
          ] as const
        ).map((item) => (
          <button
            key={item.id}
            type="button"
            role="tab"
            aria-selected={view === item.id}
            onClick={() => showView(item.id)}
            className={cn(
              'qg-tap relative isolate rounded-md px-3 py-1.5 text-sm font-medium transition-colors focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none',
              view === item.id ? 'text-foreground' : 'text-muted-foreground hover:text-foreground',
            )}
          >
            {view === item.id && (
              <SelectionIndicator
                layoutId="expenses-tab"
                className="rounded-md bg-card shadow-sm dark:bg-background"
              />
            )}
            {item.label}
          </button>
        ))}
      </div>

      <nav className="flex items-center justify-between gap-2" aria-label="Mese">
        <Button
          variant="outline"
          size="icon"
          aria-label="Mese precedente"
          onClick={() => goTo(shiftMonth(month, -1))}
        >
          <ChevronLeft aria-hidden />
        </Button>
        <h2 className="text-lg font-medium first-letter:uppercase" aria-live="polite">
          {monthLabel(month)}
        </h2>
        <Button
          variant="outline"
          size="icon"
          aria-label="Mese successivo"
          disabled={month >= thisMonth}
          onClick={() => goTo(shiftMonth(month, 1))}
        >
          <ChevronRight aria-hidden />
        </Button>
      </nav>

      {view === 'wallet' ? (
        <WalletView month={month} qgCategories={data.data?.categories ?? []} />
      ) : (
        <QueryState
          query={data}
          label="le spese"
          skeleton={<CardsSkeleton cards={4} lines={3} className="grid gap-4 sm:grid-cols-2" />}
        >
          {(summary) => (
            <MonthView
              summary={summary}
              onEdit={(expense) => {
                setEditing(expense);
                setDialogOpen(true);
              }}
              onAdd={openNew}
            />
          )}
        </QueryState>
      )}

      <ExpenseDialog
        open={dialogOpen || creating}
        expense={editing}
        categories={data.data?.categories ?? []}
        onClose={closeDialog}
      />
    </div>
  );
}

function MonthView({
  summary,
  onEdit,
  onAdd,
}: {
  summary: ExpenseMonth;
  onEdit: (expense: Expense) => void;
  onAdd: () => void;
}) {
  const difference = summary.totalCents - summary.previousTotalCents;
  const maxCategory = Math.max(1, ...summary.byCategory.map((item) => item.totalCents));
  const days = new Map<string, Expense[]>();
  for (const expense of summary.expenses) {
    days.set(expense.date, [...(days.get(expense.date) ?? []), expense]);
  }

  return (
    <div className="space-y-4">
      <div className="grid gap-4 sm:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle className="text-sm font-medium text-muted-foreground">
              Totale del mese
            </CardTitle>
          </CardHeader>
          <CardContent>
            <p className="text-3xl font-semibold qg-num">
              <Sensitive>{formatEuro(summary.totalCents)}</Sensitive>
            </p>
            <p className="text-sm text-muted-foreground">
              {summary.expenses.length === 1
                ? '1 spesa'
                : `${String(summary.expenses.length)} spese`}
              {summary.previousTotalCents > 0 && (
                <>
                  {' · '}
                  <Sensitive>
                    {`${difference > 0 ? '+' : difference < 0 ? '−' : ''}${formatEuro(Math.abs(difference))} rispetto al mese prima (${formatEuro(summary.previousTotalCents)})`}
                  </Sensitive>
                </>
              )}
            </p>
          </CardContent>
        </Card>
        <TrendChart trend={summary.trend} />
      </div>

      {summary.expenses.length === 0 ? (
        <QGEmpty className="rounded-xl border border-dashed px-4 py-10 text-center text-sm text-muted-foreground">
          <p>Nessuna spesa in questo mese.</p>
          <Button variant="outline" onClick={onAdd}>
            <Plus aria-hidden />
            Aggiungi una spesa
          </Button>
        </QGEmpty>
      ) : (
        <div className="grid gap-4 md:grid-cols-[1fr_1.4fr]">
          <Card>
            <CardHeader>
              <CardTitle className="text-base">
                <h2>Per categoria</h2>
              </CardTitle>
            </CardHeader>
            <CardContent>
              <ul className="space-y-3">
                {summary.byCategory.map((item) => (
                  <li key={item.category} className="space-y-1">
                    <div className="flex justify-between gap-2 text-sm">
                      <span>{item.category}</span>
                      <span className="qg-num">
                        <Sensitive>{formatEuro(item.totalCents)}</Sensitive>{' '}
                        <span className="text-muted-foreground">
                          ({Math.round((item.totalCents / summary.totalCents) * 100)}%)
                        </span>
                      </span>
                    </div>
                    <div className="h-2 rounded-full bg-muted" aria-hidden>
                      <div
                        className="h-2 rounded-full bg-primary/70"
                        style={{ width: `${String((item.totalCents / maxCategory) * 100)}%` }}
                      />
                    </div>
                  </li>
                ))}
              </ul>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="text-base">
                <h2>Elenco</h2>
              </CardTitle>
            </CardHeader>
            <CardContent>
              <ul className="space-y-4" aria-label="Spese del mese">
                {[...days.entries()].map(([date, items]) => (
                  <li key={date}>
                    <h3 className="mb-1 flex justify-between text-xs font-medium text-muted-foreground">
                      <span className="first-letter:uppercase">{formatCalendarDate(date)}</span>
                      <span className="qg-num">
                        <Sensitive>
                          {formatEuro(items.reduce((sum, item) => sum + item.amountCents, 0))}
                        </Sensitive>
                      </span>
                    </h3>
                    <ul className="divide-y">
                      {items.map((expense) => (
                        <ExpenseRow
                          key={expense.id}
                          expense={expense}
                          onEdit={() => onEdit(expense)}
                        />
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

function TrendChart({ trend }: { trend: ExpenseMonth['trend'] }) {
  const max = Math.max(1, ...trend.map((item) => item.totalCents));
  return (
    <Card data-no-swipe>
      <CardHeader>
        <CardTitle className="text-sm font-medium text-muted-foreground">
          Ultimi {trend.length} mesi
        </CardTitle>
      </CardHeader>
      <CardContent>
        <ol
          className="flex h-24 items-end gap-2 privacy:pointer-events-none"
          aria-label="Totale degli ultimi mesi"
        >
          {trend.map((item) => (
            <li
              key={item.month}
              className="flex h-full flex-1 flex-col items-center justify-end gap-1"
            >
              <span className="sr-only">
                {monthLabel(item.month)}: <Sensitive>{formatEuro(item.totalCents)}</Sensitive>
              </span>
              <span
                className="mx-auto w-full max-w-8 rounded-t-sm bg-primary/70"
                style={{
                  height: `${String((item.totalCents / max) * 100)}%`,
                  minHeight: item.totalCents > 0 ? 2 : 0,
                }}
                title={`${monthLabel(item.month)}: ${formatEuro(item.totalCents)}`}
                aria-hidden
              />
              <span className="text-xs text-muted-foreground" aria-hidden>
                {shortMonthLabel(item.month)}
              </span>
            </li>
          ))}
        </ol>
      </CardContent>
    </Card>
  );
}

function ExpenseRow({ expense, onEdit }: { expense: Expense; onEdit: () => void }) {
  const remove = useDeleteExpense();
  const [confirming, setConfirming] = useState(false);
  const label = `${formatEuro(expense.amountCents)} in ${expense.category}`;
  return (
    <li className="qg-row flex items-center gap-3 py-2">
      <div className="min-w-0 flex-1">
        <button type="button" onClick={onEdit} className="qg-row-main block text-left text-sm">
          {expense.category}
        </button>
        {expense.note && <p className="truncate text-xs text-muted-foreground">{expense.note}</p>}
      </div>
      <WalletState expense={expense} />
      <span className="text-sm font-medium qg-num">
        <Sensitive>{formatEuro(expense.amountCents)}</Sensitive>
      </span>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button variant="ghost" size="icon" aria-label={`Azioni per la spesa di ${label}`}>
            <MoreHorizontal aria-hidden />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          <DropdownMenuItem onSelect={onEdit}>
            <Pencil aria-hidden />
            Modifica
          </DropdownMenuItem>
          <DropdownMenuItem variant="destructive" onSelect={() => setConfirming(true)}>
            <Trash2 aria-hidden />
            Elimina
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
      <AlertDialog open={confirming} onOpenChange={setConfirming}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Eliminare la spesa?</AlertDialogTitle>
            <AlertDialogDescription>
              {label} del {formatCalendarDate(expense.date)}. Non si può annullare.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Annulla</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => {
                remove
                  .mutateAsync(expense.id)
                  .then(() => toast.success('Spesa eliminata.'))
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

/** Where the copy on Wallet stands (only for expenses added with «Copia su Wallet» on). */
function WalletState({ expense }: { expense: Expense }) {
  if (expense.walletState === null) return null;
  const { Icon, label, className } =
    expense.walletState === 'synced'
      ? { Icon: CloudCheck, label: 'Copiata su Wallet', className: 'text-muted-foreground' }
      : expense.walletState === 'pending'
        ? { Icon: CloudUpload, label: 'In arrivo su Wallet', className: 'text-muted-foreground' }
        : {
            Icon: CloudAlert,
            label: `Wallet l’ha rifiutata: ${expense.walletError ?? 'motivo sconosciuto'}`,
            className: 'text-destructive',
          };
  return (
    <span title={label} className={cn('shrink-0', className)}>
      <Icon className="size-4" aria-hidden />
      <span className="sr-only">{label}</span>
    </span>
  );
}

function ExpenseDialog({
  open,
  expense,
  categories,
  onClose,
}: {
  open: boolean;
  expense: Expense | null;
  categories: string[];
  onClose: () => void;
}) {
  return (
    <Dialog open={open} onOpenChange={(value) => !value && onClose()}>
      <DialogContent>
        {open && (
          <ExpenseForm
            key={expense?.id ?? 'new'}
            expense={expense}
            categories={categories}
            onDone={onClose}
          />
        )}
      </DialogContent>
    </Dialog>
  );
}

function ExpenseForm({
  expense,
  categories,
  onDone,
}: {
  expense: Expense | null;
  categories: string[];
  onDone: () => void;
}) {
  const id = useId();
  const today = romeToday();
  const [amount, setAmount] = useState(expense ? centsToInput(expense.amountCents) : '');
  const [category, setCategory] = useState(expense?.category ?? '');
  const [note, setNote] = useState(expense?.note ?? '');
  const [date, setDate] = useState(expense?.date ?? today);
  const [amountError, setAmountError] = useState<string | null>(null);
  const save = useSaveExpense();
  const issues = save.error instanceof ApiError ? save.error.issues : [];
  const issue = (field: string) => issues.find((item) => item.path.startsWith(field))?.message;

  const submit = (event: React.SyntheticEvent) => {
    event.preventDefault();
    const cents = parseEuroAmount(amount);
    if (cents === null) {
      setAmountError('Scrivi un importo valido, per esempio 4,50.');
      return;
    }
    setAmountError(null);
    save.mutate(
      { id: expense?.id ?? null, input: { amountCents: cents, category, note, date } },
      {
        onSuccess: () => {
          toast.success(expense ? 'Spesa aggiornata.' : `Spesa di ${formatEuro(cents)} salvata.`);
          onDone();
        },
      },
    );
  };

  return (
    <form onSubmit={submit} className="space-y-4" noValidate>
      <DialogHeader>
        <DialogTitle>{expense ? 'Modifica spesa' : 'Nuova spesa'}</DialogTitle>
        <DialogDescription>Più veloce dalla Home: «s: 4,50 cibo caffè».</DialogDescription>
      </DialogHeader>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field id={`${id}-amount`} label="Importo (€)" error={amountError ?? issue('amountCents')}>
          <Input
            id={`${id}-amount`}
            inputMode="decimal"
            placeholder="4,50"
            value={amount}
            onChange={(event) => setAmount(event.target.value)}
            required
          />
        </Field>
        <Field id={`${id}-date`} label="Data" error={issue('date')}>
          <Input
            id={`${id}-date`}
            type="date"
            max={today}
            value={date}
            onChange={(event) => setDate(event.target.value)}
            required
          />
        </Field>
      </div>
      <Field id={`${id}-category`} label="Categoria" error={issue('category')}>
        <Input
          id={`${id}-category`}
          list={`${id}-categories`}
          value={category}
          maxLength={EXPENSE_CATEGORY_MAX}
          onChange={(event) => setCategory(event.target.value)}
          placeholder="Cibo"
          required
        />
        <datalist id={`${id}-categories`}>
          {categories.map((item) => (
            <option key={item} value={item} />
          ))}
        </datalist>
      </Field>
      <div className="flex flex-wrap gap-1.5" role="group" aria-label="Categorie frequenti">
        {categories.slice(0, 9).map((item) => (
          <button
            key={item}
            type="button"
            aria-pressed={category === item}
            onClick={() => setCategory(item)}
            className="rounded-full border px-2.5 py-0.5 text-xs hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none aria-pressed:border-primary aria-pressed:bg-primary aria-pressed:text-primary-foreground"
          >
            {item}
          </button>
        ))}
      </div>
      <Field id={`${id}-note`} label="Nota (facoltativa)" error={issue('note')}>
        <Input
          id={`${id}-note`}
          value={note}
          maxLength={EXPENSE_NOTE_MAX}
          onChange={(event) => setNote(event.target.value)}
          placeholder="Caffè al bar"
        />
      </Field>
      <FormError error={issues.length > 0 ? null : save.error} />
      <DialogFooter>
        <Button type="button" variant="outline" onClick={onDone}>
          Annulla
        </Button>
        <Button type="submit" disabled={save.isPending}>
          {save.isPending && <QGSaving />}
          {expense ? 'Salva' : 'Aggiungi'}
        </Button>
      </DialogFooter>
    </form>
  );
}
