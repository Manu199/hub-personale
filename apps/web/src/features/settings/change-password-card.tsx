import { zodResolver } from '@hookform/resolvers/zod';
import { KeyRound } from 'lucide-react';
import { useForm } from 'react-hook-form';
import { toast } from 'sonner';
import { z } from 'zod';
import { PASSWORD_MAX_LENGTH, newPasswordSchema, type SecurityStatus } from '@qg/shared';
import { Field } from '@/components/field';
import { FormError } from '@/components/form-error';
import { PasswordInput } from '@/components/password-input';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { ApiError } from '@/lib/api';
import { formatDateTime } from '@/lib/format';
import { useChangePassword } from '@/features/auth/api';
import { QGSaving } from '@/components/qg-motion';

const formSchema = z
  .object({
    currentPassword: z
      .string()
      .min(1, { error: 'Inserisci la password attuale.' })
      .max(PASSWORD_MAX_LENGTH),
    newPassword: newPasswordSchema,
    confirmPassword: z.string(),
    totpCode: z.string(),
  })
  .refine((values) => values.newPassword === values.confirmPassword, {
    path: ['confirmPassword'],
    error: 'Le due password non coincidono.',
  });
type FormValues = z.infer<typeof formSchema>;

export function ChangePasswordCard({ status }: { status: SecurityStatus }) {
  const change = useChangePassword();
  const form = useForm<FormValues>({
    resolver: zodResolver(formSchema),
    defaultValues: { currentPassword: '', newPassword: '', confirmPassword: '', totpCode: '' },
  });
  const { errors } = form.formState;

  const onSubmit = form.handleSubmit(async (values) => {
    try {
      await change.mutateAsync({
        currentPassword: values.currentPassword,
        newPassword: values.newPassword,
        ...(status.totpEnabled ? { totpCode: values.totpCode } : {}),
      });
      form.reset();
      toast.success('Password aggiornata. Gli altri dispositivi sono stati disconnessi.');
    } catch (error) {
      if (error instanceof ApiError) {
        for (const issue of error.issues) {
          if (issue.path in values) {
            form.setError(issue.path as keyof FormValues, { message: issue.message });
          }
        }
      }
    }
  });

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <KeyRound className="size-4" aria-hidden />
          Password
        </CardTitle>
        <CardDescription>
          {status.passwordSource === 'env'
            ? 'In uso la password del file .env (impostata al primo avvio).'
            : `Cambiata l’ultima volta il ${formatDateTime(status.passwordChangedAt ?? '')}.`}{' '}
          Cambiandola, gli altri dispositivi vengono disconnessi.
        </CardDescription>
      </CardHeader>
      <CardContent>
        <form onSubmit={(event) => void onSubmit(event)} className="max-w-sm space-y-4" noValidate>
          <Field
            id="current-password"
            label="Password attuale"
            error={errors.currentPassword?.message}
          >
            <PasswordInput
              id="current-password"
              autoComplete="current-password"
              {...form.register('currentPassword')}
            />
          </Field>
          <Field
            id="new-password"
            label="Nuova password"
            hint="Almeno 12 caratteri. Una frase lunga è più sicura e più facile da ricordare."
            error={errors.newPassword?.message}
          >
            <PasswordInput
              id="new-password"
              autoComplete="new-password"
              {...form.register('newPassword')}
            />
          </Field>
          <Field
            id="confirm-password"
            label="Ripeti la nuova password"
            error={errors.confirmPassword?.message}
          >
            <PasswordInput
              id="confirm-password"
              autoComplete="new-password"
              {...form.register('confirmPassword')}
            />
          </Field>
          {status.totpEnabled && (
            <Field
              id="password-totp"
              label="Codice dell'app di autenticazione"
              error={errors.totpCode?.message}
            >
              <Input
                id="password-totp"
                inputMode="numeric"
                autoComplete="one-time-code"
                maxLength={6}
                className="w-32 font-mono tracking-widest"
                {...form.register('totpCode')}
              />
            </Field>
          )}
          <FormError error={change.error} />
          <Button type="submit" disabled={change.isPending}>
            {change.isPending && <QGSaving />}
            Cambia password
          </Button>
        </form>
      </CardContent>
    </Card>
  );
}
