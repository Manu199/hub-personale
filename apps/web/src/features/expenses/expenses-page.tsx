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
import { BarsLegend, DoubleBar, EuroDifference, Story } from '@/components/story';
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
import { QGSaveButton } from '@/components/qg-save-button';
import { useAfterSaved } from '@/lib/use-after-saved';
import { ApiError } from '@/lib/api';
import { formatCalendarDate } from '@/lib/format';
import { romeToday } from '@/lib/rome-time';
import { QGSegment } from '@/components/qg-segment';
import { QGCollapse, QGDeleteRow } from '@/components/qg-rows';
import { deleteWithUndo, usePendingDeletes } from '@/lib/undo';
import { cn } from '@/lib/utils';
import { WalletView } from '@/features/wallet/wallet-view';
import { useDeleteExpense, useExpenseMonth, useSaveExpense } from './api';
import { isMonth, monthLabel, monthName, shiftMonth, shortMonthLabel } from './months';
import { QGEmpty } from '@/components/qg-motion';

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

      <QGSegment
        tabs
        className="w-fit"
        label="Origine delle spese"
        options={[
          { value: 'qg', label: 'QG' },
          { value: 'wallet', label: 'Wallet' },
        ]}
        value={view}
        onChange={showView}
      />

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
  const maxCategory = Math.max(
    1,
    ...summary.byCategory.flatMap((item) => [item.totalCents, item.previousCents]),
  );
  const current = summary.month === romeToday().slice(0, 7);
  const before = monthName(shiftMonth(summary.month, -1));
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
            <div className="mt-2">
              <MonthStory summary={summary} current={current} before={before} />
            </div>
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
              <BarsLegend
                now={monthName(summary.month)}
                before={current ? `${before}, stessi giorni` : before}
              />
            </CardHeader>
            <CardContent>
              <ul className="space-y-3">
                {summary.byCategory.map((item) => (
                  <li key={item.category} className="space-y-1">
                    <div className="flex justify-between gap-2 text-sm">
                      <span className="min-w-0 truncate">{item.category}</span>
                      <span className="shrink-0 text-right qg-num">
                        <Sensitive>{formatEuro(item.totalCents)}</Sensitive>
                        <span className="block text-xs text-muted-foreground">
                          prima <Sensitive>{formatEuro(item.previousCents)}</Sensitive>
                        </span>
                      </span>
                    </div>
                    <DoubleBar
                      value={item.totalCents}
                      previous={item.previousCents}
                      max={maxCategory}
                    />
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

/** «24 spese, 12,00 € in meno di novembre negli stessi giorni. Soprattutto Cibo (40%).» */
function MonthStory({
  summary,
  current,
  before,
}: {
  summary: ExpenseMonth;
  current: boolean;
  before: string;
}) {
  const { totalCents, previousPeriodCents, byCategory, expenses } = summary;
  const top = totalCents > 0 ? byCategory[0] : undefined;
  // What grew most, among what was there before too: a new category has nothing to compare with.
  const grown = byCategory
    .filter((item) => item.previousCents > 0 && item.totalCents > item.previousCents)
    .sort((a, b) => b.totalCents - b.previousCents - (a.totalCents - a.previousCents))[0];
  return (
    <Story>
      <strong>{expenses.length === 1 ? '1 spesa' : `${String(expenses.length)} spese`}</strong>
      {previousPeriodCents > 0 && (
        <>
          , <EuroDifference cents={totalCents - previousPeriodCents} than={before} />
          {current && ' negli stessi giorni'}
        </>
      )}
      .
      {top && (
        <>
          {' '}
          Soprattutto <strong>{top.category}</strong> (
          {Math.round((top.totalCents / totalCents) * 100)}%)
          {grown === top && (
            <>
              , anche la voce cresciuta di più:{' '}
              <strong>
                <Sensitive>{formatEuro(grown.totalCents - grown.previousCents)}</Sensitive> in più
              </strong>
            </>
          )}
          .
        </>
      )}
      {grown && grown !== top && (
        <>
          {' '}
          La voce cresciuta di più è <strong>{grown.category}</strong>:{' '}
          <Sensitive>{formatEuro(grown.totalCents - grown.previousCents)}</Sensitive> in più.
        </>
      )}
    </Story>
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
          {trend.map((item, index) => (
            <li
              key={item.month}
              className="flex h-full flex-1 flex-col items-center justify-end gap-1"
            >
              <span className="sr-only">
                {monthLabel(item.month)}: <Sensitive>{formatEuro(item.totalCents)}</Sensitive>
              </span>
              <span
                className={cn(
                  'mx-auto w-full max-w-8 rounded-t-sm',
                  // The month on the page in colour, the ones before in grey.
                  index === trend.length - 1 ? 'bg-primary' : 'bg-muted-foreground/40',
                )}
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
  const key = `expense:${String(expense.id)}`;
  const deleting = usePendingDeletes().has(key);
  const label = `${formatEuro(expense.amountCents)} in ${expense.category}`;
  const erase = () =>
    deleteWithUndo(key, `Spesa in ${expense.category} eliminata.`, () =>
      remove.mutateAsync(expense.id),
    );
  return (
    <QGCollapse as="li" closed={deleting}>
      <QGDeleteRow flat className="qg-row flex items-center gap-3 py-2" onDelete={erase}>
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
            <DropdownMenuItem variant="destructive" onSelect={() => void erase()}>
              <Trash2 aria-hidden />
              Elimina
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </QGDeleteRow>
    </QGCollapse>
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
  const afterSaved = useAfterSaved();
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
          afterSaved(onDone);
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
        <QGSaveButton type="submit" mutation={save}>
          {expense ? 'Salva' : 'Aggiungi'}
        </QGSaveButton>
      </DialogFooter>
    </form>
  );
}
