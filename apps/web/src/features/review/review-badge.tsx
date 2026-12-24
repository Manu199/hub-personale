import { QGBadge } from '@/components/qg-motion';
import { useReviewQueue } from './api';

/** Cards to review today, on the «Ripasso» section of the navigation: gone when there are none. */
export function ReviewBadge({ className }: { className?: string }) {
  const due = useReviewQueue(null).data?.counts.total ?? 0;
  return (
    <QGBadge
      count={due}
      label={due === 1 ? '1 scheda da ripassare' : `${String(due)} schede da ripassare`}
      {...(className ? { className } : {})}
    />
  );
}
