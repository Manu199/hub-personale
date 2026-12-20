import { act, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it } from 'vitest';
import { setChosenTabs, tabOrder } from '@/lib/tabs';
import { loggedInApi, renderRoute } from '@/test/render';

const DEFAULT = ['/diario', '/calendario', '/attivita'];

afterEach(() => {
  act(() => {
    setChosenTabs(DEFAULT);
  });
  localStorage.clear();
});

describe('bottom bar settings', () => {
  it('swaps a section, keeps at most five buttons and remembers the choice', async () => {
    loggedInApi();
    renderRoute('/impostazioni/barra');
    const inBar = await screen.findByRole('list', { name: 'Nella barra' });
    // The bar is full: the others cannot be added yet.
    expect(screen.getByRole('checkbox', { name: 'Libri' })).toBeDisabled();
    await userEvent.click(within(inBar).getByRole('checkbox', { name: 'Attività' }));
    await userEvent.click(screen.getByRole('checkbox', { name: 'Libri' }));
    await userEvent.click(screen.getByRole('button', { name: 'Sposta prima «Libri»' }));

    const [, bottomBar] = screen.getAllByRole('navigation', { name: 'Sezioni' });
    const labels = within(bottomBar!)
      .getAllByRole('link')
      .map((link) => link.textContent);
    expect(labels).toEqual(['Oggi', 'Diario', 'Libri', 'Calendario']);
    expect(JSON.parse(localStorage.getItem('qg.tabs') ?? '')).toEqual([
      '/diario',
      '/libri',
      '/calendario',
    ]);

    // What left the bar is under «Altro».
    await userEvent.click(within(bottomBar!).getByRole('button', { name: 'Altro' }));
    const sheet = await screen.findByRole('dialog', { name: 'Altre sezioni' });
    expect(within(sheet).getByRole('link', { name: 'Attività' })).toBeInTheDocument();
    expect(within(sheet).queryByRole('link', { name: 'Libri' })).not.toBeInTheDocument();
  });

  it('ignores unknown sections, repetitions and whatever exceeds the limit', () => {
    act(() => {
      setChosenTabs(['/nulla', '/', '/meteo', '/meteo', '/drive', '/musica', '/libri']);
    });
    expect(tabOrder()).toEqual(['/', '/meteo', '/drive', '/musica']);
  });
});
