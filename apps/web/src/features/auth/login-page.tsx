import { zodResolver } from '@hookform/resolvers/zod';
import { useQueryClient } from '@tanstack/react-query';
import { ArrowLeft, KeyRound, LogIn, ShieldCheck } from 'lucide-react';
import { useMemo, useRef, useState } from 'react';
import { Controller, useForm } from 'react-hook-form';
import { Navigate, useSearchParams } from 'react-router';
import { loginRequestSchema, type LoginRequest } from '@qg/shared';
import { Field } from '@/components/field';
import { FormError } from '@/components/form-error';
import { QGLogo } from '@/components/qg-logo';
import { PasswordInput } from '@/components/password-input';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Checkbox } from '@/components/ui/checkbox';
import { Input } from '@/components/ui/input';
import { InputOTP, InputOTPGroup, InputOTPSlot } from '@/components/ui/input-otp';
import { Label } from '@/components/ui/label';
import { ApiError } from '@/lib/api';
import { qgReplay } from '@/lib/qg-motion';
import { safeNextPath } from '@/lib/safe-next';
import { formatCountdown, useCountdown } from '@/lib/use-countdown';
import { SetupForm } from './setup-form';
import { authQueryKeys, useLogin, useSecondFactor, useSessionState } from './api';
import { QGSaving, QGSplash } from '@/components/qg-motion';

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
    <main className="flex min-h-dvh items-center justify-center px-4 py-10">
      <QGSplash ready={!session.isPending} />
      <div className="w-full max-w-sm space-y-6">
        <h1 className="flex justify-center">
          <QGLogo size={32} />
        </h1>
        {session.data?.setupRequired ? (
          <SetupForm />
        ) : step === 'password' ? (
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
          <Field
            id="password"
            label="Password"
            error={fieldError}
            // A wrong password shakes the field; what went wrong is written under the form.
            refused={login.isError}
            attempt={login.submittedAt}
          >
            <PasswordInput
              id="password"
              autoComplete="current-password"
              // Single-purpose screen: focusing its only field is the expected behaviour.
              // eslint-disable-next-line jsx-a11y-x/no-autofocus
              autoFocus
              disabled={locked}
              {...form.register('password')}
            />
          </Field>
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
              <span className="mt-1 block font-medium qg-num">
                Riprova tra {formatCountdown(secondsLocked)}.
              </span>
            )}
          </FormError>
          <Button type="submit" className="w-full" disabled={login.isPending || locked}>
            {login.isPending ? <QGSaving /> : <LogIn aria-hidden />}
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
  const otp = useRef<HTMLDivElement>(null);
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
      if (otp.current) qgReplay(otp.current, 'qg-refused');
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
            <div ref={otp} className="flex justify-center">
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
                <span className="mt-1 block font-medium qg-num">
                  Riprova tra {formatCountdown(secondsLocked)}.
                </span>
              )}
            </FormError>
            <Button
              type="submit"
              className="w-full"
              disabled={code.length !== 6 || verify.isPending || locked}
            >
              {verify.isPending && <QGSaving />}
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
            <Field
              id="recovery-code"
              label="Codice di recupero"
              refused={verify.isError}
              attempt={verify.submittedAt}
            >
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
            </Field>
            <FormError error={verify.error}>
              {locked && (
                <span className="mt-1 block font-medium qg-num">
                  Riprova tra {formatCountdown(secondsLocked)}.
                </span>
              )}
            </FormError>
            <Button
              type="submit"
              className="w-full"
              disabled={recoveryCode.trim().length < 8 || verify.isPending || locked}
            >
              {verify.isPending && <QGSaving />}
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
