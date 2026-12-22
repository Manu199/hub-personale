import { ArrowDown, ArrowUp, Copy, Pencil, Plus, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { toast } from 'sonner';
import {
  HOME_WIDGET_LABELS,
  SCREEN_WIDGET_IDS,
  type HomeData,
  type HomeProfile,
  type HomeWidget,
} from '@qg/shared';
import { FormError } from '@/components/form-error';
import { QGSaving } from '@/components/qg-motion';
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
import { SortableList } from '@/components/sortable-list';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Checkbox } from '@/components/ui/checkbox';
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  useCreateProfile,
  useCreateProfileLink,
  useDeleteProfile,
  useRenameProfile,
  useRevokeProfileLink,
  useSaveHomeWidgets,
} from '@/features/home/api';
import { profileWidgets, setDeviceProfile, useDeviceProfile } from '@/features/home/device-profile';
import { moved } from '@/lib/moved';
import { errorMessage } from '@/lib/api';

const showError = (error: unknown) => toast.error(errorMessage(error));

/** The layouts of the Home: the main one and a profile per device or screen. */
export function HomeLayouts({ home }: { home: HomeData }) {
  const device = useDeviceProfile();
  const inUse = home.profiles.some((profile) => profile.id === device) ? device : null;
  const [chosen, setChosen] = useState<string | null>(inUse);
  const [naming, setNaming] = useState<'new' | 'rename' | null>(null);
  const [deleting, setDeleting] = useState(false);
  const remove = useDeleteProfile();
  const profile = home.profiles.find((item) => item.id === chosen) ?? null;
  const id = profile?.id ?? null;

  const deleteProfile = (target: HomeProfile) => {
    remove
      .mutateAsync(target.id)
      .then(() => {
        if (device === target.id) setDeviceProfile(null);
        setChosen(null);
      })
      .catch(showError);
  };

  return (
    <>
      <Card>
        <CardHeader>
          <CardTitle>Home</CardTitle>
          <CardDescription>
            Scegli cosa vedere nella pagina «Oggi» e in che ordine. Con i profili ogni dispositivo
            può avere la sua Home: i dati sono gli stessi, cambia solo cosa si vede.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="flex flex-wrap gap-2" role="group" aria-label="Profili della Home">
            {[{ id: null, name: 'Principale' }, ...home.profiles].map((item) => (
              <Button
                key={item.id ?? 'main'}
                variant={item.id === id ? 'default' : 'outline'}
                aria-pressed={item.id === id}
                onClick={() => setChosen(item.id)}
              >
                {item.name}
              </Button>
            ))}
            <Button variant="ghost" onClick={() => setNaming('new')}>
              <Plus aria-hidden />
              Nuovo profilo
            </Button>
          </div>

          <div className="flex min-h-9 flex-wrap items-center gap-2">
            <div className="flex-1">
              {id === inUse ? (
                <p className="text-sm text-muted-foreground">In uso su questo dispositivo.</p>
              ) : (
                <Button variant="outline" onClick={() => setDeviceProfile(id)}>
                  Usa su questo dispositivo
                </Button>
              )}
            </div>
            {profile && (
              <>
                <Button
                  variant="ghost"
                  size="icon"
                  aria-label={`Rinomina «${profile.name}»`}
                  onClick={() => setNaming('rename')}
                >
                  <Pencil aria-hidden />
                </Button>
                <Button
                  variant="ghost"
                  size="icon"
                  className="text-destructive hover:text-destructive"
                  aria-label={`Elimina «${profile.name}»`}
                  onClick={() => setDeleting(true)}
                >
                  <Trash2 aria-hidden />
                </Button>
              </>
            )}
          </div>

          <WidgetList
            profile={id}
            widgets={profileWidgets(home, id)}
            forScreen={profile?.hasLink === true}
          />
        </CardContent>
      </Card>

      {profile && <ScreenLink key={profile.id} profile={profile} />}

      {naming && (
        <NameDialog
          profile={naming === 'rename' ? profile : null}
          onClose={() => setNaming(null)}
          onCreated={setChosen}
        />
      )}
      {profile && (
        <AlertDialog open={deleting} onOpenChange={setDeleting}>
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>Eliminare «{profile.name}»?</AlertDialogTitle>
              <AlertDialogDescription>
                I dispositivi che lo usano tornano al profilo principale
                {profile.hasLink && ' e il suo link smette di funzionare'}.
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel>Annulla</AlertDialogCancel>
              <AlertDialogAction onClick={() => deleteProfile(profile)}>Elimina</AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      )}
    </>
  );
}

/** Saved at every change. */
function WidgetList({
  profile,
  widgets,
  forScreen,
}: {
  profile: string | null;
  widgets: HomeWidget[];
  /** The profile has a link: mark the boxes its screen never shows. */
  forScreen: boolean;
}) {
  const save = useSaveHomeWidgets();
  const apply = (next: HomeWidget[]) =>
    save.mutate({ profile, widgets: next }, { onError: showError });
  return (
    <SortableList
      items={widgets}
      getId={(widget) => widget.id}
      onReorder={(next) => save.mutateAsync({ profile, widgets: next })}
      className="divide-y rounded-lg border"
      rowClassName="flex items-center gap-3 px-3 py-2"
      aria-label="Riquadri della Home"
      hint
    >
      {(widget, index) => {
        const id = `widget-${widget.id}`;
        const label = HOME_WIDGET_LABELS[widget.id];
        const move = (delta: number) => apply(moved(widgets, index, delta));
        return (
          <>
            <Checkbox
              id={id}
              checked={widget.visible}
              disabled={save.isPending}
              onCheckedChange={(checked) =>
                apply(
                  widgets.map((item) =>
                    item.id === widget.id ? { ...item, visible: checked === true } : item,
                  ),
                )
              }
            />
            <div className="min-w-0 flex-1">
              <Label htmlFor={id} className="font-normal">
                {label}
              </Label>
              {forScreen && !SCREEN_WIDGET_IDS.includes(widget.id) && (
                <p className="text-xs text-muted-foreground">Non si vede dal link</p>
              )}
            </div>
            <Button
              variant="ghost"
              size="icon"
              aria-label={`Sposta su «${label}»`}
              disabled={index === 0 || save.isPending}
              onClick={() => move(-1)}
            >
              <ArrowUp aria-hidden />
            </Button>
            <Button
              variant="ghost"
              size="icon"
              aria-label={`Sposta giù «${label}»`}
              disabled={index === widgets.length - 1 || save.isPending}
              onClick={() => move(1)}
            >
              <ArrowDown aria-hidden />
            </Button>
          </>
        );
      }}
    </SortableList>
  );
}

/** The read-only link that shows a profile on a wall screen, a screensaver or a TV. */
function ScreenLink({ profile }: { profile: HomeProfile }) {
  const create = useCreateProfileLink();
  const revoke = useRevokeProfileLink();
  const [url, setUrl] = useState<string | null>(null);
  const copy = (value: string) => {
    navigator.clipboard.writeText(value).then(
      () => toast.success('Link copiato.'),
      () => toast.error('Copia non riuscita: seleziona il link e copialo a mano.'),
    );
  };
  return (
    <Card>
      <CardHeader>
        <CardTitle>Link per uno schermo</CardTitle>
        <CardDescription>
          Mostra «{profile.name}» a tutto schermo con l&apos;ora grande, senza password: per un
          salvaschermo, uno sfondo o la TV. Si può solo guardare e il diario non compare mai, ma chi
          ha il link vede tutti i riquadri accesi.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-3">
        {url !== null && (
          <div className="space-y-2">
            <Label htmlFor="screen-link">Copialo adesso: poi non si può più rivedere</Label>
            <div className="flex gap-2">
              <Input
                id="screen-link"
                readOnly
                value={url}
                onFocus={(event) => event.target.select()}
              />
              <Button
                variant="outline"
                size="icon"
                aria-label="Copia il link"
                onClick={() => copy(url)}
              >
                <Copy aria-hidden />
              </Button>
            </div>
          </div>
        )}
        <div className="flex flex-wrap gap-2">
          <Button
            variant={profile.hasLink ? 'outline' : 'default'}
            disabled={create.isPending || revoke.isPending}
            onClick={() =>
              create.mutate(profile.id, {
                onSuccess: ({ secret }) => setUrl(`${window.location.origin}/schermo#${secret}`),
              })
            }
          >
            {create.isPending && <QGSaving />}
            {profile.hasLink ? 'Crea un link nuovo' : 'Crea il link'}
          </Button>
          {profile.hasLink && (
            <Button
              variant="ghost"
              className="text-destructive hover:text-destructive"
              disabled={create.isPending || revoke.isPending}
              onClick={() => revoke.mutate(profile.id, { onSuccess: () => setUrl(null) })}
            >
              Togli il link
            </Button>
          )}
        </div>
        <p className="text-sm text-muted-foreground">
          {profile.hasLink
            ? 'Il link è attivo. Crearne uno nuovo o toglierlo blocca subito quello di prima.'
            : 'Creando il link si spengono spese, conti e ore di lavoro: se vuoi, riaccendili qui sopra.'}
        </p>
        <FormError error={create.error ?? revoke.error} />
      </CardContent>
    </Card>
  );
}

function NameDialog({
  profile,
  onClose,
  onCreated,
}: {
  /** Null for a new one. */
  profile: HomeProfile | null;
  onClose: () => void;
  onCreated: (id: string) => void;
}) {
  const [name, setName] = useState(profile?.name ?? '');
  const create = useCreateProfile();
  const rename = useRenameProfile();
  const submit = () => {
    if (profile) {
      rename.mutate({ id: profile.id, name }, { onSuccess: onClose });
      return;
    }
    create.mutate(name, {
      onSuccess: ({ profiles }) => {
        const added = profiles.at(-1);
        if (added) onCreated(added.id);
        onClose();
      },
    });
  };
  const pending = create.isPending || rename.isPending;
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent aria-describedby={undefined}>
        <DialogHeader>
          <DialogTitle>{profile ? 'Rinomina il profilo' : 'Nuovo profilo'}</DialogTitle>
        </DialogHeader>
        <form
          className="space-y-4"
          onSubmit={(event) => {
            event.preventDefault();
            submit();
          }}
        >
          <div className="space-y-2">
            <Label htmlFor="profile-name">Nome del profilo</Label>
            <Input
              id="profile-name"
              value={name}
              maxLength={40}
              placeholder="Telefono, PC, Schermo…"
              onChange={(event) => setName(event.target.value)}
            />
          </div>
          <FormError error={create.error ?? rename.error} />
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose}>
              Annulla
            </Button>
            <Button type="submit" disabled={pending || name.trim() === ''}>
              {pending && <QGSaving />}
              {profile ? 'Salva' : 'Crea'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
