import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { jsonResponse, loggedInApi, renderRoute, SECURITY } from '@/test/render';

describe('app shell', () => {
  it('opens on the Home with a greeting and a 2FA reminder', async () => {
    loggedInApi();
    renderRoute('/');
    expect(
      await screen.findByRole('heading', {
        level: 1,
        name: /Buongiorno|Buon pomeriggio|Buonasera|Buonanotte/,
      }),
    ).toBeInTheDocument();
    expect(await screen.findByText("Proteggi l'accesso")).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Attiva la verifica/ })).toHaveAttribute(
      'href',
      '/impostazioni/sicurezza',
    );
  });

  it('hides the 2FA reminder once 2FA is active', async () => {
    loggedInApi({
      'GET /api/auth/security': jsonResponse({ ...SECURITY, totpEnabled: true }),
    });
    renderRoute('/');
    await screen.findByRole('heading', { level: 1 });
    await waitFor(() => {
      expect(screen.queryByText("Proteggi l'accesso")).not.toBeInTheDocument();
    });
  });

  it('shows the sections in both navigations (sidebar and bottom bar)', async () => {
    loggedInApi();
    renderRoute('/');
    const [sidebar, bottomBar] = await screen.findAllByRole('navigation', { name: 'Sezioni' });
    for (const nav of [sidebar, bottomBar]) {
      expect(within(nav!).getByRole('link', { name: 'Oggi' })).toHaveAttribute(
        'aria-current',
        'page',
      );
      expect(within(nav!).getByRole('link', { name: 'Attività' })).toBeInTheDocument();
    }
    expect(within(sidebar!).getByRole('link', { name: 'Impostazioni' })).toBeInTheDocument();
    // On phones the less used sections are under "Altro".
    expect(
      within(bottomBar!).queryByRole('link', { name: 'Impostazioni' }),
    ).not.toBeInTheDocument();
    await userEvent.click(within(bottomBar!).getByRole('button', { name: 'Altro' }));
    const sheet = await screen.findByRole('dialog', { name: 'Altre sezioni' });
    // The kit's sheet: each section is a tile that closes the sheet and navigates.
    expect(within(sheet).getByRole('link', { name: 'Impostazioni' })).toBeInTheDocument();
    await userEvent.click(within(sheet).getByRole('link', { name: 'Drive' }));
    await waitFor(() => {
      expect(screen.queryByRole('dialog', { name: 'Altre sezioni' })).not.toBeInTheDocument();
    });
    expect(await screen.findByRole('heading', { name: 'Drive' })).toBeInTheDocument();
    await userEvent.click(within(bottomBar!).getByRole('button', { name: 'Altro' }));
    const again = await screen.findByRole('dialog', { name: 'Altre sezioni' });
    expect(within(again).getByRole('link', { name: 'Drive' })).toHaveAttribute(
      'aria-current',
      'page',
    );
    // Phones have no sidebar: theme and logout live in the sheet.
    expect(within(again).getByRole('group', { name: 'Tema' })).toBeInTheDocument();
    expect(within(again).getByRole('button', { name: 'Esci' })).toBeInTheDocument();
  });

  it('groups the sidebar and shrinks it to icons, with the [ key too', async () => {
    loggedInApi();
    renderRoute('/');
    const [sidebar] = await screen.findAllByRole('navigation', { name: 'Sezioni' });
    expect(within(sidebar!).getByText('Strumenti')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Riduci la barra laterale' }));
    // Icons only: the headings go, every section keeps its name for screen readers.
    expect(within(sidebar!).queryByText('Strumenti')).not.toBeInTheDocument();
    await userEvent.hover(within(sidebar!).getByRole('link', { name: 'Mercati' }));
    expect(await screen.findByRole('tooltip')).toHaveTextContent('Mercati (g m)');
    expect(localStorage.getItem('qg.sidebar.collapsed')).toBe('1');
    await userEvent.keyboard('[[');
    expect(screen.getByRole('button', { name: 'Riduci la barra laterale' })).toBeInTheDocument();
    expect(localStorage.getItem('qg.sidebar.collapsed')).toBe('0');
  });

  it('navigates with "g i" and shows the shortcut list with "?"', async () => {
    loggedInApi();
    const { router } = renderRoute('/');
    await screen.findByRole('heading', { level: 1 });

    await userEvent.keyboard('gi');
    await waitFor(() => {
      expect(router.state.location.pathname).toBe('/impostazioni/sicurezza');
    });

    await userEvent.keyboard('?');
    expect(
      await screen.findByRole('dialog', { name: 'Scorciatoie da tastiera' }),
    ).toBeInTheDocument();
  });

  it('logs out from the sidebar', async () => {
    let loggedOut = false;
    loggedInApi({
      'POST /api/auth/logout': () => {
        loggedOut = true;
        return jsonResponse({ ok: true });
      },
    });
    const { router } = renderRoute('/');
    await userEvent.click(await screen.findByRole('button', { name: 'Esci' }));
    await waitFor(() => {
      expect(router.state.location.pathname).toBe('/login');
    });
    expect(loggedOut).toBe(true);
  });

  it('shows a friendly 404 page for unknown URLs', async () => {
    loggedInApi();
    renderRoute('/non-esiste');
    expect(await screen.findByRole('heading', { name: 'Pagina non trovata' })).toBeInTheDocument();
  });
});

describe('theme', () => {
  it('switches to dark mode and remembers the choice', async () => {
    loggedInApi();
    renderRoute('/impostazioni/aspetto');
    const dark = await screen.findByRole('radio', { name: /Scuro/ });
    await userEvent.click(dark);
    expect(dark).toHaveAttribute('aria-checked', 'true');
    expect(document.documentElement).toHaveAttribute('data-theme', 'dark');
    expect(localStorage.getItem('qg-theme')).toBe('dark');

    await userEvent.click(screen.getByRole('radio', { name: /Automatico/ }));
    expect(document.documentElement).not.toHaveAttribute('data-theme');
    expect(localStorage.getItem('qg-theme')).toBeNull();
  });

  it('offers light, sand, dark and automatic, and colours the browser bar', async () => {
    const metas = ['light', 'dark', 'sand'].map((scheme) => {
      const meta = document.createElement('meta');
      meta.name = 'theme-color';
      meta.dataset.scheme = scheme;
      document.head.append(meta);
      return meta;
    });
    const media = () => metas.map((meta) => meta.media);
    loggedInApi();
    renderRoute('/impostazioni/aspetto');
    await userEvent.click(await screen.findByRole('radio', { name: /Sabbia/ }));
    const themes = within(screen.getByRole('radiogroup', { name: 'Tema' }));
    expect(themes.getAllByRole('radio').map((radio) => radio.textContent)).toEqual([
      expect.stringMatching(/^Chiaro/),
      expect.stringMatching(/^Sabbia/),
      expect.stringMatching(/^Scuro/),
      expect.stringMatching(/^Automatico/),
    ]);
    expect(document.documentElement).toHaveAttribute('data-theme', 'sand');
    expect(localStorage.getItem('qg-theme')).toBe('sand');
    expect(media()).toEqual(['not all', 'not all', 'all']);

    await userEvent.click(screen.getByRole('radio', { name: /Automatico/ }));
    expect(media()).toEqual([
      '(prefers-color-scheme: light)',
      '(prefers-color-scheme: dark)',
      'not all',
    ]);
    for (const meta of metas) meta.remove();
  });

  it('draws everything in «Clear Glass» with any theme, and goes back to «Classico»', async () => {
    loggedInApi();
    renderRoute('/impostazioni/aspetto');
    await userEvent.click(await screen.findByRole('radio', { name: /Clear Glass/ }));
    await userEvent.click(screen.getByRole('radio', { name: /Sabbia/ }));
    expect(document.documentElement).toHaveAttribute('data-style', 'glass');
    expect(document.documentElement).toHaveAttribute('data-theme', 'sand');
    expect(localStorage.getItem('qg-style')).toBe('glass');

    await userEvent.click(screen.getByRole('radio', { name: /Classico/ }));
    expect(document.documentElement).not.toHaveAttribute('data-style');
    expect(document.documentElement).toHaveAttribute('data-theme', 'sand');
    expect(localStorage.getItem('qg-style')).toBeNull();
    await userEvent.click(screen.getByRole('radio', { name: /Automatico/ }));
  });
});
