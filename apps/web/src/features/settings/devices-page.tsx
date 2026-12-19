import { Laptop, LogOut, Smartphone } from 'lucide-react';
import { toast } from 'sonner';
import type { SessionSummary } from '@qg/shared';
import { QueryState } from '@/components/query-state';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from '@/components/ui/alert-dialog';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { errorMessage } from '@/lib/api';
import { formatDateTime, formatRelative } from '@/lib/format';
import { describeUserAgent } from '@qg/shared';
import {
  useLogout,
  useLogoutEverywhere,
  useRevokeOtherSessions,
  useRevokeSession,
  useSessions,
} from '@/features/auth/api';
import { QGSaving } from '@/components/qg-motion';

const MOBILE = /iPhone|iPad|Android|Mobile/;

export function DevicesPage() {
  const sessions = useSessions();
  const revokeOthers = useRevokeOtherSessions();
  const logoutEverywhere = useLogoutEverywhere();

  return (
    <Card>
      <CardHeader>
        <CardTitle>Dispositivi collegati</CardTitle>
        <CardDescription>
          I browser in cui hai effettuato l&apos;accesso. Se non ne riconosci uno, chiudilo e cambia
          la password.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <QueryState query={sessions} label="i dispositivi">
          {({ sessions: list }) => (
            <ul className="divide-y rounded-lg border">
              {list.map((session) => (
                <DeviceRow key={session.id} session={session} />
              ))}
            </ul>
          )}
        </QueryState>
        <div className="flex flex-wrap gap-2">
          <Button
            variant="outline"
            disabled={revokeOthers.isPending}
            onClick={() =>
              revokeOthers.mutate(undefined, {
                onSuccess: ({ revoked }) =>
                  toast.success(
                    revoked === 0
                      ? 'Nessun altro dispositivo era collegato.'
                      : `Disconnessi ${String(revoked)} dispositivi.`,
                  ),
                onError: (error) => toast.error(errorMessage(error)),
              })
            }
          >
            Esci dagli altri dispositivi
          </Button>
          <AlertDialog>
            <AlertDialogTrigger asChild>
              <Button variant="destructive">Esci da tutti i dispositivi</Button>
            </AlertDialogTrigger>
            <AlertDialogContent>
              <AlertDialogHeader>
                <AlertDialogTitle>Uscire da tutti i dispositivi?</AlertDialogTitle>
                <AlertDialogDescription>
                  Tutte le sessioni verranno chiuse, compresa questa: dovrai accedere di nuovo
                  ovunque.
                </AlertDialogDescription>
              </AlertDialogHeader>
              <AlertDialogFooter>
                <AlertDialogCancel>Annulla</AlertDialogCancel>
                <AlertDialogAction
                  onClick={() =>
                    logoutEverywhere.mutate(undefined, {
                      onError: (error) => toast.error(errorMessage(error)),
                    })
                  }
                >
                  Esci ovunque
                </AlertDialogAction>
              </AlertDialogFooter>
            </AlertDialogContent>
          </AlertDialog>
        </div>
      </CardContent>
    </Card>
  );
}

function DeviceRow({ session }: { session: SessionSummary }) {
  const revoke = useRevokeSession();
  const logout = useLogout();
  const Icon = MOBILE.test(session.userAgent) ? Smartphone : Laptop;
  const pending = revoke.isPending || logout.isPending;

  return (
    <li className="flex flex-wrap items-center gap-3 p-3">
      <Icon className="size-5 shrink-0 text-muted-foreground" aria-hidden />
      <div className="min-w-0 flex-1">
        <p className="flex flex-wrap items-center gap-2 text-sm font-medium">
          {describeUserAgent(session.userAgent)}
          {session.current && <Badge variant="secondary">Questo dispositivo</Badge>}
          {session.remember && <Badge variant="outline">Ricordami</Badge>}
        </p>
        <p className="qg-num text-xs text-muted-foreground">
          {session.ip} · attivo {formatRelative(session.lastSeenAt)} · accesso del{' '}
          {formatDateTime(session.createdAt)}
        </p>
      </div>
      <Button
        variant="ghost"
        size="sm"
        disabled={pending}
        onClick={() => {
          if (session.current) logout.mutate();
          else {
            revoke.mutate(session.id, {
              onSuccess: () => toast.success('Dispositivo disconnesso.'),
              onError: (error) => toast.error(errorMessage(error)),
            });
          }
        }}
        aria-label={`Esci da ${describeUserAgent(session.userAgent)}${session.current ? ' (questo dispositivo)' : ''}`}
      >
        {pending ? <QGSaving /> : <LogOut aria-hidden />}
        Esci
      </Button>
    </li>
  );
}
