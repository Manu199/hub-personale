import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import type { LoginLogPage, SessionSummary } from '@qg/shared';
import {
  AUTHENTICATED,
  findCall,
  jsonResponse,
  loggedInApi,
  renderRoute,
  SECURITY,
} from '@/test/render';

const QR = `data:image/svg+xml;base64,${btoa('<svg xmlns="http://www.w3.org/2000/svg"/>')}`;
const CODES = Array.from({ length: 10 }, (_, i) => `AAAA-BBBB-${String(1000 + i)}`);

describe('security settings', () => {
  it('lands on Sicurezza and validates the new password on the client', async () => {
    const fetchMock = loggedInApi();
    const { router } = renderRoute('/impostazioni');
    await waitFor(() => {
      expect(router.state.location.pathname).toBe('/impostazioni/sicurezza');
    });

    await userEvent.type(await screen.findByLabelText('Password attuale'), 'vecchia-password');
    await userEvent.type(screen.getByLabelText('Nuova password'), 'corta');
    await userEvent.type(screen.getByLabelText('Ripeti la nuova password'), 'diversa');
    await userEvent.click(screen.getByRole('button', { name: 'Cambia password' }));

    expect(
      await screen.findByText('La password deve avere almeno 12 caratteri.'),
    ).toBeInTheDocument();
    expect(screen.getByText('Le due password non coincidono.')).toBeInTheDocument();
    expect(findCall(fetchMock, 'POST', '/api/auth/password') !== undefined).toBe(false);
  });

  it('changes the password and confirms with a toast', async () => {
    const fetchMock = loggedInApi({ 'POST /api/auth/password': jsonResponse({ ok: true }) });
    renderRoute('/impostazioni/sicurezza');
    await userEvent.type(await screen.findByLabelText('Password attuale'), 'vecchia-password');
    await userEvent.type(screen.getByLabelText('Nuova password'), 'una-nuova-password-lunga');
    await userEvent.type(
      screen.getByLabelText('Ripeti la nuova password'),
      'una-nuova-password-lunga',
    );
    await userEvent.click(screen.getByRole('button', { name: 'Cambia password' }));

    expect(await screen.findByText(/Password aggiornata/)).toBeInTheDocument();
    expect(findCall(fetchMock, 'POST', '/api/auth/password')?.body).toEqual({
      currentPassword: 'vecchia-password',
      newPassword: 'una-nuova-password-lunga',
    });
    expect(screen.getByLabelText('Password attuale')).toHaveValue('');
  });

  it('shows the server message when the current password is wrong', async () => {
    loggedInApi({
      'POST /api/auth/password': jsonResponse(
        {
          error: {
            code: 'INVALID_CREDENTIALS',
            message:
              'La password attuale non è corretta. Restano 4 tentativi prima del blocco temporaneo.',
          },
        },
        401,
      ),
    });
    const { router } = renderRoute('/impostazioni/sicurezza');
    await userEvent.type(await screen.findByLabelText('Password attuale'), 'sbagliata');
    await userEvent.type(screen.getByLabelText('Nuova password'), 'una-nuova-password-lunga');
    await userEvent.type(
      screen.getByLabelText('Ripeti la nuova password'),
      'una-nuova-password-lunga',
    );
    await userEvent.click(screen.getByRole('button', { name: 'Cambia password' }));

    expect(await screen.findByText(/La password attuale non è corretta/)).toBeInTheDocument();
    // A wrong password is not a lost session: the user stays on the page.
    expect(router.state.location.pathname).toBe('/impostazioni/sicurezza');
  });

  it('enables 2FA: password, QR code, first code, then recovery codes', async () => {
    const fetchMock = loggedInApi({
      'POST /api/auth/totp/setup': jsonResponse({
        qrCode: QR,
        secret: 'JBSWY3DPEHPK3PXPJBSWY3DPEHPK3PXP',
        expiresInSeconds: 600,
      }),
      'POST /api/auth/totp/enable': jsonResponse({ codes: CODES }),
      'GET /api/auth/session': jsonResponse(AUTHENTICATED),
    });
    renderRoute('/impostazioni/sicurezza');
    await userEvent.click(await screen.findByRole('button', { name: 'Attiva' }));

    const dialog = await screen.findByRole('dialog');
    await userEvent.type(within(dialog).getByLabelText('Password attuale'), 'la-mia-password');
    await userEvent.click(within(dialog).getByRole('button', { name: 'Continua' }));

    expect(await screen.findByAltText(/Codice QR/)).toHaveAttribute('src', QR);
    await userEvent.type(screen.getByLabelText('Codice a 6 cifre'), '12a3456');
    expect(screen.getByLabelText('Codice a 6 cifre')).toHaveValue('123456'); // digits only
    await userEvent.click(screen.getByRole('button', { name: 'Conferma e attiva' }));

    const list = await screen.findByRole('list', { name: 'Codici di recupero' });
    expect(within(list).getAllByRole('listitem')).toHaveLength(10);
    const done = screen.getByRole('button', { name: 'Fatto' });
    expect(done).toBeDisabled();
    await userEvent.click(screen.getByLabelText('Ho salvato i codici in un posto sicuro'));
    expect(done).toBeEnabled();
    await userEvent.click(done);
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });

    expect(findCall(fetchMock, 'POST', '/api/auth/totp/enable')?.body).toEqual({ code: '123456' });
  });

  it('warns when few recovery codes are left', async () => {
    loggedInApi({
      'GET /api/auth/security': jsonResponse({
        ...SECURITY,
        totpEnabled: true,
        totpEnabledAt: '2026-11-01T10:00:00.000Z',
        recoveryCodesLeft: 2,
      }),
    });
    renderRoute('/impostazioni/sicurezza');
    expect(await screen.findByText(/Codici di recupero rimasti: 2 su 10/)).toBeInTheDocument();
    expect(screen.getByText(/Generane di nuovi/)).toBeInTheDocument();
    // With 2FA on, changing the password also asks for the code.
    expect(screen.getByLabelText("Codice dell'app di autenticazione")).toBeInTheDocument();
  });
});

describe('devices', () => {
  const sessions: SessionSummary[] = [
    {
      id: 'a'.repeat(64),
      current: true,
      createdAt: '2026-12-01T18:00:00.000Z',
      lastSeenAt: new Date().toISOString(),
      expiresAt: '2026-12-02T06:00:00.000Z',
      remember: false,
      ip: '192.168.1.20',
      userAgent:
        'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36',
    },
    {
      id: 'b'.repeat(64),
      current: false,
      createdAt: '2026-11-28T08:00:00.000Z',
      lastSeenAt: '2026-11-30T08:00:00.000Z',
      expiresAt: '2026-12-28T08:00:00.000Z',
      remember: true,
      ip: '10.8.0.3',
      userAgent:
        'Mozilla/5.0 (iPhone; CPU iPhone OS 19_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/19.0 Mobile/15E148 Safari/604.1',
    },
  ];

  it('lists devices in plain Italian and disconnects one', async () => {
    let list = sessions;
    const fetchMock = loggedInApi({
      'GET /api/auth/sessions': () => jsonResponse({ sessions: list }),
      [`DELETE /api/auth/sessions/${'b'.repeat(64)}`]: () => {
        list = sessions.slice(0, 1);
        return jsonResponse({ ok: true });
      },
    });
    renderRoute('/impostazioni/dispositivi');

    expect(await screen.findByText('Chrome su Windows')).toBeInTheDocument();
    expect(screen.getByText('Questo dispositivo')).toBeInTheDocument();
    expect(screen.getByText('Safari su iPhone')).toBeInTheDocument();
    expect(screen.getByText(/10\.8\.0\.3 · attivo/)).toBeInTheDocument();

    await userEvent.click(screen.getByRole('button', { name: 'Esci da Safari su iPhone' }));
    await waitFor(() => {
      expect(screen.queryByText('Safari su iPhone')).not.toBeInTheDocument();
    });
    expect(fetchMock.mock.calls.some(([, init]) => init?.method === 'DELETE')).toBe(true);
  });

  it('asks for confirmation before logging out everywhere', async () => {
    let calledLogoutAll = false;
    loggedInApi({
      'GET /api/auth/sessions': jsonResponse({ sessions }),
      'POST /api/auth/logout-all': () => {
        calledLogoutAll = true;
        return jsonResponse({ revoked: 2 });
      },
    });
    const { router } = renderRoute('/impostazioni/dispositivi');
    await userEvent.click(
      await screen.findByRole('button', { name: 'Esci da tutti i dispositivi' }),
    );
    const confirm = await screen.findByRole('alertdialog');
    expect(calledLogoutAll).toBe(false);
    await userEvent.click(within(confirm).getByRole('button', { name: 'Esci ovunque' }));
    await waitFor(() => {
      expect(router.state.location.pathname).toBe('/login');
    });
    expect(calledLogoutAll).toBe(true);
  });
});

describe('login log', () => {
  const page = (ids: number[], nextBefore: number | null): LoginLogPage => ({
    entries: ids.map((id) => ({
      id,
      at: '2026-12-01T19:00:00.000Z',
      ip: `203.0.113.${String(id)}`,
      userAgent: 'curl/8.10.1',
      outcome: id % 2 === 0 ? 'success' : 'bad_password',
    })),
    nextBefore,
  });

  it('translates outcomes and loads older entries on demand', async () => {
    loggedInApi({
      'GET /api/auth/login-log': jsonResponse(page([4, 3], 3)),
    });
    renderRoute('/impostazioni/accessi');
    expect(await screen.findByText('Accesso riuscito')).toBeInTheDocument();
    expect(screen.getByText('Password errata')).toBeInTheDocument();
    expect(screen.getByText(/203\.0\.113\.4 · curl su sistema sconosciuto/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Carica altri' })).toBeInTheDocument();
  });

  it('shows an empty state', async () => {
    loggedInApi({ 'GET /api/auth/login-log': jsonResponse(page([], null)) });
    renderRoute('/impostazioni/accessi');
    expect(await screen.findByText(/Nessun tentativo da mostrare/)).toBeInTheDocument();
  });
});
