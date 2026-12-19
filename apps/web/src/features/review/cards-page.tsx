import { Search } from 'lucide-react';
import { useState } from 'react';
import { QueryState } from '@/components/query-state';
import { Input } from '@/components/ui/input';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { useTags } from '@/features/diary/api';
import { useDebounced } from '@/lib/use-debounced';
import { useCards, type CardFilter } from './api';
import { CardList } from './card-list';
import { QGAnimatedMark } from '@/components/qg-motion';

const ALL_TAGS = '__all';

/** Every card, searchable and filtered by tag. New cards are made from the diary entries. */
export function CardsPage() {
  const [search, setSearch] = useState('');
  const [tag, setTag] = useState<string | null>(null);
  const q = useDebounced(search.trim(), 300);
  const filter: CardFilter = {
    ...(q ? { q } : {}),
    ...(tag ? { tag } : {}),
  };
  const cards = useCards(filter);
  const tags = useTags();

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-2">
        <div className="relative min-w-48 flex-1">
          <Search
            className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground"
            aria-hidden
          />
          <Input
            type="search"
            aria-label="Cerca nelle schede"
            placeholder="Cerca nelle schede"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            className="pl-9"
          />
        </div>
        <Select
          value={tag ?? ALL_TAGS}
          onValueChange={(value) => setTag(value === ALL_TAGS ? null : value)}
        >
          <SelectTrigger className="w-48" aria-label="Filtra per tag">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value={ALL_TAGS}>Tutti i tag</SelectItem>
            {tags.data?.map((item) => (
              <SelectItem key={item.path} value={item.path}>
                #{item.path}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>
      <QueryState query={cards} label="le schede">
        {(list) =>
          list.length === 0 ? (
            <div className="flex flex-col items-center gap-3 rounded-xl border border-dashed px-4 py-10 text-center text-sm text-muted-foreground">
              <QGAnimatedMark variant="idle" size={36} />
              <p>
                {q || tag
                  ? 'Nessuna scheda corrisponde alla ricerca.'
                  : 'Nessuna scheda. Apri una voce di una categoria con il ripasso attivo e premi «Nuova scheda».'}
              </p>
            </div>
          ) : (
            <>
              <p className="text-sm text-muted-foreground">
                {list.length === 1 ? '1 scheda' : `${String(list.length)} schede`}
              </p>
              <CardList cards={list} showEntry />
            </>
          )
        }
      </QueryState>
    </div>
  );
}
