import type { Category } from '@qg/shared';
import { cn } from '@/lib/utils';
import { CATEGORY_ICON_COMPONENTS } from './category-icons';

/** The category's icon in its own colour (decorative: the name is always shown next to it). */
export function CategoryIcon({
  category,
  className,
}: {
  category: Pick<Category, 'icon' | 'color'>;
  className?: string;
}) {
  const Icon = CATEGORY_ICON_COMPONENTS[category.icon];
  return (
    <Icon
      className={cn('size-4 shrink-0', className)}
      style={{ color: category.color }}
      aria-hidden
    />
  );
}
