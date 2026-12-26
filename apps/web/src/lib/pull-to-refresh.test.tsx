import { QueryClient, QueryClientProvider, QueryObserver } from '@tanstack/react-query';
import { act, render } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { PullToRefresh } from './pull-to-refresh';
import { currentPage } from './tabs';

function setup(content = '') {
  const client = new QueryClient();
  const refetch = vi.spyOn(client, 'refetchQueries').mockResolvedValue();
  const pages = document.createElement('div');
  pages.className = 'qg-pages';
  pages.innerHTML = '<div class="qg-page"><div>' + content + '</div></div>';
  document.body.append(pages);
  currentPage.current = pages.querySelector<HTMLElement>('.qg-page');
  render(
    <QueryClientProvider client={client}>
      <PullToRefresh enabled />
    </QueryClientProvider>,
  );
  const touch = (type: string, x: number, y: number, fingers = 1, time = 0) => {
    const event = new Event(type, { bubbles: true, cancelable: true });
    Object.assign(event, {
      touches: Array.from({ length: type === 'touchend' ? 0 : fingers }, () => ({
        clientX: x,
        clientY: y,
      })),
    });
    Object.defineProperty(event, 'timeStamp', { value: time });
    (pages.querySelector('#here') ?? pages).dispatchEvent(event);
  };
  /** One finger from (60, 200), in ten steps. */
  const drag = (dx: number, dy: number, { fingers = 1, rest = 0 } = {}) =>
    act(async () => {
      touch('touchstart', 60, 200);
      for (let step = 1; step <= 10; step += 1) {
        touch('touchmove', 60 + (dx * step) / 10, 200 + (dy * step) / 10, fingers, rest);
      }
      touch('touchend', 60 + dx, 200 + dy);
      await Promise.resolve();
    });
  return { drag, refetch, pages, client };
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

  it('leaves alone a long press, two fingers and what moves by itself', async () => {
    const { drag, refetch } = setup();
    await drag(0, 200, { rest: 500 });
    await drag(0, 200, { fingers: 2 });
    expect(refetch).not.toHaveBeenCalled();
    document.querySelector('.qg-pages')?.remove();

    const book = setup('<div data-no-pull><p id="here"></p></div>');
    await book.drag(0, 200);
    expect(book.refetch).not.toHaveBeenCalled();
    document.querySelector('.qg-pages')?.remove();

    const list = setup('<ul id="list"><li id="here"></li></ul>');
    const scrolled = list.pages.querySelector('#list');
    Object.defineProperty(scrolled, 'scrollTop', { value: 40, configurable: true });
    await list.drag(0, 200);
    expect(list.refetch).not.toHaveBeenCalled();
    Object.defineProperty(scrolled, 'scrollTop', { value: 0 });
    await list.drag(0, 200);
    expect(list.refetch).toHaveBeenCalledOnce();
  });

  it('does not read again what never changes', async () => {
    const { drag, refetch, client } = setup();
    refetch.mockRestore();
    const price = vi.fn(() => Promise.resolve(1));
    const cover = vi.fn(() => Promise.resolve(1));
    const stop = [
      new QueryObserver(client, { queryKey: ['price'], queryFn: price }).subscribe(() => undefined),
      new QueryObserver(client, {
        queryKey: ['cover'],
        queryFn: cover,
        staleTime: Infinity,
      }).subscribe(() => undefined),
    ];
    await vi.waitFor(() => {
      expect(client.isFetching()).toBe(0);
    });
    await drag(0, 200);
    expect(price).toHaveBeenCalledTimes(2);
    expect(cover).toHaveBeenCalledOnce();
    for (const unsubscribe of stop) unsubscribe();
  });
});
