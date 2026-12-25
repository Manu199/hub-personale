import { render } from '@testing-library/react';
import { expect, it } from 'vitest';
import { QGServiceDot } from './qg-motion';

it('pulses only while the service answers', () => {
  const dot = (status: 'up' | 'down' | 'unknown') =>
    render(<QGServiceDot status={status} />).container.firstElementChild;
  // `is-delayed` is what stops the kit's pulse.
  expect(dot('up')).toHaveClass('qg-live');
  expect(dot('up')).not.toHaveClass('is-delayed');
  expect(dot('down')).toHaveClass('is-delayed', 'bg-destructive');
  expect(dot('unknown')).toHaveClass('is-delayed');
  expect(dot('unknown')).not.toHaveClass('bg-destructive');
});
