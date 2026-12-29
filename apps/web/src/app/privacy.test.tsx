import { act, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { ExpenseMonth } from '@qg/shared';
import {
  PRIVACY_STORAGE_KEY,
  SHAKE_STORAGE_KEY,
  START_HIDDEN_STORAGE_KEY,
  getPrivacyState,
  loadPrivacyState,
  setPrivacyHidden,
  startPrivacy,
  togglePrivacy,
} from '@/lib/privacy';
import { setMotionStatus } from '@/lib/shake';
import { romeToday } from '@/lib/rome-time';
import { jsonResponse, loggedInApi, renderRoute } from '@/test/render';

const today = romeToday();
const EXPENSES: ExpenseMonth = {
  month: today.slice(0, 7),
  expenses: [
    {
      id: 1,
      amountCents: 4250,
      category: 'Cibo',
      note: 'spesa',
      date: today,
      createdAt: '2026-12-02T08:00:00.000Z',
      walletState: null,
      walletError: null,
    },
  ],
  totalCents: 4250,
  previousTotalCents: 0,
  previousPeriodCents: 0,
  byCategory: [{ category: 'Cibo', totalCents: 4250, previousCents: 0, count: 1 }],
  trend: [{ month: today.slice(0, 7), totalCents: 4250 }],
  categories: ['Cibo'],
};

/** Makes the test browser look like a phone with a motion sensor (and, optionally, iOS). */
function fakeMotionSensor(requestPermission?: () => Promise<'granted' | 'denied'>) {
  class FakeDeviceMotionEvent extends Event {}
  if (requestPermission) {
    Object.assign(FakeDeviceMotionEvent, { requestPermission });
  }
  Object.defineProperty(window, 'DeviceMotionEvent', {
    value: FakeDeviceMotionEvent,
    configurable: true,
    writable: true,
  });
  Object.defineProperty(window, 'isSecureContext', { value: true, configurable: true });
}

function motion(x: number, time: number) {
  const event = new Event('devicemotion');
  Object.defineProperties(event, {
    acceleration: { value: { x, y: 0, z: 0 } },
    accelerationIncludingGravity: { value: { x, y: 0, z: 9.81 } },
    timeStamp: { value: time },
  });
  window.dispatchEvent(event);
}

/** Three strong back-and-forth jolts in under half a second, starting at `start` ms. */
function shakePhone(start: number) {
  act(() => {
    for (let peak = 0; peak < 3; peak++) {
      const at = start + peak * 120;
      motion(peak % 2 === 0 ? 20 : -20, at);
      motion(0, at + 40);
    }
  });
}

afterEach(() => {
  Reflect.deleteProperty(window, 'DeviceMotionEvent');
  Reflect.deleteProperty(window, 'isSecureContext');
  setMotionStatus('unknown');
});

describe('privacy state', () => {
  it('toggles, is saved on the device and marks <html>', () => {
    expect(getPrivacyState().hidden).toBe(false);
    togglePrivacy();
    expect(getPrivacyState().hidden).toBe(true);
    expect(localStorage.getItem(PRIVACY_STORAGE_KEY)).toBe('1');
    expect(document.documentElement.dataset.privacy).toBe('on');

    togglePrivacy();
    expect(localStorage.getItem(PRIVACY_STORAGE_KEY)).toBeNull();
    expect(document.documentElement.dataset.privacy).toBeUndefined();
  });

  it('restores the saved choice when the app opens again', () => {
    localStorage.setItem(PRIVACY_STORAGE_KEY, '1');
    localStorage.setItem(SHAKE_STORAGE_KEY, '1');
    loadPrivacyState();
    expect(getPrivacyState()).toEqual({ hidden: true, shake: true, startHidden: false });
  });
});

describe('two finger tap', () => {
  type Finger = [id: number, x: number, y: number];
  function touch(type: string, touches: Finger[], changed: Finger[], time: number) {
    const list = (fingers: Finger[]) =>
      fingers.map(([identifier, clientX, clientY]) => ({ identifier, clientX, clientY }));
    const event = new Event(type, { bubbles: true, cancelable: true });
    Object.defineProperties(event, {
      touches: { value: list(touches) },
      changedTouches: { value: list(changed) },
      timeStamp: { value: time },
    });
    act(() => {
      window.dispatchEvent(event);
    });
    return event;
  }
  const A: Finger = [1, 100, 200];
  const B: Finger = [2, 180, 210];

  it('hides and shows, but only when the two fingers stay still and leave soon', async () => {
    loggedInApi({ 'GET /api/expenses': jsonResponse(EXPENSES) });
    renderRoute('/spese');
    await screen.findByText('spesa');
    const hidden = () => getPrivacyState().hidden;

    // One finger.
    touch('touchstart', [A], [A], 1000);
    touch('touchend', [], [A], 1100);
    expect(hidden()).toBe(false);
    // A pinch.
    touch('touchstart', [A], [A], 2000);
    touch('touchstart', [A, B], [B], 2030);
    touch('touchmove', [A, [2, 240, 210]], [[2, 240, 210]], 2100);
    touch('touchend', [], [A, B], 2200);
    expect(hidden()).toBe(false);
    // Too long.
    touch('touchstart', [A, B], [A, B], 3000);
    touch('touchend', [], [A, B], 3600);
    expect(hidden()).toBe(false);
    // Three fingers.
    const C: Finger = [3, 250, 200];
    touch('touchstart', [A, B], [A, B], 4000);
    touch('touchstart', [A, B, C], [C], 4020);
    touch('touchend', [], [A, B, C], 4100);
    expect(hidden()).toBe(false);

    touch('touchstart', [A], [A], 5000);
    touch('touchstart', [A, B], [B], 5040);
    touch('touchend', [A], [B], 5120);
    expect(touch('touchend', [], [A], 5150).defaultPrevented).toBe(true);
    expect(hidden()).toBe(true);
    expect(await screen.findByText('Dati sensibili nascosti.')).toBeInTheDocument();

    touch('touchstart', [A, B], [A, B], 6000);
    touch('touchend', [], [A, B], 6100);
    expect(hidden()).toBe(false);
  });
});

describe('privacy mode in the app', () => {
  it('hides the amounts with the eye button and shows them again', async () => {
    loggedInApi({ 'GET /api/expenses': jsonResponse(EXPENSES) });
    renderRoute('/spese');
    expect((await screen.findAllByText('42,50 €')).length).toBeGreaterThan(0);

    // One button in the sidebar, one in the phone header: either works.
    const [toggle] = screen.getAllByRole('button', { name: 'Nascondi i dati sensibili' });
    await userEvent.click(toggle!);
    expect(screen.queryByText('42,50 €')).not.toBeInTheDocument();
    expect(screen.getAllByText('•••••').length).toBeGreaterThan(0);
    expect(screen.getByText('spesa')).toBeInTheDocument();
    expect(localStorage.getItem(PRIVACY_STORAGE_KEY)).toBe('1');

    const [show] = screen.getAllByRole('button', { name: 'Mostra i dati sensibili' });
    expect(show).toHaveAttribute('aria-pressed', 'true');
    await userEvent.click(show!);
    expect((await screen.findAllByText('42,50 €')).length).toBeGreaterThan(0);
  });

  it('starts hidden when the mode was left on', async () => {
    setPrivacyHidden(true);
    loggedInApi({ 'GET /api/expenses': jsonResponse(EXPENSES) });
    renderRoute('/spese');
    expect(await screen.findByText('spesa')).toBeInTheDocument();
    expect(screen.queryByText('42,50 €')).not.toBeInTheDocument();
  });

  it('shaking the phone toggles the mode when «Scuoti per nascondere» is on', async () => {
    fakeMotionSensor();
    localStorage.setItem(SHAKE_STORAGE_KEY, '1');
    loadPrivacyState();
    loggedInApi({ 'GET /api/expenses': jsonResponse(EXPENSES) });
    renderRoute('/spese');
    await screen.findByText('spesa');

    shakePhone(1000);
    expect(getPrivacyState().hidden).toBe(true);
    expect(screen.queryByText('42,50 €')).not.toBeInTheDocument();
    expect(await screen.findByText('Dati sensibili nascosti.')).toBeInTheDocument();

    // Still shaking inside the debounce: nothing changes.
    shakePhone(1400);
    expect(getPrivacyState().hidden).toBe(true);

    shakePhone(3000);
    expect(getPrivacyState().hidden).toBe(false);
  });

  it('ignores shaking when the setting is off', async () => {
    fakeMotionSensor();
    loggedInApi({ 'GET /api/expenses': jsonResponse(EXPENSES) });
    renderRoute('/spese');
    await screen.findByText('spesa');
    shakePhone(1000);
    expect(getPrivacyState().hidden).toBe(false);
  });
});

describe('privacy settings', () => {
  it('never asks iOS for the sensor on its own after a restart, only from «Riattiva»', async () => {
    const requestPermission = vi.fn(() => Promise.resolve('granted' as const));
    fakeMotionSensor(requestPermission);
    localStorage.setItem(SHAKE_STORAGE_KEY, '1');
    loadPrivacyState();
    loggedInApi();
    renderRoute('/impostazioni/privacy');
    await userEvent.click(await screen.findByText(/In pausa/));
    expect(requestPermission).not.toHaveBeenCalled();

    await userEvent.click(screen.getByRole('button', { name: 'Riattiva' }));
    expect(requestPermission).toHaveBeenCalledOnce();
    expect(await screen.findByText(/Attivo finché non chiudi QG/)).toBeInTheDocument();
  });

  it('«Riparti sempre nascosto» hides everything each time the app is opened', async () => {
    loggedInApi();
    renderRoute('/impostazioni/privacy');
    await userEvent.click(await screen.findByRole('checkbox', { name: 'Riparti sempre nascosto' }));
    expect(localStorage.getItem(START_HIDDEN_STORAGE_KEY)).toBe('1');
    expect(getPrivacyState().hidden).toBe(false);
    startPrivacy();
    expect(getPrivacyState().hidden).toBe(true);
  });

  it('says when the browser has no motion sensor', async () => {
    loggedInApi();
    renderRoute('/impostazioni/privacy');
    const shake = await screen.findByRole('checkbox', { name: 'Scuoti per nascondere' });
    expect(shake).toBeDisabled();
    expect(screen.getByText(/non dà accesso al sensore di movimento/)).toBeInTheDocument();
  });

  it('asks iOS for the sensor from the tap that enables shaking', async () => {
    const requestPermission = vi.fn(() => Promise.resolve('granted' as const));
    fakeMotionSensor(requestPermission);
    loggedInApi();
    renderRoute('/impostazioni/privacy');
    expect(await screen.findByText(/chiederà il permesso/)).toBeInTheDocument();

    await userEvent.click(screen.getByRole('checkbox', { name: 'Scuoti per nascondere' }));
    expect(requestPermission).toHaveBeenCalledOnce();
    await waitFor(() => {
      expect(getPrivacyState().shake).toBe(true);
    });
    expect(screen.getByRole('checkbox', { name: 'Scuoti per nascondere' })).toBeChecked();
    expect(localStorage.getItem(SHAKE_STORAGE_KEY)).toBe('1');
  });

  it('stays off and explains when iOS refuses the sensor', async () => {
    fakeMotionSensor(() => Promise.resolve('denied'));
    loggedInApi();
    renderRoute('/impostazioni/privacy');
    await userEvent.click(await screen.findByRole('checkbox', { name: 'Scuoti per nascondere' }));
    expect(await screen.findByText(/permesso .* è stato negato/)).toBeInTheDocument();
    expect(getPrivacyState().shake).toBe(false);
  });

  it('switches the mode from the settings too', async () => {
    loggedInApi();
    renderRoute('/impostazioni/privacy');
    await userEvent.click(
      await screen.findByRole('checkbox', { name: 'Nascondi i dati sensibili' }),
    );
    expect(getPrivacyState().hidden).toBe(true);
  });
});
