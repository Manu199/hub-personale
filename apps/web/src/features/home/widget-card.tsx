import { ArrowRight, type LucideIcon } from 'lucide-react';
import { Link } from 'react-router';
import { QGAnimatedMark } from '@/components/qg-motion';
import { Button } from '@/components/ui/button';
import { Card, CardAction, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { cn } from '@/lib/utils';

/** A small icon on its own tile: what a card or a row is about, at a glance. */
export function IconChip({ icon: Icon }: { icon: LucideIcon }) {
  return (
    <span className="grid size-7 shrink-0 place-items-center rounded-lg bg-muted text-primary">
      <Icon className="size-4" aria-hidden />
    </span>
  );
}

export function WidgetCard({
  title,
  icon,
  link,
  action,
  children,
  className,
}: {
  title: string;
  icon: LucideIcon;
  link?: { to: string; label: string };
  /** A small button before the link. */
  action?: React.ReactNode;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <Card className={cn('gap-3', className)}>
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-base">
          <IconChip icon={icon} />
          <h2>{title}</h2>
        </CardTitle>
        {(link ?? action) && (
          <CardAction className="flex items-center gap-1">
            {action}
            {link && (
              <Button variant="ghost" size="sm" asChild>
                <Link to={link.to}>
                  {link.label}
                  <ArrowRight aria-hidden />
                </Link>
              </Button>
            )}
          </CardAction>
        )}
      </CardHeader>
      <CardContent>{children}</CardContent>
    </Card>
  );
}

export function Empty({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex items-center gap-3">
      <QGAnimatedMark variant="idle" size={22} />
      <p className="text-sm text-muted-foreground">{children}</p>
    </div>
  );
}
