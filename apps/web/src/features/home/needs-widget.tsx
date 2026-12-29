import { GraduationCap, HandHelping, ListChecks, ServerCrash, type LucideIcon } from 'lucide-react';
import type { ReactNode } from 'react';
import { Link } from 'react-router';
import type { HomeData, TaskOccurrence } from '@qg/shared';
import { QGCollapse } from '@/components/qg-rows';
import { Button } from '@/components/ui/button';
import { useTickOff } from '@/features/tasks/use-tick-off';
import { formatCalendarDate } from '@/lib/format';
import { Empty, IconChip, WidgetCard } from './widget-card';

/** Late to-dos listed one by one; the others are counted in a last row. */
const TASKS_SHOWN = 3;

/** «Tocca a te»: only what waits for the owner, each with the button that settles it. */
export function NeedsWidget({ home }: { home: HomeData }) {
  const { overdue } = home.tasks;
  const { down } = home.homelab;
  const { review } = home;
  const more = overdue.length - TASKS_SHOWN;
  const nothing = overdue.length === 0 && down.length === 0 && review.total === 0;
  return (
    <WidgetCard title="Tocca a te" icon={HandHelping}>
      {nothing ? (
        <Empty>Tutto a posto: niente ti aspetta.</Empty>
      ) : (
        <ul className="-my-1 divide-y">
          {down.length > 0 && (
            <NeedRow
              icon={ServerCrash}
              title={
                down.length === 1
                  ? '1 servizio non risponde'
                  : `${String(down.length)} servizi non rispondono`
              }
              detail={down.join(', ')}
              action={<GoTo to="/homelab" label="Controlla" about="i servizi" />}
            />
          )}
          {overdue.slice(0, TASKS_SHOWN).map((task) => (
            <LateTask key={task.key} task={task} />
          ))}
          {more > 0 && (
            <NeedRow
              icon={ListChecks}
              title={
                more === 1 ? 'Un’altra attività in ritardo' : `Altre ${String(more)} in ritardo`
              }
              action={<GoTo to="/attivita" label="Vedi" about="le attività in ritardo" />}
            />
          )}
          {review.total > 0 && (
            <NeedRow
              icon={GraduationCap}
              title={
                review.total === 1
                  ? '1 scheda da ripassare'
                  : `${String(review.total)} schede da ripassare`
              }
              action={<GoTo to="/ripasso" label="Ripassa" about="le schede" />}
            />
          )}
        </ul>
      )}
    </WidgetCard>
  );
}

function GoTo({ to, label, about }: { to: string; label: string; about: string }) {
  return (
    <Button variant="outline" size="sm" asChild>
      <Link to={to}>
        {label}
        <span className="sr-only"> {about}</span>
      </Link>
    </Button>
  );
}

function NeedRow({
  icon,
  title,
  detail,
  action,
}: {
  icon: LucideIcon;
  title: string;
  detail?: string;
  action: ReactNode;
}) {
  return (
    <li className="flex items-center gap-3 py-2.5">
      <NeedText icon={icon} title={title} detail={detail} />
      {action}
    </li>
  );
}

function NeedText({
  icon,
  title,
  detail,
}: {
  icon: LucideIcon;
  title: ReactNode;
  detail: string | undefined;
}) {
  return (
    <>
      <IconChip icon={icon} />
      <span className="min-w-0 flex-1">
        <span className="block text-sm font-medium break-words">{title}</span>
        {detail && <span className="qg-num block text-xs text-muted-foreground">{detail}</span>}
      </span>
    </>
  );
}

function LateTask({ task }: { task: TaskOccurrence }) {
  const tick = useTickOff();
  return (
    <QGCollapse as="li" closed={tick.folded}>
      <span className="flex items-center gap-3 py-2.5">
        <NeedText
          icon={ListChecks}
          title={
            <span className={tick.ticked ? 'qg-strike is-done' : 'qg-strike'}>{task.title}</span>
          }
          detail={`Scaduta ${formatCalendarDate(task.start.slice(0, 10))}`}
        />
        <Button
          variant="outline"
          size="sm"
          disabled={tick.pending || tick.ticked}
          aria-label={`Segna «${task.title}» come fatta`}
          onClick={() => {
            tick.setCompleted(task.uid, true, task.title);
          }}
        >
          Fatta
        </Button>
      </span>
    </QGCollapse>
  );
}
