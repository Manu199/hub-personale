import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import type { Card, ReviewQueue } from '@qg/shared';
import { findCall, jsonResponse, loggedInApi, renderRoute } from '@/test/render';
import { formatInterval } from './format-interval';

function card(overrides: Partial<Card> = {}): Card {
  return {
    id: 1,
    entryId: '01937a00-0000-7000-8000-000000000001',
    entryTitle: 'Reti: VLAN',
    kind: 'basic',
    front: 'Che cos’è una VLAN?',
    back: 'Una LAN virtuale separata a livello 2.',
    clozeOrdinal: null,
    groupId: null,
    state: 'review',
    due: '2026-12-02T08:00:00.000Z',
    reps: 3,
    lapses: 0,
    suspended: false,
    lastReview: '2026-11-25T08:00:00.000Z',
    createdAt: '2026-11-01T08:00:00.000Z',
    ...overrides,
  };
}

const INTERVALS = { 1: 10 / 1440, 2: 1, 3: 4, 4: 12 };

function queue(cards: Card[]): ReviewQueue {
  return {
    counts: { new: 0, learning: 0, review: cards.length, total: cards.length },
    cards: cards.map((item) => ({ ...item, intervals: INTERVALS })),
    nextLearningAt: null,
  };
}

describe('formatInterval', () => {
  it('speaks in minutes, hours, days, months and years', () => {
    expect(formatInterval(0.0001)).toBe('<1 min');
    expect(formatInterval(10 / 1440)).toBe('10 min');
    expect(formatInterval(0.25)).toBe('6 h');
    expect(formatInterval(4)).toBe('4 g');
    expect(formatInterval(62)).toBe('2 mesi');
    expect(formatInterval(547)).toBe('1,5 anni');
  });
});

describe('review session', () => {
  it('shows the question, reveals the answer and rates it', async () => {
    let answered = false;
    const fetchMock = loggedInApi({
      'GET /api/diary/tags': jsonResponse({ tags: [{ path: 'scuola', count: 2 }] }),
      'GET /api/review/queue': () => jsonResponse(queue(answered ? [] : [card()])),
      'POST /api/review/cards/1/answer': () => {
        answered = true;
        return jsonResponse({ card: card() });
      },
    });
    renderRoute('/ripasso');
    expect(await screen.findByText('Che cos’è una VLAN?')).toBeInTheDocument();
    expect(screen.queryByText(/LAN virtuale/)).not.toBeInTheDocument();

    await userEvent.click(screen.getByRole('button', { name: 'Mostra la risposta' }));
    expect(screen.getByText('Una LAN virtuale separata a livello 2.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Bene\s*4 g/ })).toBeInTheDocument();

    await userEvent.click(screen.getByRole('button', { name: /Bene/ }));
    expect(await screen.findByRole('heading', { name: 'Hai finito per oggi' })).toBeInTheDocument();
    const body = findCall(fetchMock, 'POST', '/api/review/cards/1/answer')?.body as {
      rating: number;
      durationMs: number;
    };
    expect(body.rating).toBe(3);
    expect(body.durationMs).toBeGreaterThanOrEqual(0);
  });

  it('hides the asked part of a cloze card and answers from the keyboard', async () => {
    const fetchMock = loggedInApi({
      'GET /api/diary/tags': jsonResponse({ tags: [] }),
      'GET /api/review/queue': jsonResponse(
        queue([
          card({
            kind: 'cloze',
            front: 'Lo switch lavora a {{c1::livello 2::livello?}}, il router a {{c2::livello 3}}.',
            back: '',
            clozeOrdinal: 1,
            groupId: 'g1',
          }),
        ]),
      ),
      'POST /api/review/cards/1/answer': jsonResponse({ card: card() }),
    });
    renderRoute('/ripasso');
    expect(await screen.findByText('[livello?]')).toBeInTheDocument();
    // The other deletion stays visible.
    expect(screen.getByText(/il router a livello 3/)).toBeInTheDocument();

    await userEvent.keyboard(' ');
    expect(screen.getByText('livello 2')).toBeInTheDocument();
    await userEvent.keyboard('1');
    await waitFor(() => {
      expect(
        (findCall(fetchMock, 'POST', '/api/review/cards/1/answer')?.body as { rating: number })
          .rating,
      ).toBe(1);
    });
  });

  it('says when there is nothing to review', async () => {
    loggedInApi({
      'GET /api/diary/tags': jsonResponse({ tags: [] }),
      'GET /api/review/queue': jsonResponse(queue([])),
    });
    renderRoute('/ripasso');
    expect(await screen.findByRole('heading', { name: 'Niente da ripassare' })).toBeInTheDocument();
  });
});
