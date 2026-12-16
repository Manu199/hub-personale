import { describe, expect, it } from 'vitest';
import { addDays, daysCovered, markDays, monthGrid, shiftMonth } from './month-grid';

describe('monthGrid', () => {
  it('covers December 2026 in Monday-first weeks', () => {
    const weeks = monthGrid('2026-12');
    // 1 December 2026 is a Tuesday: the grid starts on Monday 30 November.
    expect(weeks[0]?.[0]).toEqual({ date: '2026-11-30', inMonth: false });
    expect(weeks[0]?.[1]).toEqual({ date: '2026-12-01', inMonth: true });
    expect(weeks.at(-1)?.[6]).toEqual({ date: '2027-01-03', inMonth: false });
    expect(weeks).toHaveLength(5);
    expect(weeks.every((week) => week.length === 7)).toBe(true);
  });

  it('needs only four weeks for a February starting on Monday', () => {
    const weeks = monthGrid('2027-02');
    expect(weeks).toHaveLength(4);
    expect(weeks[0]?.[0]?.date).toBe('2027-02-01');
    expect(weeks.at(-1)?.[6]?.date).toBe('2027-02-28');
  });
});

describe('date steps', () => {
  it('crosses month and year ends', () => {
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
    expect(addDays('2027-03-01', -1)).toBe('2027-02-28');
    expect(shiftMonth('2026-12', 1)).toBe('2027-01');
    expect(shiftMonth('2026-01', -1)).toBe('2025-12');
  });
});

describe('daysCovered', () => {
  it('reads all-day events with an exclusive end', () => {
    expect(daysCovered({ allDay: true, start: '2026-12-24', end: '2026-12-27' })).toEqual([
      '2026-12-24',
      '2026-12-25',
      '2026-12-26',
    ]);
  });

  it('puts timed events on their Italian dates', () => {
    // 23:30 UTC on 15 December is 00:30 of the 16th in Rome.
    expect(
      daysCovered({ allDay: false, start: '2026-12-15T23:30:00Z', end: '2026-12-16T00:30:00Z' }),
    ).toEqual(['2026-12-16']);
  });

  it('keeps an event ending at midnight on its own day', () => {
    expect(
      daysCovered({ allDay: false, start: '2026-12-15T20:00:00Z', end: '2026-12-15T23:00:00Z' }),
    ).toEqual(['2026-12-15']);
  });

  it('spans the nights of a timed event over several days', () => {
    expect(
      daysCovered({ allDay: false, start: '2026-12-15T09:00:00Z', end: '2026-12-17T09:00:00Z' }),
    ).toEqual(['2026-12-15', '2026-12-16', '2026-12-17']);
  });
});

describe('markDays', () => {
  it('counts items and keeps each colour once', () => {
    const marks = markDays([
      { allDay: true, start: '2026-12-16', end: '2026-12-17', color: '#ff0000' },
      {
        allDay: false,
        start: '2026-12-16T10:00:00Z',
        end: '2026-12-16T11:00:00Z',
        color: '#ff0000',
      },
      { allDay: true, start: '2026-12-16', end: '2026-12-18', color: '#00ff00' },
    ]);
    expect(marks.get('2026-12-16')).toEqual({ count: 3, colors: ['#ff0000', '#00ff00'] });
    expect(marks.get('2026-12-17')).toEqual({ count: 1, colors: ['#00ff00'] });
    expect(marks.has('2026-12-18')).toBe(false);
  });
});
