import { Home, RotateCcw } from 'lucide-react';
import { Link, isRouteErrorResponse, useRouteError } from 'react-router';
import { Button } from '@/components/ui/button';
import { QGSplash } from '@/components/qg-motion';

/** errorElement: errors thrown while loading or rendering a page. */
export function RouteError() {
  const error = useRouteError();
  return <ErrorView notFound={isRouteErrorResponse(error) && error.status === 404} />;
}

/** Catch-all route for URLs that match no page. */
export function NotFound() {
  return <ErrorView notFound />;
}

function ErrorView({ notFound }: { notFound: boolean }) {
  return (
    <div className="mx-auto flex max-w-md flex-col items-center gap-4 py-16 text-center">
      <QGSplash ready />
      <p className="text-5xl font-semibold text-muted-foreground tabular-nums">
        {notFound ? '404' : 'Ops'}
      </p>
      <h1 className="text-xl font-semibold">
        {notFound ? 'Pagina non trovata' : 'Qualcosa è andato storto'}
      </h1>
      <p className="text-sm text-muted-foreground">
        {notFound
          ? 'L’indirizzo non corrisponde a nessuna pagina di QG · Quartier Generale.'
          : 'Si è verificato un errore imprevisto in questa pagina. Il resto dell’app funziona ancora.'}
      </p>
      <div className="flex gap-2">
        {!notFound && (
          <Button variant="outline" onClick={() => window.location.reload()}>
            <RotateCcw aria-hidden />
            Ricarica
          </Button>
        )}
        <Button asChild>
          <Link to="/">
            <Home aria-hidden />
            Torna all&apos;inizio
          </Link>
        </Button>
      </div>
    </div>
  );
}
