import { Monitor, Moon, Sun, type LucideIcon } from 'lucide-react';
import { useTheme, type ThemePreference } from '@/app/theme-context';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { cn } from '@/lib/utils';

const OPTIONS: { value: ThemePreference; label: string; description: string; icon: LucideIcon }[] =
  [
    { value: 'light', label: 'Chiaro', description: 'Sempre chiaro', icon: Sun },
    { value: 'dark', label: 'Scuro', description: 'Sempre scuro', icon: Moon },
    { value: 'system', label: 'Automatico', description: 'Segue il dispositivo', icon: Monitor },
  ];

export function AppearancePage() {
  const { preference, setPreference } = useTheme();
  return (
    <Card>
      <CardHeader>
        <CardTitle>Tema</CardTitle>
        <CardDescription>
          La scelta vale per questo dispositivo e resta salvata nel browser.
        </CardDescription>
      </CardHeader>
      <CardContent>
        <div role="radiogroup" aria-label="Tema" className="grid gap-3 sm:grid-cols-3">
          {OPTIONS.map(({ value, label, description, icon: Icon }) => {
            const checked = preference === value;
            return (
              <button
                key={value}
                type="button"
                role="radio"
                aria-checked={checked}
                onClick={() => setPreference(value)}
                className={cn(
                  'flex items-center gap-3 rounded-lg border p-4 text-left transition-colors',
                  'focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none',
                  checked ? 'border-primary bg-accent' : 'hover:bg-accent/50',
                )}
              >
                <Icon className="size-5" aria-hidden />
                <span>
                  <span className="block font-medium">{label}</span>
                  <span className="block text-xs text-muted-foreground">{description}</span>
                </span>
              </button>
            );
          })}
        </div>
      </CardContent>
    </Card>
  );
}
