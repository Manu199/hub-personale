import { Check, Copy, Link2, Pencil, Plus, RefreshCw, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { toast } from 'sonner';
import type { IcsFeed, IcsFeedInput } from '@qg/shared';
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
  useCalendars,
  useCreateFeed,
  useFeeds,
  useRegenerateFeed,
  useRevokeFeed,
  useUpdateFeed,
} from '@/features/calendar/api';
import { errorMessage } from '@/lib/api';
import { formatRelative } from '@/lib/format';
import { IconSwap } from '@/lib/motion';
import { QGAnimatedMark, QGSaving } from '@/components/qg-motion';

/** Private .ics addresses to subscribe to from the phone's calendar app. */
export function CalendarFeedsPage() {
  const feeds = useFeeds();
  const calendars = useCalendars();
  const regenerate = useRegenerateFeed();
  const revoke = useRevokeFeed();
  const [editing, setEditing] = useState<IcsFeed | 'new' | null>(null);
  const [revoking, setRevoking] = useState<IcsFeed | null>(null);
  const [created, setCreated] = useState<string | null>(null);
  const calendarNames = new Map(
    (calendars.data ?? []).map((calendar) => [calendar.id, calendar.name]),
  );

  return (
    <div className="space-y-4">
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Link2 className="size-4" aria-hidden />
            Feed per il calendario del telefono
          </CardTitle>
          <CardDescription>
            Un indirizzo privato (sola lettura) che il calendario dell’iPhone, Google Calendar o
            Thunderbird possono «sottoscrivere» per mostrare i tuoi eventi. Chi conosce l’indirizzo
            vede il calendario: non condividerlo, e se pensi che sia finito nelle mani sbagliate
            generane uno nuovo.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <Button onClick={() => setEditing('new')}>
            <Plus aria-hidden />
            Nuovo feed
          </Button>
        </CardContent>
      </Card>

      <QueryState query={feeds} label="i feed">
        {(list) =>
          list.length === 0 ? (
            <div className="flex flex-col items-center gap-3 rounded-xl border border-dashed py-10 text-center text-sm text-muted-foreground">
              <QGAnimatedMark variant="idle" size={36} />
              <p>Nessun feed attivo.</p>
            </div>
          ) : (
            <ul className="divide-y rounded-xl border bg-card">
              {list.map((feed) => (
                <li key={feed.id} className="flex flex-wrap items-center gap-3 p-3">
                  <div className="min-w-0 flex-1">
                    <p className="font-medium">{feed.name}</p>
                    <p className="text-xs text-muted-foreground">
                      {feed.calendarIds === null
                        ? 'Tutti i calendari'
                        : feed.calendarIds.length === 0
                          ? 'Nessun calendario'
                          : feed.calendarIds.map((id) => calendarNames.get(id) ?? '?').join(', ')}
                      {feed.includeTasks && ' · attività'}
                      {feed.hideDetails && ' · solo titoli e orari'}
                      {' · '}
                      {feed.lastAccessAt
                        ? `letto ${formatRelative(feed.lastAccessAt)}`
                        : 'mai letto'}
                    </p>
                  </div>
                  <Button
                    variant="ghost"
                    size="icon"
                    aria-label={`Modifica ${feed.name}`}
                    onClick={() => setEditing(feed)}
                  >
                    <Pencil aria-hidden />
                  </Button>
                  <Button
                    variant="outline"
                    size="sm"
                    disabled={regenerate.isPending}
                    onClick={() =>
                      regenerate.mutate(feed.id, {
                        onSuccess: (result) => setCreated(result.url),
                        onError: (error) => toast.error(errorMessage(error)),
                      })
                    }
                  >
                    <RefreshCw aria-hidden />
                    Nuovo indirizzo
                  </Button>
                  <Button
                    variant="ghost"
                    size="icon"
                    className="text-destructive hover:text-destructive"
                    aria-label={`Revoca ${feed.name}`}
                    onClick={() => setRevoking(feed)}
                  >
                    <Trash2 aria-hidden />
                  </Button>
                </li>
              ))}
            </ul>
          )
        }
      </QueryState>

      {editing && (
        <FeedDialog
          feed={editing === 'new' ? undefined : editing}
          onClose={() => setEditing(null)}
          onCreated={(url) => {
            setEditing(null);
            setCreated(url);
          }}
        />
      )}
      {created && <FeedUrlDialog url={created} onClose={() => setCreated(null)} />}
      <AlertDialog open={revoking !== null} onOpenChange={(open) => !open && setRevoking(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Revocare «{revoking?.name}»?</AlertDialogTitle>
            <AlertDialogDescription>
              L’indirizzo smette subito di funzionare: i calendari che lo usano non si aggiorneranno
              più.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Annulla</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => {
                if (!revoking) return;
                revoke.mutate(revoking.id, {
                  onSuccess: () => toast.success('Feed revocato.'),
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

function FeedDialog({
  feed,
  onClose,
  onCreated,
}: {
  feed?: IcsFeed | undefined;
  onClose: () => void;
  onCreated: (url: string) => void;
}) {
  const calendars = useCalendars();
  const create = useCreateFeed();
  const update = useUpdateFeed();
  const [form, setForm] = useState<IcsFeedInput>({
    name: feed?.name ?? 'Telefono',
    includeTasks: feed?.includeTasks ?? true,
    hideDetails: feed?.hideDetails ?? false,
    calendarIds: feed?.calendarIds ?? null,
  });
  const all = form.calendarIds === null;
  const pending = create.isPending || update.isPending;

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{feed ? 'Modifica feed' : 'Nuovo feed'}</DialogTitle>
          <DialogDescription>Scegli cosa pubblicare a questo indirizzo.</DialogDescription>
        </DialogHeader>
        <form
          className="space-y-4"
          onSubmit={(event) => {
            event.preventDefault();
            const input = { ...form, name: form.name.trim() };
            if (feed) {
              update.mutate(
                { id: feed.id, input },
                {
                  onSuccess: () => {
                    toast.success('Feed aggiornato.');
                    onClose();
                  },
                },
              );
            } else {
              create.mutate(input, { onSuccess: (result) => onCreated(result.url) });
            }
          }}
        >
          <Field id="feed-name" label="Nome" hint="Compare come nome del calendario sul telefono.">
            <Input
              id="feed-name"
              value={form.name}
              onChange={(event) => setForm({ ...form, name: event.target.value })}
              maxLength={60}
              required
            />
          </Field>
          <fieldset className="space-y-2">
            <legend className="text-sm font-medium">Calendari</legend>
            <div className="flex items-center gap-2">
              <Checkbox
                id="feed-all"
                checked={all}
                onCheckedChange={(checked) =>
                  setForm({
                    ...form,
                    calendarIds:
                      checked === true
                        ? null
                        : (calendars.data ?? []).map((calendar) => calendar.id),
                  })
                }
              />
              <Label htmlFor="feed-all" className="font-normal">
                Tutti, anche quelli che creerai
              </Label>
            </div>
            {!all && (
              <div className="ml-6 space-y-2">
                {(calendars.data ?? []).map((calendar) => {
                  const checked = form.calendarIds?.includes(calendar.id) ?? false;
                  return (
                    <div key={calendar.id} className="flex items-center gap-2">
                      <Checkbox
                        id={`feed-calendar-${String(calendar.id)}`}
                        checked={checked}
                        onCheckedChange={(value) => {
                          const current = form.calendarIds ?? [];
                          setForm({
                            ...form,
                            calendarIds:
                              value === true
                                ? [...current, calendar.id]
                                : current.filter((id) => id !== calendar.id),
                          });
                        }}
                      />
                      <Label
                        htmlFor={`feed-calendar-${String(calendar.id)}`}
                        className="font-normal"
                      >
                        <span
                          className="size-2.5 rounded-full"
                          style={{ backgroundColor: calendar.color }}
                          aria-hidden
                        />
                        {calendar.name}
                      </Label>
                    </div>
                  );
                })}
              </div>
            )}
          </fieldset>
          <div className="flex items-start gap-2">
            <Checkbox
              id="feed-tasks"
              checked={form.includeTasks}
              onCheckedChange={(checked) => setForm({ ...form, includeTasks: checked === true })}
            />
            <Label htmlFor="feed-tasks" className="leading-snug font-normal">
              Includi le attività con scadenza
            </Label>
          </div>
          <div className="flex items-start gap-2">
            <Checkbox
              id="feed-hide"
              checked={form.hideDetails}
              onCheckedChange={(checked) => setForm({ ...form, hideDetails: checked === true })}
            />
            <Label htmlFor="feed-hide" className="leading-snug font-normal">
              Solo titoli e orari (niente descrizioni e luoghi)
            </Label>
          </div>
          <FormError error={create.error ?? update.error} />
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose}>
              Annulla
            </Button>
            <Button
              type="submit"
              disabled={pending || form.name.trim() === '' || (form.calendarIds?.length ?? 1) === 0}
            >
              {pending && <QGSaving />}
              {feed ? 'Salva' : 'Crea'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

/** Shows a feed address once (only its hash is stored, it cannot be shown again). */
function FeedUrlDialog({ url, onClose }: { url: string; onClose: () => void }) {
  const [copied, setCopied] = useState(false);
  const webcal = url.replace(/^https?:/, 'webcal:');
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Indirizzo del feed</DialogTitle>
          <DialogDescription>
            Copialo adesso: per sicurezza non viene salvato e non potrà essere mostrato di nuovo
            (puoi sempre generarne uno nuovo).
          </DialogDescription>
        </DialogHeader>
        <div className="flex gap-2">
          <Input
            value={url}
            readOnly
            aria-label="Indirizzo del feed"
            onFocus={(event) => event.target.select()}
          />
          <Button
            variant="outline"
            size="icon"
            aria-label="Copia l’indirizzo"
            onClick={() => {
              void navigator.clipboard.writeText(url).then(
                () => {
                  setCopied(true);
                  toast.success('Indirizzo copiato.');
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
        <ul className="list-disc space-y-1 pl-5 text-sm text-muted-foreground">
          <li>
            <strong className="text-foreground">iPhone</strong>: apri{' '}
            <a href={webcal} className="text-primary underline">
              questo link
            </a>{' '}
            dal telefono, oppure Impostazioni → Calendario → Account → Aggiungi account → Altro →
            Aggiungi calendario sottoscritto.
          </li>
          <li>
            <strong className="text-foreground">Google Calendar</strong>: dal computer, Altri
            calendari → + → Da URL. Google lo aggiorna ogni qualche ora.
          </li>
        </ul>
        <DialogFooter>
          <Button onClick={onClose}>Fatto</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
