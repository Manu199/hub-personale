import { Clock } from 'lucide-react';
import { toast } from 'sonner';
import { REMEMBER_DAYS_OPTIONS, type SecurityPreferences, type SecurityStatus } from '@qg/shared';
import { FormError } from '@/components/form-error';
import { QueryState } from '@/components/query-state';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Label } from '@/components/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { useSecurityStatus, useUpdateSecurityPreferences } from '@/features/auth/api';
import { ChangePasswordCard } from './change-password-card';
import { TwoFactorCard } from './two-factor-card';
import { errorMessage } from '@/lib/api';

export function SecurityPage() {
  const security = useSecurityStatus();
  return (
    <QueryState query={security} label="le impostazioni di sicurezza">
      {(status) => (
        <div className="grid gap-4 lg:grid-cols-2">
          <TwoFactorCard status={status} />
          <RememberCard status={status} />
          <div className="lg:col-span-2">
            <ChangePasswordCard status={status} />
          </div>
        </div>
      )}
    </QueryState>
  );
}

function RememberCard({ status }: { status: SecurityStatus }) {
  const update = useUpdateSecurityPreferences();
  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <Clock className="size-4" aria-hidden />
          Durata di &ldquo;Ricordami&rdquo;
        </CardTitle>
        <CardDescription>
          Per quanti giorni di inattività un dispositivo resta collegato se all&apos;accesso spunti
          &ldquo;Ricordami&rdquo;. Senza la spunta, la sessione scade dopo 12 ore di inattività.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-3">
        <div className="space-y-2">
          <Label htmlFor="remember-days">Giorni</Label>
          <Select
            value={String(status.rememberDays)}
            onValueChange={(value) => {
              const rememberDays = Number(value) as SecurityPreferences['rememberDays'];
              update.mutate(
                { rememberDays },
                {
                  onSuccess: () =>
                    toast.success(`"Ricordami" ora dura ${String(rememberDays)} giorni.`),
                  onError: (error) => toast.error(errorMessage(error)),
                },
              );
            }}
            disabled={update.isPending}
          >
            <SelectTrigger id="remember-days" className="w-40">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {REMEMBER_DAYS_OPTIONS.map((days) => (
                <SelectItem key={days} value={String(days)}>
                  {days} giorni
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <FormError error={update.error} />
      </CardContent>
    </Card>
  );
}
