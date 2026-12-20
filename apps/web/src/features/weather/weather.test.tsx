import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import type { WeatherDetails } from '@qg/shared';
import { findCall, jsonResponse, loggedInApi, renderRoute } from '@/test/render';

const details = (location: string): WeatherDetails => ({
  location,
  current: {
    temperature: 7,
    apparentTemperature: 5,
    code: 3,
    isDay: true,
    humidity: 70,
    windSpeed: 8,
    windGusts: 15,
    windDirection: 90,
    precipitation: 0,
    pressure: 1015,
    cloudCover: 90,
    uvIndex: 1,
    visibility: 20_000,
    dewPoint: 2,
  },
  hours: [],
  days: [],
  updatedAt: '2026-12-02T09:00:00.000Z',
  stale: false,
});

const ROMA = { id: 'casa', name: 'Roma', region: null, onHome: true };
const TORINO = { id: '3165524', name: 'Torino', region: 'Piemonte, Italia', onHome: false };

describe('weather page', () => {
  it('adds a city, opens it and puts it on the Home', async () => {
    const fetchMock = loggedInApi({
      'GET /api/home/weather/details': (_init, url) =>
        jsonResponse(details(url.searchParams.get('citta') === 'casa' ? 'Roma' : 'Torino')),
      'GET /api/home/weather/places': jsonResponse({ places: [ROMA] }),
      'GET /api/home/weather/search': jsonResponse({
        cities: [
          {
            id: TORINO.id,
            name: TORINO.name,
            region: TORINO.region,
            latitude: 45.07,
            longitude: 7.69,
          },
        ],
      }),
      'POST /api/home/weather/places': jsonResponse({ places: [ROMA, TORINO] }, 201),
      'PATCH /api/home/weather/places/3165524': jsonResponse({
        places: [ROMA, { ...TORINO, onHome: true }],
      }),
    });
    renderRoute('/meteo');
    await userEvent.click(await screen.findByRole('button', { name: 'Gestisci' }));
    const dialog = await screen.findByRole('dialog', { name: 'Città' });
    await userEvent.type(within(dialog).getByLabelText('Cerca una città'), 'torino');
    await userEvent.click(
      await within(dialog).findByRole('button', { name: /Torino.*Piemonte, Italia/ }),
    );
    const onHome = await within(dialog).findByRole('checkbox', {
      name: 'Mostra Torino nella Home',
    });
    expect(onHome).not.toBeChecked();
    await userEvent.click(onHome);
    await waitFor(() => {
      expect(onHome).toBeChecked();
    });
    expect(findCall(fetchMock, 'PATCH', '/api/home/weather/places/3165524')?.body).toEqual({
      onHome: true,
    });
    await userEvent.keyboard('{Escape}');
    // The new city is the one on screen.
    expect(await screen.findByRole('button', { name: 'Torino' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
  });
});
