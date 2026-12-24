import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { deleteWithUndo, offerUndo, usePendingDeletes } from './undo';

const bar = () => document.querySelector('.qg-undo');
const undo = () => bar()?.querySelector('button')?.click();

describe('deleteWithUndo', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(async () => {
    await vi.runAllTimersAsync();
    vi.useRealTimers();
  });

  it('hides the row at once and deletes only when the time is over', async () => {
    const pending = renderHook(() => usePendingDeletes());
    const run = vi.fn(() => Promise.resolve());
    act(() => void deleteWithUndo('expense:1', 'Spesa eliminata.', run));
    expect(pending.result.current.has('expense:1')).toBe(true);
    expect(bar()).toHaveTextContent('Spesa eliminata.');

    await act(() => vi.advanceTimersByTimeAsync(4900));
    expect(run).not.toHaveBeenCalled();
    await act(() => vi.advanceTimersByTimeAsync(200));
    expect(run).toHaveBeenCalledOnce();
    expect(bar()).toBeNull();
    expect(pending.result.current.size).toBe(0);
  });

  it('brings the row back and never deletes after «Annulla»', async () => {
    const pending = renderHook(() => usePendingDeletes());
    const run = vi.fn(() => Promise.resolve());
    act(() => void deleteWithUndo('expense:1', 'Spesa eliminata.', run));
    await act(async () => {
      undo();
      await vi.runAllTimersAsync();
    });
    expect(run).not.toHaveBeenCalled();
    expect(pending.result.current.size).toBe(0);
  });

  it('completes the previous deletion when another one starts', async () => {
    const first = vi.fn(() => Promise.resolve());
    const second = vi.fn(() => Promise.resolve());
    void deleteWithUndo('a', 'Prima.', first);
    void deleteWithUndo('b', 'Seconda.', second);
    await vi.advanceTimersByTimeAsync(0);
    expect(first).toHaveBeenCalledOnce();
    expect(second).not.toHaveBeenCalled();
    expect(document.querySelectorAll('.qg-undo')).toHaveLength(1);
    expect(bar()).toHaveTextContent('Seconda.');
  });

  it('does not lose the deletion when the app is left', async () => {
    const run = vi.fn(() => Promise.resolve());
    void deleteWithUndo('a', 'Eliminata.', run);
    window.dispatchEvent(new Event('pagehide'));
    await vi.advanceTimersByTimeAsync(0);
    expect(run).toHaveBeenCalledOnce();
  });

  it('gives the row back when the server refuses', async () => {
    const pending = renderHook(() => usePendingDeletes());
    act(() => void deleteWithUndo('a', 'Eliminata.', () => Promise.reject(new Error('no'))));
    await act(() => vi.advanceTimersByTimeAsync(5100));
    expect(pending.result.current.size).toBe(0);
  });
});

describe('offerUndo', () => {
  it('reverts what was done only when asked', async () => {
    const revert = vi.fn(() => Promise.resolve());
    const done = offerUndo('Voce spostata nel cestino.', revert);
    undo();
    await done;
    expect(revert).toHaveBeenCalledOnce();
  });
});
