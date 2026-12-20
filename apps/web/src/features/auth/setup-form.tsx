import { zodResolver } from '@hookform/resolvers/zod';
import { useQueryClient } from '@tanstack/react-query';
import { UserPlus } from 'lucide-react';
import { useForm } from 'react-hook-form';
import { z } from 'zod';
import { setupRequestSchema, userNameSchema } from '@qg/shared';
import { Field } from '@/components/field';
import { FormError } from '@/components/form-error';
import { PasswordInput } from '@/components/password-input';
import { QGSaving } from '@/components/qg-motion';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { useSaveUserName } from '@/features/home/api';
import { authQueryKeys, useSetup } from './api';

const formSchema = setupRequestSchema
  .extend({ name: userNameSchema.shape.name, confirmPassword: z.string() })
  .refine((values) => values.password === values.confirmPassword, {
    path: ['confirmPassword'],
    error: 'Le due password non coincidono.',
  });
type FormValues = z.infer<typeof formSchema>;

/** First start of a new installation: the only account is created here. */
export function SetupForm() {
  const queryClient = useQueryClient();
  const setup = useSetup();
  const saveName = useSaveUserName();
  const form = useForm<FormValues>({
    resolver: zodResolver(formSchema),
    defaultValues: { name: '', password: '', confirmPassword: '', code: '' },
  });
  const { errors, isSubmitting } = form.formState;

  const onSubmit = form.handleSubmit(async ({ name, password, code }) => {
    const created = await setup.mutateAsync({ code, password }).catch(() => null);
    if (created === null) return;
    // The account exists already: if only the name fails, the Home asks for it.
    if (name !== '') await saveName.mutateAsync(name).catch(() => null);
    await queryClient.invalidateQueries({ queryKey: authQueryKeys.session });
  });

  return (
    <Card>
      <CardHeader>
        <CardTitle>Crea il tuo account</CardTitle>
        <CardDescription>
          È il primo avvio di questo QG. L&apos;account è uno solo ed è il tuo: scegli la password
          con cui accederai.
        </CardDescription>
      </CardHeader>
      <CardContent>
        <form onSubmit={(event) => void onSubmit(event)} className="space-y-4" noValidate>
          <Field id="setup-name" label="Il tuo nome (facoltativo)" error={errors.name?.message}>
            <Input
              id="setup-name"
              autoComplete="given-name"
              autoCapitalize="words"
              {...form.register('name')}
            />
          </Field>
          <Field
            id="setup-password"
            label="Password"
            hint="Almeno 12 caratteri. Una frase lunga è più sicura e più facile da ricordare."
            error={errors.password?.message}
          >
            <PasswordInput
              id="setup-password"
              autoComplete="new-password"
              {...form.register('password')}
            />
          </Field>
          <Field
            id="setup-confirm"
            label="Ripeti la password"
            error={errors.confirmPassword?.message}
          >
            <PasswordInput
              id="setup-confirm"
              autoComplete="new-password"
              {...form.register('confirmPassword')}
            />
          </Field>
          <Field id="setup-code" label="Codice di configurazione" error={errors.code?.message}>
            <Input
              id="setup-code"
              placeholder="XXXX-XXXX-XXXX"
              autoComplete="off"
              autoCapitalize="characters"
              spellCheck={false}
              className="font-mono tracking-wider"
              {...form.register('code')}
            />
          </Field>
          <p className="text-xs text-muted-foreground">
            Il codice è nei log del server, così solo chi lo gestisce può creare l&apos;account. Con
            Docker: <code className="font-mono">docker compose logs qg</code>
          </p>
          <FormError error={setup.error} />
          <Button type="submit" className="w-full" disabled={isSubmitting}>
            {isSubmitting ? <QGSaving /> : <UserPlus aria-hidden />}
            Crea l&apos;account
          </Button>
        </form>
      </CardContent>
    </Card>
  );
}
