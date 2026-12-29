import { CalendarRange } from 'lucide-react';
import { Fragment, type ReactNode } from 'react';
import { formatEuro, formatWorkMinutes, type HomeData } from '@qg/shared';
import { Sensitive } from '@/components/sensitive';
import { TextSkeleton } from '@/components/skeletons';
import { EuroDifference, Story } from '@/components/story';
import { useWorkStatus, useWorkSummary } from '@/features/work/api';
import { WidgetCard } from './widget-card';

/** «Questa settimana hai lavorato 32 h, segnato 84 € di spese e completato 3 attività.» */
export function WeekWidget({ home }: { home: HomeData }) {
  const status = useWorkStatus();
  const work = useWorkSummary(status.data?.configured === true);
  // The hours come from Google and arrive later: one sentence at once, not one that grows.
  const waiting = status.isPending || (status.data?.configured === true && work.isPending);
  const { expensesCents, previousExpensesCents, tasksDone } = home.week;
  const minutes = work.data?.week.minutes ?? 0;

  const facts: { key: string; text: ReactNode }[] = [];
  if (minutes > 0) {
    facts.push({
      key: 'work',
      text: (
        <>
          lavorato{' '}
          <strong>
            <Sensitive>{formatWorkMinutes(minutes)} h</Sensitive>
          </strong>
        </>
      ),
    });
  }
  if (expensesCents > 0) {
    facts.push({
      key: 'expenses',
      text: (
        <>
          segnato{' '}
          <strong>
            <Sensitive>{formatEuro(expensesCents)}</Sensitive>
          </strong>{' '}
          di spese
        </>
      ),
    });
  }
  if (tasksDone > 0) {
    facts.push({
      key: 'tasks',
      text: (
        <>
          completato{' '}
          <strong>{tasksDone === 1 ? '1 attività' : `${String(tasksDone)} attività`}</strong>
        </>
      ),
    });
  }

  return (
    <WidgetCard title="La tua settimana" icon={CalendarRange}>
      {waiting ? (
        <TextSkeleton lines={3} />
      ) : (
        <div className="space-y-2">
          <Story large>
            {facts.length === 0 ? (
              'Settimana tranquilla finora: niente ore, spese o attività segnate.'
            ) : (
              <>
                Questa settimana hai{' '}
                {facts.map((fact, index) => (
                  <Fragment key={fact.key}>
                    {index === 0 ? '' : index === facts.length - 1 ? ' e ' : ', '}
                    {fact.text}
                  </Fragment>
                ))}
                .
              </>
            )}
          </Story>
          {expensesCents > 0 && previousExpensesCents > 0 && (
            <Story>
              Spese:{' '}
              <EuroDifference
                cents={expensesCents - previousExpensesCents}
                than="la settimana scorsa"
                of="della settimana scorsa"
              />{' '}
              negli stessi giorni.
            </Story>
          )}
        </div>
      )}
    </WidgetCard>
  );
}
