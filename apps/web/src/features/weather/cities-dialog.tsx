import { ArrowDown, ArrowUp, Plus, Search, X } from 'lucide-react';
import { useState } from 'react';
import { DEFAULT_WEATHER_PLACE } from '@qg/shared';
import { FormError } from '@/components/form-error';
import { QGSaving } from '@/components/qg-motion';
import { SortableList } from '@/components/sortable-list';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { moved } from '@/lib/moved';
import { useDebounced } from '@/lib/use-debounced';
import {
  useAddCity,
  useCitySearch,
  useRemoveCity,
  useReorderPlaces,
  useShowOnHome,
  useWeatherPlaces,
} from './api';

/** Cities of the «Meteo» page: search and add, remove, choose the ones shown on the Home. */
export function CitiesDialog({
  onClose,
  onAdded,
  onRemoved,
}: {
  onClose: () => void;
  onAdded: (id: string) => void;
  onRemoved: (id: string) => void;
}) {
  const places = useWeatherPlaces();
  const [text, setText] = useState('');
  const query = useDebounced(text.trim(), 300);
  const search = useCitySearch(query);
  const add = useAddCity();
  const show = useShowOnHome();
  const remove = useRemoveCity();
  const reorder = useReorderPlaces();
  const list = places.data ?? [];
  const ids = list.map((place) => place.id);

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Città</DialogTitle>
          <DialogDescription>
            Aggiungi le città che ti interessano e spunta quelle da mostrare nella Home. Tieni
            premuto e trascina per cambiare l&apos;ordine: nella Home la prima è in grande.
          </DialogDescription>
        </DialogHeader>

        <SortableList
          items={list}
          getId={(place) => place.id}
          onReorder={(next) => reorder.mutateAsync(next.map((place) => place.id))}
          className="divide-y"
          rowClassName="flex min-h-12 items-center gap-1 py-1.5"
          aria-label="Le tue città"
        >
          {(place, index) => (
            <>
              <label
                htmlFor={`city-${place.id}`}
                className="flex min-w-0 flex-1 items-center gap-3 py-1"
              >
                <Checkbox
                  id={`city-${place.id}`}
                  checked={place.onHome}
                  disabled={show.isPending}
                  aria-label={`Mostra ${place.name} nella Home`}
                  onCheckedChange={(checked) =>
                    show.mutate({ id: place.id, onHome: checked === true })
                  }
                />
                <span className="min-w-0">
                  <span className="block truncate font-medium">{place.name}</span>
                  <span className="block truncate text-xs text-muted-foreground">
                    {place.id === DEFAULT_WEATHER_PLACE ? 'Posizione principale' : place.region}
                  </span>
                </span>
              </label>
              {list.length > 1 && (
                <>
                  <Button
                    variant="ghost"
                    size="icon"
                    aria-label={`Sposta su ${place.name}`}
                    disabled={index === 0 || reorder.isPending}
                    onClick={() => reorder.mutate(moved(ids, index, -1))}
                  >
                    <ArrowUp aria-hidden />
                  </Button>
                  <Button
                    variant="ghost"
                    size="icon"
                    aria-label={`Sposta giù ${place.name}`}
                    disabled={index === list.length - 1 || reorder.isPending}
                    onClick={() => reorder.mutate(moved(ids, index, 1))}
                  >
                    <ArrowDown aria-hidden />
                  </Button>
                </>
              )}
              {place.id !== DEFAULT_WEATHER_PLACE && (
                <Button
                  variant="ghost"
                  size="icon"
                  aria-label={`Togli ${place.name}`}
                  disabled={remove.isPending}
                  onClick={() =>
                    remove.mutate(place.id, {
                      onSuccess: () => {
                        onRemoved(place.id);
                      },
                    })
                  }
                >
                  <X aria-hidden />
                </Button>
              )}
            </>
          )}
        </SortableList>
        <FormError error={show.error ?? remove.error ?? reorder.error} />

        <div className="relative">
          <Search
            className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground"
            aria-hidden
          />
          <Input
            type="search"
            value={text}
            onChange={(event) => setText(event.target.value)}
            placeholder="Cerca una città da aggiungere…"
            aria-label="Cerca una città"
            className="pl-9"
          />
        </div>
        <FormError error={search.error ?? add.error} />
        {query.length >= 2 && search.data?.length === 0 && (
          <p className="text-sm text-muted-foreground">Nessuna città con questo nome.</p>
        )}
        {query.length >= 2 && search.data && search.data.length > 0 && (
          <ul className="space-y-1" aria-label="Città trovate">
            {search.data.map((city) => {
              const added = list.some((place) => place.id === city.id);
              const adding = add.isPending && add.variables.id === city.id;
              return (
                <li key={city.id}>
                  <Button
                    variant="ghost"
                    className="h-auto min-h-11 w-full justify-start text-left whitespace-normal"
                    disabled={added || add.isPending}
                    onClick={() =>
                      add.mutate(city, {
                        onSuccess: () => {
                          setText('');
                          onAdded(city.id);
                        },
                      })
                    }
                  >
                    {adding ? <QGSaving /> : <Plus aria-hidden />}
                    <span>
                      {city.name}
                      <span className="block text-xs text-muted-foreground">
                        {added ? 'Già aggiunta' : city.region}
                      </span>
                    </span>
                  </Button>
                </li>
              );
            })}
          </ul>
        )}
      </DialogContent>
    </Dialog>
  );
}
