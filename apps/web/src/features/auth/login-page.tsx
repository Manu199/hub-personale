import { zodResolver } from '@hookform/resolvers/zod';
import { useQueryClient } from '@tanstack/react-query';
import { ArrowLeft, KeyRound, Loader2, LogIn, ShieldCheck } from 'lucide-react';
import { useMemo, useState } from 'react';
import { Controller, useForm } from 'react-hook-form';
import { Navigate, useSearchParams } from 'react-router';
import { APP_NAME, APP_SHORT_NAME, loginRequestSchema, type LoginRequest } from '@qg/shared';
import { FormError } from '@/components/form-error';
import { PasswordInput } from '@/components/password-input';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Checkbox } from '@/components/ui/checkbox';
import { Input } from '@/components/ui/input';
import { InputOTP, InputOTPGroup, InputOTPSlot } from '@/components/ui/input-otp';
import { Label } from '@/components/ui/label';
import { ApiError } from '@/lib/api';
import { safeNextPath } from '@/lib/safe-next';
import { formatCountdown, useCountdown } from '@/lib/use-countdown';
import { authQueryKeys, useLogin, useSecondFactor, useSessionState } from './api';

/** Deadline of an active lockout, from a RATE_LIMITED error. */
function lockDeadline(error: unknown): number | null {
  if (error instanceof ApiError && error.code === 'RATE_LIMITED' && error.retryAfterSeconds) {
    return Date.now() + error.retryAfterSeconds * 1000;
  }
  return null;
}

export function LoginPage() {
  const session = useSessionState();
  const [params] = useSearchParams();
  const next = safeNextPath(params.get('next'));
  const [step, setStep] = useState<'password' | 'second-factor'>('password');
  const [notice, setNotice] = useState<string | null>(null);

  if (session.data?.authenticated) return <Navigate to={next} replace />;

  return (
    <main className="flex min-h-dvh items-center justify-center bg-muted/30 px-4 py-10">
      <div className="w-full max-w-sm space-y-6">
        <div className="flex flex-col items-center gap-3 text-center">
          <span className="flex size-12 items-center justify-center rounded-xl bg-primary text-sm font-bold text-primary-foreground">
            {APP_SHORT_NAME}
          </span>
          <h1 className="text-xl font-semibold tracking-tight">{APP_NAME}</h1>
        </div>
        {step === 'password' ? (
          <PasswordStep
            notice={notice}
            onSecondFactor={() => {
              setNotice(null);
              setStep('second-factor');
            }}
          />
        ) : (
          <SecondFactorStep
            onRestart={(message) => {
              setNotice(message);
              setStep('password');
            }}
          />
        )}
      </div>
    </main>
  );
}

function PasswordStep({
  notice,
  onSecondFactor,
}: {
  notice: string | null;
  onSecondFactor: () => void;
}) {
  const queryClient = useQueryClient();
  const login = useLogin();
  const secondsLocked = useCountdown(useMemo(() => lockDeadline(login.error), [login.error]));
  const form = useForm<LoginRequest>({
    resolver: zodResolver(loginRequestSchema),
    defaultValues: { password: '', remember: false },
  });

  const onSubmit = form.handleSubmit(async (values) => {
    const result = await login.mutateAsync(values).catch(() => null);
    if (result === null) {
      form.resetField('password');
      form.setFocus('password');
      return;
    }
    if (result.status === 'totp_required') onSecondFactor();
    else await queryClient.invalidateQueries({ queryKey: authQueryKeys.session });
  });

  const locked = secondsLocked > 0;
  const fieldError = form.formState.errors.password?.message;

  return (
    <Card>
      <CardHeader>
        <CardTitle>Accedi</CardTitle>
        <CardDescription>Inserisci la tua password per continuare.</CardDescription>
      </CardHeader>
      <CardContent>
        <form onSubmit={(event) => void onSubmit(event)} className="space-y-4" noValidate>
          {notice && <p className="text-sm text-muted-foreground">{notice}</p>}
          <div className="space-y-2">
            <Label htmlFor="password">Password</Label>
            <PasswordInput
              id="password"
              autoComplete="current-password"
              // Single-purpose screen: focusing its only field is the expected behaviour.
              // eslint-disable-next-line jsx-a11y-x/no-autofocus
              autoFocus
              aria-invalid={fieldError ? true : undefined}
              aria-describedby={fieldError ? 'password-error' : undefined}
              disabled={locked}
              {...form.register('password')}
            />
            {fieldError && (
              <p id="password-error" className="text-sm text-destructive">
                {fieldError}
              </p>
            )}
          </div>
          <Controller
            control={form.control}
            name="remember"
            render={({ field }) => (
              <div className="flex items-center gap-2">
                <Checkbox
                  id="remember"
                  checked={field.value}
                  onCheckedChange={(checked) => field.onChange(checked === true)}
                />
                <Label htmlFor="remember" className="font-normal">
                  Ricordami su questo dispositivo
                </Label>
              </div>
            )}
          />
          <FormError error={login.error}>
            {locked && (
              <span className="mt-1 block font-medium tabular-nums">
                Riprova tra {formatCountdown(secondsLocked)}.
              </span>
            )}
          </FormError>
          <Button type="submit" className="w-full" disabled={login.isPending || locked}>
            {login.isPending ? (
              <Loader2 className="animate-spin" aria-hidden />
            ) : (
              <LogIn aria-hidden />
            )}
            Accedi
          </Button>
        </form>
      </CardContent>
    </Card>
  );
}

function SecondFactorStep({ onRestart }: { onRestart: (message: string) => void }) {
  const queryClient = useQueryClient();
  const verify = useSecondFactor();
  const [mode, setMode] = useState<'totp' | 'recovery'>('totp');
  const [code, setCode] = useState('');
  const [recoveryCode, setRecoveryCode] = useState('');
  const secondsLocked = useCountdown(useMemo(() => lockDeadline(verify.error), [verify.error]));

  async function submit(body: { code: string } | { recoveryCode: string }) {
    try {
      await verify.mutateAsync(body);
      await queryClient.invalidateQueries({ queryKey: authQueryKeys.session });
    } catch (error) {
      if (error instanceof ApiError && error.code === 'LOGIN_CHALLENGE_EXPIRED') {
        onRestart(error.message);
        return;
      }
      setCode('');
    }
  }

  const locked = secondsLocked > 0;

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <ShieldCheck className="size-5" aria-hidden />
          Verifica in due passaggi
        </CardTitle>
        <CardDescription>
          {mode === 'totp'
            ? 'Inserisci il codice a 6 cifre della tua app di autenticazione.'
            : 'Inserisci uno dei codici di recupero che hai salvato. Ogni codice vale una volta sola.'}
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        {mode === 'totp' ? (
          <form
            className="space-y-4"
            onSubmit={(event) => {
              event.preventDefault();
              if (code.length === 6) void submit({ code });
            }}
          >
            <div className="flex justify-center">
              <InputOTP
                maxLength={6}
                value={code}
                onChange={setCode}
                onComplete={(value: string) => void submit({ code: value })}
                // Single-purpose screen: focusing its only field is the expected behaviour.
                // eslint-disable-next-line jsx-a11y-x/no-autofocus
                autoFocus
                autoComplete="one-time-code"
                inputMode="numeric"
                pattern="^[0-9]+$"
                disabled={verify.isPending || locked}
                aria-label="Codice a 6 cifre"
              >
                <InputOTPGroup>
                  {[0, 1, 2, 3, 4, 5].map((index) => (
                    <InputOTPSlot key={index} index={index} className="size-11 text-lg" />
                  ))}
                </InputOTPGroup>
              </InputOTP>
            </div>
            <FormError error={verify.error}>
              {locked && (
                <span className="mt-1 block font-medium tabular-nums">
                  Riprova tra {formatCountdown(secondsLocked)}.
                </span>
              )}
            </FormError>
            <Button
              type="submit"
              className="w-full"
              disabled={code.length !== 6 || verify.isPending || locked}
            >
              {verify.isPending && <Loader2 className="animate-spin" aria-hidden />}
              Verifica
            </Button>
          </form>
        ) : (
          <form
            className="space-y-4"
            onSubmit={(event) => {
              event.preventDefault();
              if (recoveryCode.trim().length >= 8) void submit({ recoveryCode });
            }}
          >
            <div className="space-y-2">
              <Label htmlFor="recovery-code">Codice di recupero</Label>
              <Input
                id="recovery-code"
                value={recoveryCode}
                onChange={(event) => setRecoveryCode(event.target.value)}
                placeholder="XXXX-XXXX-XXXX"
                autoComplete="off"
                autoCapitalize="characters"
                spellCheck={false}
                // Single-purpose screen: focusing its only field is the expected behaviour.
                // eslint-disable-next-line jsx-a11y-x/no-autofocus
                autoFocus
                className="font-mono tracking-wider"
                disabled={locked}
              />
            </div>
            <FormError error={verify.error}>
              {locked && (
                <span className="mt-1 block font-medium tabular-nums">
                  Riprova tra {formatCountdown(secondsLocked)}.
                </span>
              )}
            </FormError>
            <Button
              type="submit"
              className="w-full"
              disabled={recoveryCode.trim().length < 8 || verify.isPending || locked}
            >
              {verify.isPending && <Loader2 className="animate-spin" aria-hidden />}
              Usa il codice
            </Button>
          </form>
        )}
        <div className="flex flex-col items-center gap-1 text-sm">
          <Button
            variant="link"
            size="sm"
            onClick={() => {
              verify.reset();
              setMode(mode === 'totp' ? 'recovery' : 'totp');
            }}
          >
            <KeyRound aria-hidden />
            {mode === 'totp' ? 'Usa un codice di recupero' : 'Usa l’app di autenticazione'}
          </Button>
          <Button variant="link" size="sm" onClick={() => onRestart('')}>
            <ArrowLeft aria-hidden />
            Torna alla password
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}
