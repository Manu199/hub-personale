import { RowsSkeleton } from '@/components/skeletons';
import { GraduationCap, Plus } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router';
import { QueryState } from '@/components/query-state';
import { Button } from '@/components/ui/button';
import { useCards } from './api';
import { CardDialog } from './card-dialog';
import { CardList } from './card-list';

/** The review cards made from an entry (only for categories with the review active). */
export function EntryCardsSection({ entryId }: { entryId: string }) {
  const cards = useCards({ entryId });
  const [creating, setCreating] = useState(false);

  return (
    <section className="space-y-3" aria-labelledby="entry-cards-title">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 id="entry-cards-title" className="flex items-center gap-2 font-medium">
          <GraduationCap className="size-4" aria-hidden />
          Schede di ripasso
        </h2>
        <div className="flex gap-2">
          {cards.data && cards.data.length > 0 && (
            <Button variant="ghost" size="sm" asChild>
              <Link to="/ripasso">Ripassa</Link>
            </Button>
          )}
          <Button variant="outline" size="sm" onClick={() => setCreating(true)}>
            <Plus aria-hidden />
            Nuova scheda
          </Button>
        </div>
      </div>
      <QueryState query={cards} label="le schede" skeleton={<RowsSkeleton rows={2} />}>
        {(list) =>
          list.length === 0 ? (
            <p className="text-sm text-muted-foreground">Nessuna scheda per questa voce.</p>
          ) : (
            <CardList cards={list} showEntry={false} />
          )
        }
      </QueryState>
      <CardDialog entryId={entryId} card={null} open={creating} onOpenChange={setCreating} />
    </section>
  );
}
