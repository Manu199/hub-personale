import { ArrowDown, ArrowUp, Pencil, Plus, Trash2 } from 'lucide-react';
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
import { QGCopyButton } from '@/components/qg-copy-button';
import { QGSaving } from '@/components/qg-motion';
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
import { QGSaveButton } from '@/components/qg-save-button';
import { useAfterSaved } from '@/lib/use-after-saved';
import { moved } from '@/lib/moved';
import { deleteWithUndo, usePendingDeletes } from '@/lib/undo';
import { errorMessage } from '@/lib/api';

const showError = (error: unknown) => toast.error(errorMessage(error));

/** The layouts of the Home: the main one and a profile per device or screen. */
export function HomeLayouts({ home }: { home: HomeData }) {
  const device = useDeviceProfile();
  const inUse = home.profiles.some((profile) => profile.id === device) ? device : null;
  const [chosen, setChosen] = useState<string | null>(inUse);
  const [naming, setNaming] = useState<'new' | 'rename' | null>(null);
  const deleting = usePendingDeletes();
  const remove = useDeleteProfile();
  const profiles = home.profiles.filter((item) => !deleting.has(`profile:${item.id}`));
  const profile = profiles.find((item) => item.id === chosen) ?? null;
  const id = profile?.id ?? null;

  const deleteProfile = (target: HomeProfile) => {
    void deleteWithUndo(`profile:${target.id}`, `Profilo «${target.name}» eliminato.`, async () => {
      await remove.mutateAsync(target.id);
      if (device === target.id) setDeviceProfile(null);
      setChosen((current) => (current === target.id ? null : current));
    });
  };

  return (
    <>
      <Card>
        <CardHeader>
          <CardTitle>Home</CardTitle>
          <CardDescription>
            Cosa vedere e in che ordine. Con i profili ogni dispositivo ha la sua Home.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="flex flex-wrap gap-2" role="group" aria-label="Profili della Home">
            {[{ id: null, name: 'Principale' }, ...profiles].map((item) => (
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
                  onClick={() => deleteProfile(profile)}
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
              {forScreen && (widget.id === 'week' || widget.id === 'needs') && (
                <p className="text-xs text-muted-foreground">
                  Dal link riassume solo i riquadri accesi
                </p>
              )}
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
  return (
    <Card>
      <CardHeader>
        <CardTitle>Link per uno schermo</CardTitle>
        <CardDescription>
          «{profile.name}» a tutto schermo, per la TV o un salvaschermo. Si apre senza password: chi
          ha il link vede i riquadri accesi, mai il diario.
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
              <QGCopyButton text={url} label="Copia il link" />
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
      rename.mutate({ id: profile.id, name }, { onSuccess: () => afterSaved(onClose) });
      return;
    }
    create.mutate(name, {
      onSuccess: ({ profiles }) => {
        const added = profiles.at(-1);
        if (added) onCreated(added.id);
        afterSaved(onClose);
      },
    });
  };
  const afterSaved = useAfterSaved();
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
            <QGSaveButton
              type="submit"
              mutation={profile ? rename : create}
              disabled={name.trim() === ''}
            >
              {profile ? 'Salva' : 'Crea'}
            </QGSaveButton>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
