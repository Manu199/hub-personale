import { act, render } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { heldSwipe, type Swipe } from '@/lib/pager';
import { QGTopProgress } from './qg-motion';

const bar = (container: HTMLElement) => container.querySelector('.qg-topbar');

const pass = (ms: number) => {
  act(() => {
    vi.advanceTimersByTime(ms);
  });
};

describe('page-change bar', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it('makes one whole pass when the section changes, not at the start', () => {
    const { container, rerender } = render(<QGTopProgress active={false} page="a" />);
    expect(bar(container)).toBeNull();
    rerender(<QGTopProgress active={false} page="b" />);
    pass(1100);
    expect(bar(container)).not.toBeNull();
    pass(200);
    expect(bar(container)).toBeNull();
  });

  it('does not show when a swipe opens the page', () => {
    const { container, rerender } = render(<QGTopProgress active={false} page="a" />);
    heldSwipe.current = {} as Swipe;
    rerender(<QGTopProgress active={false} page="b" />);
    heldSwipe.current = null;
    expect(bar(container)).toBeNull();
    pass(500);
    expect(bar(container)).toBeNull();
  });

  it('stays while a slow page loads, then ends its pass', () => {
    const { container, rerender } = render(<QGTopProgress active page="a" />);
    pass(3000);
    expect(bar(container)).toHaveAttribute('role', 'progressbar');
    rerender(<QGTopProgress active={false} page="b" />);
    expect(bar(container)).not.toBeNull();
    pass(1300);
    expect(bar(container)).toBeNull();
  });
});
