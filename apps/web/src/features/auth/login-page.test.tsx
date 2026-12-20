import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { CSRF_HEADER } from '@qg/shared';
import {
  AUTHENTICATED,
  findCall,
  jsonResponse,
  loggedInApi,
  mockApi,
  renderRoute,
  SECURITY,
} from '@/test/render';
import { safeNextPath } from '@/lib/safe-next';

const LOGGED_OUT = jsonResponse({ authenticated: false });

describe('safeNextPath', () => {
  it.each([
    [null, '/'],
    ['/impostazioni/sistema', '/impostazioni/sistema'],
    ['/diario?tag=reti', '/diario?tag=reti'],
    ['https://evil.example', '/'],
    ['//evil.example', '/'],
    ['/\\evil.example', '/'],
    ['javascript:alert(1)', '/'],
  ])('%s → %s', (input, expected) => {
    expect(safeNextPath(input)).toBe(expected);
  });
});

describe('route protection', () => {
  it('sends a logged-out visitor to the login page, remembering where they wanted to go', async () => {
    mockApi({ 'GET /api/auth/session': LOGGED_OUT });
    const { router } = renderRoute('/impostazioni/sistema');
    expect(await screen.findByRole('heading', { name: 'Accedi' })).toBeInTheDocument();
    expect(router.state.location.pathname).toBe('/login');
    expect(router.state.location.search).toBe('?next=%2Fimpostazioni%2Fsistema');
  });

  it('returns to the login page when any request answers 401', async () => {
    loggedInApi({
      'GET /api/system/status': jsonResponse(
        { error: { code: 'UNAUTHORIZED', message: 'Devi accedere per continuare.' } },
        401,
      ),
    });
    const { router } = renderRoute('/impostazioni/sistema');
    await waitFor(() => {
      expect(router.state.location.pathname).toBe('/login');
    });
  });
});

describe('LoginPage', () => {
  it('logs in and opens the requested page', async () => {
    let loggedIn = false;
    const fetchMock = mockApi({
      'GET /api/auth/session': () =>
        jsonResponse(loggedIn ? AUTHENTICATED : { authenticated: false }),
      'POST /api/auth/login': () => {
        loggedIn = true;
        return jsonResponse({ status: 'authenticated' });
      },
      'GET /api/auth/security': jsonResponse(SECURITY),
      'GET /api/auth/sessions': jsonResponse({ sessions: [] }),
    });
    const { router } = renderRoute('/login?next=%2Fimpostazioni%2Fdispositivi');

    await userEvent.type(await screen.findByLabelText('Password'), 'la-mia-password-segreta');
    await userEvent.click(screen.getByLabelText('Ricordami su questo dispositivo'));
    await userEvent.click(screen.getByRole('button', { name: 'Accedi' }));

    await waitFor(() => {
      expect(router.state.location.pathname).toBe('/impostazioni/dispositivi');
    });
    const loginCall = findCall(fetchMock, 'POST', '/api/auth/login');
    expect(loginCall?.body).toEqual({ password: 'la-mia-password-segreta', remember: true });
    expect(loginCall?.headers[CSRF_HEADER]).toBe('1');
  });

  it('shows the Italian error, clears the field and keeps focus on it', async () => {
    mockApi({
      'GET /api/auth/session': LOGGED_OUT,
      'POST /api/auth/login': jsonResponse(
        {
          error: {
            code: 'INVALID_CREDENTIALS',
            message: 'Password non corretta. Restano 4 tentativi prima del blocco temporaneo.',
          },
        },
        401,
      ),
    });
    renderRoute('/login');
    const field = await screen.findByLabelText('Password');
    await userEvent.type(field, 'sbagliata');
    await userEvent.click(screen.getByRole('button', { name: 'Accedi' }));

    expect(await screen.findByText(/Restano 4 tentativi/)).toBeInTheDocument();
    expect(field).toHaveValue('');
    expect(field).toHaveFocus();
  });

  it('shows a countdown and disables the form while locked', async () => {
    mockApi({
      'GET /api/auth/session': LOGGED_OUT,
      'POST /api/auth/login': jsonResponse(
        {
          error: {
            code: 'RATE_LIMITED',
            message: 'Troppi tentativi falliti: accesso bloccato per 15 minuti.',
            retryAfterSeconds: 900,
          },
        },
        429,
      ),
    });
    renderRoute('/login');
    await userEvent.type(await screen.findByLabelText('Password'), 'sbagliata');
    await userEvent.click(screen.getByRole('button', { name: 'Accedi' }));

    expect(await screen.findByText(/accesso bloccato per 15 minuti/)).toBeInTheDocument();
    expect(screen.getByText(/Riprova tra 1[45]:\d\d\./)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Accedi' })).toBeDisabled();
    expect(screen.getByLabelText('Password')).toBeDisabled();
  });

  it('asks for the 2FA code, then lets the user in', async () => {
    let loggedIn = false;
    const fetchMock = mockApi({
      'GET /api/auth/session': () =>
        jsonResponse(loggedIn ? AUTHENTICATED : { authenticated: false }),
      'POST /api/auth/login': jsonResponse({ status: 'totp_required' }),
      'POST /api/auth/second-factor': () => {
        loggedIn = true;
        return jsonResponse({ status: 'authenticated' });
      },
      'GET /api/auth/security': jsonResponse(SECURITY),
    });
    const { router } = renderRoute('/login');
    await userEvent.type(await screen.findByLabelText('Password'), 'la-mia-password-segreta');
    await userEvent.click(screen.getByRole('button', { name: 'Accedi' }));

    expect(await screen.findByText('Verifica in due passaggi')).toBeInTheDocument();
    await userEvent.keyboard('123456'); // the OTP field is auto-focused and submits when full
    await waitFor(() => {
      expect(router.state.location.pathname).toBe('/');
    });
    expect(findCall(fetchMock, 'POST', '/api/auth/second-factor')?.body).toEqual({
      code: '123456',
    });
  });

  it('accepts a recovery code instead', async () => {
    let loggedIn = false;
    const fetchMock = mockApi({
      'GET /api/auth/session': () =>
        jsonResponse(loggedIn ? AUTHENTICATED : { authenticated: false }),
      'POST /api/auth/login': jsonResponse({ status: 'totp_required' }),
      'POST /api/auth/second-factor': () => {
        loggedIn = true;
        return jsonResponse({ status: 'authenticated' });
      },
      'GET /api/auth/security': jsonResponse(SECURITY),
    });
    renderRoute('/login');
    await userEvent.type(await screen.findByLabelText('Password'), 'la-mia-password-segreta');
    await userEvent.click(screen.getByRole('button', { name: 'Accedi' }));
    await userEvent.click(await screen.findByRole('button', { name: /codice di recupero/ }));
    await userEvent.type(screen.getByLabelText('Codice di recupero'), '7K3M-Q9XA-2HTD');
    await userEvent.click(screen.getByRole('button', { name: 'Usa il codice' }));

    await waitFor(() => {
      expect(findCall(fetchMock, 'POST', '/api/auth/second-factor')?.body).toEqual({
        recoveryCode: '7K3M-Q9XA-2HTD',
      });
    });
  });

  it('goes back to the password when the 2FA step expired', async () => {
    mockApi({
      'GET /api/auth/session': LOGGED_OUT,
      'POST /api/auth/login': jsonResponse({ status: 'totp_required' }),
      'POST /api/auth/second-factor': jsonResponse(
        {
          error: {
            code: 'LOGIN_CHALLENGE_EXPIRED',
            message: 'La verifica è scaduta. Inserisci di nuovo la password.',
          },
        },
        401,
      ),
    });
    renderRoute('/login');
    await userEvent.type(await screen.findByLabelText('Password'), 'la-mia-password-segreta');
    await userEvent.click(screen.getByRole('button', { name: 'Accedi' }));
    await screen.findByText('Verifica in due passaggi');
    await userEvent.keyboard('123456');

    expect(await screen.findByRole('heading', { name: 'Accedi' })).toBeInTheDocument();
    expect(
      screen.getByText('La verifica è scaduta. Inserisci di nuovo la password.'),
    ).toBeInTheDocument();
  });
});

describe('first start', () => {
  it('creates the account, saves the name and opens the Home', async () => {
    let created = false;
    const fetchMock = mockApi({
      'GET /api/auth/session': () =>
        jsonResponse(created ? AUTHENTICATED : { authenticated: false, setupRequired: true }),
      'POST /api/auth/setup': () => {
        created = true;
        return jsonResponse({ status: 'authenticated' });
      },
      'PUT /api/home/name': jsonResponse({ name: 'Prova' }),
    });
    const { router } = renderRoute('/login');
    await userEvent.type(await screen.findByLabelText(/Il tuo nome/), 'Prova');
    await userEvent.type(screen.getByLabelText('Password'), 'una frase lunga');
    await userEvent.type(screen.getByLabelText('Ripeti la password'), 'una frase lunga');
    await userEvent.type(screen.getByLabelText('Codice di configurazione'), '7K3M-Q9XA-2HTD');
    await userEvent.click(screen.getByRole('button', { name: "Crea l'account" }));
    await waitFor(() => {
      expect(router.state.location.pathname).toBe('/');
    });
    expect(findCall(fetchMock, 'POST', '/api/auth/setup')?.body).toEqual({
      code: '7K3M-Q9XA-2HTD',
      password: 'una frase lunga',
    });
    expect(findCall(fetchMock, 'PUT', '/api/home/name')?.body).toEqual({ name: 'Prova' });
  });
});
