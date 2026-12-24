import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, render } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { PullToRefresh } from './pull-to-refresh';
import { currentPage } from './tabs';

function setup() {
  const client = new QueryClient();
  const refetch = vi.spyOn(client, 'refetchQueries').mockResolvedValue();
  const pages = document.createElement('div');
  pages.className = 'qg-pages';
  pages.innerHTML = '<div class="qg-page"><div></div></div>';
  document.body.append(pages);
  currentPage.current = pages.querySelector<HTMLElement>('.qg-page');
  render(
    <QueryClientProvider client={client}>
      <PullToRefresh enabled />
    </QueryClientProvider>,
  );
  const touch = (type: string, x: number, y: number) => {
    const event = new Event(type, { bubbles: true, cancelable: true });
    Object.assign(event, { touches: type === 'touchend' ? [] : [{ clientX: x, clientY: y }] });
    pages.dispatchEvent(event);
  };
  /** One finger from (60, 200), in ten steps. */
  const drag = (dx: number, dy: number) =>
    act(async () => {
      touch('touchstart', 60, 200);
      for (let step = 1; step <= 10; step += 1) {
        touch('touchmove', 60 + (dx * step) / 10, 200 + (dy * step) / 10);
      }
      touch('touchend', 60 + dx, 200 + dy);
      await Promise.resolve();
    });
  return { drag, refetch };
}

afterEach(() => {
  document.querySelector('.qg-pages')?.remove();
  currentPage.current = null;
});

describe('PullToRefresh', () => {
  it('refreshes when the page is pulled down', async () => {
    const { drag, refetch } = setup();
    await drag(20, 200);
    expect(refetch).toHaveBeenCalledOnce();
  });

  it('ignores a sideways swipe that also drifts down', async () => {
    const { drag, refetch } = setup();
    await drag(260, 170);
    expect(refetch).not.toHaveBeenCalled();
  });
});
