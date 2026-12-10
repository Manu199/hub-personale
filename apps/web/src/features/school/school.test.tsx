import { QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ReactNode } from 'react';
import { describe, expect, it } from 'vitest';
import type { SchoolEvent, SchoolSyncResult, SchoolSyncState } from '@qg/shared';
import { createQueryClient } from '@/app/query-client';
import { ThemeProvider } from '@/app/theme';
import { Toaster } from '@/components/ui/sonner';
import { findCall, jsonResponse, mockApi, neverSettles } from '@/test/render';
import { describeSyncResult, schoolEventTitle } from './kinds';
import { SchoolEventDialog } from './school-event-dialog';
import { SchoolSyncStatus } from './school-sync-status';

function renderWithQuery(node: ReactNode) {
  const queryClient = createQueryClient();
  queryClient.setDefaultOptions({ queries: { retry: false, refetchInterval: false } });
  return render(
    <ThemeProvider>
      <QueryClientProvider client={queryClient}>
        {node}
        <Toaster />
      </QueryClientProvider>
    </ThemeProvider>,
  );
}

const RESULT: SchoolSyncResult = {
  received: 12,
  created: 10,
  updated: 0,
  unchanged: 0,
  restored: 0,
  removed: 0,
  duplicates: 1,
  skipped: 1,
  warnings: [],
};

function state(overrides: Partial<SchoolSyncState> = {}): SchoolSyncState {
  return {
    configured: true,
    source: 'file',
    running: false,
    lastAttemptAt: new Date(Date.now() - 5 * 60_000).toISOString(),
    lastSuccessAt: new Date(Date.now() - 5 * 60_000).toISOString(),
    lastError: null,
    lastResult: RESULT,
    window: { from: '2026-11-10', to: '2027-06-08' },
    loginBlocked: false,
    attemptsLeft: null,
    ...overrides,
  };
}

const EVENT: SchoolEvent = {
  id: 7,
  title: 'Verifica scritta',
  subject: 'Storia',
  kind: 'verifica',
  description: 'Verifica scritta di Storia',
  allDay: false,
  start: '2026-12-11T20:00:00.000Z',
  end: '2026-12-11T21:00:00.000Z',
  sourceColor: '#F2DEDE',
  firstSeenAt: '2026-12-01T20:00:00.000Z',
  updatedAt: '2026-12-01T20:00:00.000Z',
  removedAt: null,
};

describe('school register helpers', () => {
  it('puts the subject in front of the title once', () => {
    expect(schoolEventTitle(EVENT)).toBe('Storia · Verifica scritta');
    expect(schoolEventTitle({ title: 'Verifica di storia', subject: 'Storia' })).toBe(
      'Verifica di storia',
    );
    expect(schoolEventTitle({ title: 'Colloqui', subject: null })).toBe('Colloqui');
  });

  it('describes what a sync changed', () => {
    expect(describeSyncResult(RESULT)).toBe('10 nuovi; 1 evento illeggibile');
    expect(
      describeSyncResult({
        ...RESULT,
        created: 1,
        updated: 2,
        removed: 1,
        restored: 1,
        skipped: 0,
      }),
    ).toBe('1 nuovo, 2 aggiornati, 1 ricomparso, 1 rimosso');
    expect(describeSyncResult({ ...RESULT, created: 0, skipped: 0 })).toBe('nessuna novità');
  });
});

describe('SchoolSyncStatus', () => {
  it('says when the register is not connected, without a sync button', () => {
    mockApi({});
    renderWithQuery(<SchoolSyncStatus state={state({ configured: false, source: null })} />);
    expect(screen.getByText('Registro scolastico non collegato.')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Sincronizza adesso' })).toBeNull();
  });

  it('shows the last sync and syncs on request', async () => {
    const fetchMock = mockApi({
      'POST /api/school/sync': jsonResponse(state({ lastResult: { ...RESULT, created: 2 } })),
    });
    renderWithQuery(<SchoolSyncStatus state={state()} />);
    expect(screen.getByText(/Registro aggiornato 5 minuti fa \(da file locale\)/)).toBeVisible();
    await userEvent.click(screen.getByRole('button', { name: 'Sincronizza adesso' }));
    expect(
      await screen.findByText('Registro sincronizzato: 2 nuovi; 1 evento illeggibile.'),
    ).toBeInTheDocument();
    expect(findCall(fetchMock, 'POST', '/api/school/sync')?.headers).toMatchObject({
      'x-qg-request': '1',
    });
  });

  it('shows the running state and the last failure', async () => {
    mockApi({
      'POST /api/school/sync': () =>
        jsonResponse(
          {
            error: {
              code: 'SCHOOL_OFFLINE',
              message: 'Il file del registro non contiene JSON valido.',
            },
          },
          502,
        ),
    });
    const { unmount } = renderWithQuery(
      <SchoolSyncStatus
        state={state({ lastError: 'Il file del registro (SOGI_FILE) non esiste.' })}
      />,
    );
    expect(
      screen.getByText(
        /Ultimo tentativo non riuscito: Il file del registro \(SOGI_FILE\) non esiste/,
      ),
    ).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Sincronizza adesso' }));
    expect(
      await screen.findByText('Il file del registro non contiene JSON valido.'),
    ).toBeInTheDocument();

    unmount();
    renderWithQuery(<SchoolSyncStatus state={state({ running: true })} />);
    expect(screen.getByText('Sincronizzazione del registro…')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Sincronizza adesso' })).toBeDisabled();
  });

  it('says when the register refused the login, keeping the manual sync', () => {
    renderWithQuery(
      <SchoolSyncStatus
        state={state({
          source: 'http',
          loginBlocked: true,
          attemptsLeft: 9,
          lastError:
            'Il registro ha rifiutato la password (SOGI_PASSWORD). Tentativi rimasti: 9. La sincronizzazione automatica è sospesa: correggi il .env e premi «Sincronizza adesso».',
        })}
      />,
    );
    expect(
      screen.getByText(/Accesso al registro rifiutato: .*Tentativi rimasti: 9/),
    ).toBeInTheDocument();
    expect(screen.queryByText(/da file locale/)).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Sincronizza adesso' })).toBeEnabled();
  });
});

describe('SchoolEventDialog', () => {
  it('shows subject, kind, time and text of a register event', async () => {
    mockApi({ 'GET /api/school/events/7': jsonResponse(EVENT) });
    renderWithQuery(<SchoolEventDialog id={7} onClose={() => undefined} />);
    expect(await screen.findByRole('heading', { name: 'Verifica scritta' })).toBeInTheDocument();
    expect(screen.getByText('Storia')).toBeInTheDocument();
    expect(screen.getByText('Verifica')).toBeInTheDocument();
    expect(screen.getByText(/11 dic 2026, 21:00–22:00/)).toBeInTheDocument();
    expect(screen.getByText('Verifica scritta di Storia')).toBeInTheDocument();
    expect(screen.getByText(/Importato dal registro scolastico/)).toBeInTheDocument();
    expect(screen.queryByText('Non più presente nel registro')).toBeNull();
  });

  it('marks removed events and shows all-day spans inclusive', async () => {
    mockApi({
      'GET /api/school/events/8': jsonResponse({
        ...EVENT,
        id: 8,
        title: 'Vacanze di Natale',
        subject: null,
        kind: 'appuntamento',
        description: '',
        allDay: true,
        start: '2026-12-23',
        end: '2027-01-07',
        removedAt: '2026-12-02T10:00:00.000Z',
      }),
    });
    renderWithQuery(<SchoolEventDialog id={8} onClose={() => undefined} />);
    expect(await screen.findByText('Non più presente nel registro')).toBeInTheDocument();
    expect(screen.getByText('Non indicata')).toBeInTheDocument();
    expect(screen.getByText(/dal mer 23 dic 2026 al mer 6 gen 2027/)).toBeInTheDocument();
  });

  it('shows loading and errors', async () => {
    mockApi({ 'GET /api/school/events/9': () => neverSettles() });
    const { unmount } = renderWithQuery(<SchoolEventDialog id={9} onClose={() => undefined} />);
    expect(screen.getByLabelText('Caricamento')).toBeInTheDocument();
    unmount();
    mockApi({
      'GET /api/school/events/10': jsonResponse(
        { error: { code: 'NOT_FOUND', message: 'Evento del registro non trovato.' } },
        404,
      ),
    });
    renderWithQuery(<SchoolEventDialog id={10} onClose={() => undefined} />);
    await waitFor(() => {
      expect(screen.getByRole('alert')).toHaveTextContent('Evento del registro non trovato.');
    });
  });
});
