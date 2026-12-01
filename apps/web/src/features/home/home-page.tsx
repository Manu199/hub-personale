import { ArrowRight, CalendarDays, ShieldAlert } from 'lucide-react';
import { Link } from 'react-router';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { useSecurityStatus } from '@/features/auth/api';
import { formatLongDate, formatTime, greetingFor } from '@/lib/format';
import { useNow } from '@/lib/use-now';

/** "Oggi": the landing page. Each module adds its own actionable widget here as it ships. */
export function HomePage() {
  const now = useNow();
  const security = useSecurityStatus();

  return (
    <div className="space-y-6">
      <header className="flex flex-wrap items-end justify-between gap-2">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">{greetingFor(now)}</h1>
          <p className="text-muted-foreground first-letter:uppercase">{formatLongDate(now)}</p>
        </div>
        <p
          className="text-3xl font-semibold tabular-nums"
          aria-label={`Sono le ${formatTime(now)}`}
        >
          {formatTime(now)}
        </p>
      </header>

      {security.data && !security.data.totpEnabled && (
        <Card className="border-amber-500/40 bg-amber-500/5">
          <CardHeader className="flex flex-row items-start gap-3">
            <ShieldAlert className="mt-0.5 size-5 shrink-0 text-amber-600" aria-hidden />
            <div className="space-y-1">
              <CardTitle>Proteggi l&apos;accesso</CardTitle>
              <CardDescription>
                Il sito è raggiungibile da internet: attiva la verifica in due passaggi, così una
                password rubata non basta per entrare.
              </CardDescription>
            </div>
          </CardHeader>
          <CardContent>
            <Button asChild>
              <Link to="/impostazioni/sicurezza">
                Attiva la verifica in due passaggi
                <ArrowRight aria-hidden />
              </Link>
            </Button>
          </CardContent>
        </Card>
      )}

      <Card className="border-dashed">
        <CardContent className="flex flex-col items-center gap-3 py-10 text-center">
          <span className="flex size-12 items-center justify-center rounded-full bg-muted text-muted-foreground">
            <CalendarDays className="size-6" aria-hidden />
          </span>
          <div className="space-y-1">
            <h2 className="font-medium">La tua giornata, in un colpo d&apos;occhio</h2>
            <p className="max-w-md text-sm text-muted-foreground">
              Impegni, cose da fare, abitudini, schede da ripassare e mercati compariranno qui man
              mano che attiverai i moduli.
            </p>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
