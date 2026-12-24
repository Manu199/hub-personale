import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { QGBadge } from './qg-motion';
import { QGRing } from './qg-progress';
import { QGSaveButton } from './qg-save-button';
import { QGSegment } from './qg-segment';

describe('QGRing', () => {
  // The burst is an animation: switched on here, everywhere else tests run without.
  beforeEach(() => {
    vi.stubEnv('MODE', 'development');
  });
  afterEach(() => {
    vi.unstubAllEnvs();
  });
  const ring = (container: HTMLElement) => container.querySelector('.qg-ring');

  it('stays past the goal from the data alone, without a burst when it appears', () => {
    const { container, rerender } = render(<QGRing done={7} goal={5} children="7/5" />);
    expect(ring(container)).toHaveClass('is-over');
    expect(container.querySelector('.qg-burst')).toBeNull();
    // New data, but nobody touched it.
    rerender(<QGRing done={8} goal={5} children="8/5" />);
    expect(container.querySelector('.qg-burst')).toBeNull();
  });

  it('bursts with «+N» when a touch goes past the goal', () => {
    const { container, rerender } = render(<QGRing done={5} goal={5} taps={0} children="5/5" />);
    expect(ring(container)).toHaveClass('is-complete');
    rerender(<QGRing done={5} goal={5} taps={1} children="5/5" />);
    expect(container.querySelector('.qg-burst')).toBeNull();
    rerender(<QGRing done={6} goal={5} taps={1} children="6/5" />);
    expect(container.querySelector('.qg-plus')).toHaveTextContent('+1');
    expect(ring(container)).toHaveClass('is-over');
  });
});

describe('QGSaveButton', () => {
  const button = () => screen.getByRole('button', { name: 'Salva' });
  const show = (status: 'idle' | 'pending' | 'success' | 'error', submittedAt: number) => (
    <QGSaveButton mutation={{ status, submittedAt }}>Salva</QGSaveButton>
  );

  it('goes through saving and saved, then is ready again', async () => {
    vi.useFakeTimers();
    const { rerender } = render(show('idle', 0));
    expect(button()).toHaveAttribute('data-state', 'idle');
    rerender(show('pending', 1));
    expect(button()).toHaveAttribute('data-state', 'loading');
    expect(button()).toBeDisabled();
    rerender(show('success', 1));
    expect(button()).toHaveAttribute('data-state', 'done');
    await act(() => vi.advanceTimersByTimeAsync(1700));
    expect(button()).toHaveAttribute('data-state', 'idle');
    expect(button()).toBeEnabled();
    vi.useRealTimers();
  });

  it('shows a failure but can be pressed again at once', () => {
    const { rerender } = render(show('pending', 1));
    rerender(show('error', 1));
    expect(button()).toHaveAttribute('data-state', 'error');
    expect(button()).toBeEnabled();
  });
});

describe('QGSegment', () => {
  it('tells which option is chosen and reports the choice', async () => {
    const onChange = vi.fn();
    render(
      <QGSegment
        label="Vista"
        options={[
          { value: 'month', label: 'Mese' },
          { value: 'day', label: 'Giorno' },
        ]}
        value="month"
        onChange={onChange}
      />,
    );
    expect(screen.getByRole('button', { name: 'Mese', pressed: true })).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Giorno', pressed: false }));
    expect(onChange.mock.calls[0]?.[0]).toBe('day');
  });
});

describe('QGBadge', () => {
  it('is announced with words and disappears at zero', () => {
    const { container, rerender } = render(<QGBadge count={120} label="120 schede da ripassare" />);
    expect(container).toHaveTextContent('99+');
    expect(screen.getByText('120 schede da ripassare')).toBeInTheDocument();
    rerender(<QGBadge count={0} label="0 schede da ripassare" />);
    expect(container).toBeEmptyDOMElement();
  });
});
