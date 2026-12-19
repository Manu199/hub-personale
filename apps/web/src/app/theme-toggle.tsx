import { cn } from '@/lib/utils';
import { useTheme } from './theme-context';
import { THEME_OPTIONS, themeName } from './theme-options';

/** Segmented control: light, sand, dark, or follow the device. */
export function ThemeToggle({ className }: { className?: string }) {
  const { preference, setPreference } = useTheme();
  return (
    <div
      role="group"
      aria-label="Tema"
      className={cn(
        'inline-flex items-center gap-0.5 rounded-lg border bg-muted/50 p-0.5',
        className,
      )}
    >
      {THEME_OPTIONS.map(({ value, label, icon: Icon }) => {
        const active = preference === value;
        return (
          <button
            key={value}
            type="button"
            title={themeName(label)}
            aria-label={themeName(label)}
            aria-pressed={active}
            onClick={() => setPreference(value)}
            className={cn(
              'inline-flex size-8 items-center justify-center rounded-md text-muted-foreground transition-colors',
              'hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none',
              active && 'bg-card text-foreground shadow-sm dark:bg-background',
            )}
          >
            <Icon className="size-4" aria-hidden />
          </button>
        );
      })}
    </div>
  );
}
