import { CardsSkeleton } from '@/components/skeletons';
import { toast } from 'sonner';
import { QueryState } from '@/components/query-state';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { useHome } from '@/features/home/api';
import { NameForm } from '@/features/home/name-form';
import { HomeLayouts } from './home-layouts';

/** The greeting's name and the layouts of the Home. */
export function HomeWidgetsPage() {
  const home = useHome();
  return (
    <QueryState
      query={home}
      label="le impostazioni della Home"
      skeleton={<CardsSkeleton cards={2} lines={4} className="space-y-6" />}
    >
      {(data) => (
        <div className="space-y-6">
          <Card>
            <CardHeader>
              <CardTitle>Saluto</CardTitle>
              <CardDescription>Il nome con cui ti saluta la Home.</CardDescription>
            </CardHeader>
            <CardContent>
              <NameForm
                key={data.userName ?? ''}
                initial={data.userName ?? ''}
                onSaved={() => toast.success('Nome salvato.')}
              />
            </CardContent>
          </Card>
          <HomeLayouts home={data} />
        </div>
      )}
    </QueryState>
  );
}
