import { useTheme } from '@/app/theme-context';
import { STYLE_OPTIONS, THEME_OPTIONS } from '@/app/theme-options';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { cn } from '@/lib/utils';

export function AppearancePage() {
  const { preference, setPreference, style, setStyle } = useTheme();
  return (
    <div className="space-y-4">
      <Card>
        <CardHeader>
          <CardTitle>Stile</CardTitle>
          <CardDescription>
            La forma di schede, bottoni e barre. Va con ogni tema e vale solo per questo
            dispositivo.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <div role="radiogroup" aria-label="Stile" className="grid gap-3 sm:grid-cols-2">
            {STYLE_OPTIONS.map(({ value, label, description }) => {
              const checked = style === value;
              return (
                <button
                  key={value}
                  type="button"
                  role="radio"
                  aria-checked={checked}
                  onClick={(event) => setStyle(value, event)}
                  className={cn(
                    'grid gap-3 rounded-lg border p-3 text-left transition-colors',
                    'focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none',
                    checked ? 'border-primary bg-accent' : 'hover:bg-accent/50',
                  )}
                >
                  <span className="qg-style-preview" data-preview={value} aria-hidden>
                    <i />
                    <i />
                    <i />
                  </span>
                  <span className="px-1 pb-1">
                    <span className="block font-medium">{label}</span>
                    <span className="block text-xs text-muted-foreground">{description}</span>
                  </span>
                </button>
              );
            })}
          </div>
        </CardContent>
      </Card>
      <Card>
        <CardHeader>
          <CardTitle>Tema</CardTitle>
          <CardDescription>Vale solo per questo dispositivo.</CardDescription>
        </CardHeader>
        <CardContent>
          <div
            role="radiogroup"
            aria-label="Tema"
            className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4"
          >
            {THEME_OPTIONS.map(({ value, label, description, icon: Icon }) => {
              const checked = preference === value;
              return (
                <button
                  key={value}
                  type="button"
                  role="radio"
                  aria-checked={checked}
                  onClick={(event) => setPreference(value, event)}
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
    </div>
  );
}
