import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { QGHoldButton } from './qg-hold-button';

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
});

const wait = (ms: number) => {
  act(() => {
    vi.advanceTimersByTime(ms);
  });
};

it('acts only when held to the end', () => {
  const onHeld = vi.fn();
  render(<QGHoldButton onHeld={onHeld}>Elimina</QGHoldButton>);
  const button = screen.getByRole('button', { name: 'Elimina' });

  fireEvent.pointerDown(button);
  wait(700);
  fireEvent.pointerUp(button);
  fireEvent.click(button);
  wait(2000);
  expect(onHeld).not.toHaveBeenCalled();

  fireEvent.pointerDown(button);
  wait(1000);
  expect(onHeld).toHaveBeenCalledOnce();

  fireEvent.keyDown(button, { key: 'Enter' });
  wait(1000);
  expect(onHeld).toHaveBeenCalledTimes(2);
});
