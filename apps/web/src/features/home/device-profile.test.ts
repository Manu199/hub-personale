import { describe, expect, it } from 'vitest';
import type { HomeWidget } from '@qg/shared';
import { withOrder } from './device-profile';

describe('withOrder', () => {
  it('reorders the visible cards and leaves the hidden ones where they were', () => {
    const all: HomeWidget[] = [
      { id: 'weather', visible: true },
      { id: 'agenda', visible: false },
      { id: 'tasks', visible: true },
      { id: 'habits', visible: true },
    ];
    expect(withOrder(all, ['habits', 'weather', 'tasks'])).toEqual([
      { id: 'habits', visible: true },
      { id: 'agenda', visible: false },
      { id: 'weather', visible: true },
      { id: 'tasks', visible: true },
    ]);
  });
});
