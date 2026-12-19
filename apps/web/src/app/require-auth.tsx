import { AlertTriangle, RotateCcw } from 'lucide-react';
import type { ReactNode } from 'react';
import { Navigate, useLocation } from 'react-router';
import { QGAnimatedMark } from '@/components/qg-motion';
import { Button } from '@/components/ui/button';
import { useQueryClient } from '@tanstack/react-query';
import { useSessionState, wasExplicitLogout } from '@/features/auth/api';
import { OfflineBanner } from './offline-banner';
import { errorMessage } from '@/lib/api';

/** Renders its children only for a logged-in browser; otherwise sends to /login?next=… */
export function RequireAuth({ children }: { children: ReactNode }) {
  const session = useSessionState();
  const location = useLocation();
  const queryClient = useQueryClient();

  if (session.isPending) return <SplashScreen />;
  if (session.isError) {
    return (
      <div className="flex min-h-dvh flex-col">
        <OfflineBanner />
        <div className="flex flex-1 flex-col items-center justify-center gap-4 px-4 text-center">
          <AlertTriangle className="size-8 text-destructive" aria-hidden />
          <p role="alert" className="max-w-sm text-sm">
            {errorMessage(session.error)}
          </p>
          <Button variant="outline" onClick={() => void session.refetch()}>
            <RotateCcw aria-hidden />
            Riprova
          </Button>
        </div>
      </div>
    );
  }
  if (!session.data.authenticated) {
    const next = `${location.pathname}${location.search}`;
    // Remember the page only when the session ran out, not after a deliberate "Esci".
    const query =
      next === '/' || wasExplicitLogout(queryClient) ? '' : `?next=${encodeURIComponent(next)}`;
    return <Navigate to={`/login${query}`} replace />;
  }
  return children;
}

/** Same look as the static one in index.html, which is on screen before React loads. */
function SplashScreen() {
  return (
    <div
      className="flex min-h-dvh items-center justify-center"
      role="status"
      aria-label="Caricamento in corso"
    >
      <span className="qg-splash">
        <QGAnimatedMark variant="still" size={56} />
        <span className="qg-splash-name text-[23.5px] leading-none font-semibold tracking-[-0.01em]">
          Quartier Generale
        </span>
      </span>
    </div>
  );
}
