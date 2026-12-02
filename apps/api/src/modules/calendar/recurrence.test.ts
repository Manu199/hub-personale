import { describe, expect, it } from 'vitest';
import { AppError } from '../../lib/errors';
import {
  baseOccurrence,
  expandSeries,
  hasOccurrence,
  normalizeRule,
  remapExceptions,
  seriesSpan,
  truncateBefore,
  wallTimeMs,
  type Series,
  type Timing,
} from './recurrence';

const ROME = 'Europe/Rome';
const iso = (ms: number) => new Date(ms).toISOString();
const rome = (date: string, hour: number, minute = 0) => wallTimeMs(date, hour, minute, ROME);
const window = (from: string, to: string) => ({ start: rome(from, 0), end: rome(to, 0) });

/** Evening lessons Monday to Friday, 18:00-22:00 Italian time. */
function lessons(rrule = 'FREQ=WEEKLY;BYDAY=MO,TU,WE,TH,FR', exdates: string[] = []): Series {
  return {
    timing: { allDay: false, startAt: rome('2027-03-22', 18), endAt: rome('2027-03-22', 22) },
    timeZone: ROME,
    rrule,
    exdates,
  };
}

function startTimes(series: Series, from: string, to: string): string[] {
  return expandSeries(series, [], window(from, to)).map((occurrence) => {
    const timing = occurrence.timing as Extract<Timing, { allDay: false }>;
    return new Intl.DateTimeFormat('it-IT', {
      timeZone: ROME,
      weekday: 'short',
      day: '2-digit',
      month: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
    }).format(timing.startAt);
  });
}

describe('expandSeries', () => {
  it('keeps the wall-clock time across the spring DST change (28 March 2027)', () => {
    const times = startTimes(lessons(), '2027-03-25', '2027-04-01');
    expect(times).toEqual([
      'gio 25/03, 18:00',
      'ven 26/03, 18:00',
      'lun 29/03, 18:00',
      'mar 30/03, 18:00',
      'mer 31/03, 18:00',
    ]);
    // Same local time, different UTC offset: 17:00Z before, 16:00Z after.
    const occurrences = expandSeries(lessons(), [], window('2027-03-26', '2027-03-30'));
    expect(occurrences.map((item) => item.recurrenceId)).toEqual([
      '2027-03-26T17:00:00.000Z',
      '2027-03-29T16:00:00.000Z',
    ]);
  });

  it('keeps the wall-clock time across the autumn DST change (31 October 2027)', () => {
    const times = startTimes(lessons(), '2027-10-28', '2027-11-03');
    expect(times).toEqual([
      'gio 28/10, 18:00',
      'ven 29/10, 18:00',
      'lun 01/11, 18:00',
      'mar 02/11, 18:00',
    ]);
  });

  it('handles an event that crosses the night of the change', () => {
    // 01:30-03:30 on 29 March 2026 (clocks jump from 02:00 to 03:00): one hour long in reality.
    const series: Series = {
      timing: {
        allDay: false,
        startAt: rome('2026-03-22', 1, 30),
        endAt: rome('2026-03-22', 3, 30),
      },
      timeZone: ROME,
      rrule: 'FREQ=WEEKLY',
      exdates: [],
    };
    const [occurrence] = expandSeries(series, [], window('2026-03-29', '2026-03-30'));
    const timing = occurrence?.timing as Extract<Timing, { allDay: false }>;
    expect(iso(timing.startAt)).toBe('2026-03-29T00:30:00.000Z'); // 01:30 CET
    // Exact duration is kept (2 hours): 04:30 local, i.e. 02:30Z.
    expect(iso(timing.endAt)).toBe('2026-03-29T02:30:00.000Z');
  });

  it('expands all-day series by date, unaffected by offsets', () => {
    const series: Series = {
      timing: { allDay: true, startDate: '2026-10-24', endDate: '2026-10-26' },
      timeZone: ROME,
      rrule: 'FREQ=WEEKLY;COUNT=3',
      exdates: ['2026-10-31'],
    };
    const occurrences = expandSeries(series, [], window('2026-10-01', '2026-12-01'));
    expect(occurrences.map((item) => item.timing)).toEqual([
      { allDay: true, startDate: '2026-10-24', endDate: '2026-10-26' },
      { allDay: true, startDate: '2026-11-07', endDate: '2026-11-09' },
    ]);
  });

  it('includes an occurrence that started before the window and is still going on', () => {
    const series: Series = {
      timing: { allDay: true, startDate: '2026-11-30', endDate: '2026-12-03' },
      timeZone: ROME,
      rrule: null,
      exdates: [],
    };
    expect(expandSeries(series, [], window('2026-12-01', '2026-12-02'))).toHaveLength(1);
    expect(expandSeries(series, [], window('2026-12-03', '2026-12-04'))).toHaveLength(0);
  });

  it('removes deleted occurrences and applies edited ones, also when moved into the window', () => {
    const series = lessons('FREQ=WEEKLY;BYDAY=MO,TU,WE,TH,FR', ['2027-03-23T17:00:00.000Z']);
    const moved = {
      // Wednesday 24th moved to Saturday 27th at 10:00.
      recurrenceId: '2027-03-24T17:00:00.000Z',
      timing: {
        allDay: false as const,
        startAt: rome('2027-03-27', 10),
        endAt: rome('2027-03-27', 12),
      },
    };
    const week = expandSeries(series, [moved], window('2027-03-22', '2027-03-29'));
    expect(week.map((item) => [item.recurrenceId, item.overrideIndex])).toEqual([
      ['2027-03-22T17:00:00.000Z', null],
      ['2027-03-25T17:00:00.000Z', null],
      ['2027-03-26T17:00:00.000Z', null],
      ['2027-03-24T17:00:00.000Z', 0],
    ]);
    // Looking at Saturday only, the moved occurrence still shows up.
    expect(expandSeries(series, [moved], window('2027-03-27', '2027-03-28'))).toHaveLength(1);
    // Looking at Wednesday only, it does not.
    expect(expandSeries(series, [moved], window('2027-03-24', '2027-03-25'))).toHaveLength(0);
  });
});

describe('normalizeRule', () => {
  it('turns a date UNTIL into the last second of that Italian day, in UTC', () => {
    const result = normalizeRule(
      'FREQ=WEEKLY;BYDAY=MO,TU,WE,TH,FR;UNTIL=20270610',
      lessons().timing,
      ROME,
    );
    expect(result.rrule).toBe('FREQ=WEEKLY;BYDAY=MO,TU,WE,TH,FR;UNTIL=20270610T215959Z');
    // Saving the canonical form again changes nothing.
    expect(normalizeRule(result.rrule, lessons().timing, ROME).rrule).toBe(result.rrule);
    // The lesson on 10 June is still part of the series.
    const series = { ...lessons(), rrule: result.rrule };
    expect(hasOccurrence(series, '2027-06-10T16:00:00.000Z')).toBe(true);
    expect(hasOccurrence(series, '2027-06-11T16:00:00.000Z')).toBe(false);
  });

  it('keeps date UNTIL for all-day events and orders the parts', () => {
    const timing: Timing = { allDay: true, startDate: '2026-12-01', endDate: '2026-12-02' };
    expect(normalizeRule('until=20261231;freq=daily', timing, ROME).rrule).toBe(
      'FREQ=DAILY;UNTIL=20261231',
    );
  });

  it('moves the start to the first real occurrence', () => {
    // Created on Sunday 21 March with "Mon-Fri": the series starts on Monday the 22nd.
    const sunday: Timing = {
      allDay: false,
      startAt: rome('2027-03-21', 18),
      endAt: rome('2027-03-21', 22),
    };
    const { first } = normalizeRule('FREQ=WEEKLY;BYDAY=MO,TU,WE,TH,FR', sunday, ROME);
    expect(first).toEqual({
      allDay: false,
      startAt: rome('2027-03-22', 18),
      endAt: rome('2027-03-22', 22),
    });
  });

  it('rejects unsafe or empty rules with an Italian message', () => {
    const timing = lessons().timing;
    const message = (rule: string) => {
      try {
        normalizeRule(rule, timing, ROME);
        return 'ok';
      } catch (error) {
        return error instanceof AppError ? error.message : 'unexpected';
      }
    };
    expect(message('FREQ=MINUTELY')).toBe('Regola di ricorrenza non valida.');
    expect(message('FREQ=DAILY;COUNT=999999')).toBe('Al massimo 5000 ripetizioni.');
    expect(message('FREQ=DAILY;BYHOUR=5')).toBe('Regola di ricorrenza non valida.');
    expect(message('FREQ=DAILY;UNTIL=20200101')).toBe(
      'La ricorrenza non produce nessuna occorrenza.',
    );
    expect(message('DTSTART=x')).toBe('Regola di ricorrenza non valida.');
    expect(message('FREQ=DAILY;UNTIL=20270101T100000')).toBe('Regola di ricorrenza non valida.');
  });
});

describe('seriesSpan', () => {
  it('is endless without COUNT/UNTIL and bounded otherwise', () => {
    expect(seriesSpan(lessons(), []).end).toBeNull();
    const counted = { ...lessons(), rrule: 'FREQ=WEEKLY;BYDAY=MO,TU,WE,TH,FR;COUNT=6' };
    // Six lessons: Mon 22 to Mon 29 March, ending at 22:00.
    expect(seriesSpan(counted, []).end).toBe(rome('2027-03-29', 22));
  });
});

describe('remapExceptions', () => {
  it('moves deletions and untouched edits to the new time of day, drops the rest', () => {
    const before = lessons('FREQ=WEEKLY;BYDAY=MO,TU,WE,TH,FR', ['2027-03-23T17:00:00.000Z']);
    const after: Series = {
      ...before,
      // Lessons now at 19:00 and no longer on Fridays.
      timing: { allDay: false, startAt: rome('2027-03-22', 19), endAt: rome('2027-03-22', 23) },
      rrule: 'FREQ=WEEKLY;BYDAY=MO,TU,WE,TH',
    };
    const untouchedEdit = {
      recurrenceId: '2027-03-24T17:00:00.000Z',
      timing: baseOccurrence(before, '2027-03-24T17:00:00.000Z')!,
    };
    const movedEdit = {
      recurrenceId: '2027-03-25T17:00:00.000Z',
      timing: {
        allDay: false as const,
        startAt: rome('2027-03-25', 8),
        endAt: rome('2027-03-25', 9),
      },
    };
    const fridayEdit = { recurrenceId: '2027-03-26T17:00:00.000Z', timing: movedEdit.timing };
    const result = remapExceptions(before, after, [untouchedEdit, movedEdit, fridayEdit]);
    expect(result.exdates).toEqual(['2027-03-23T18:00:00.000Z']);
    expect(result.overrides).toEqual([
      {
        from: '2027-03-24T17:00:00.000Z',
        to: '2027-03-24T18:00:00.000Z',
        timing: { allDay: false, startAt: rome('2027-03-24', 19), endAt: rome('2027-03-24', 23) },
      },
      {
        from: '2027-03-25T17:00:00.000Z',
        to: '2027-03-25T18:00:00.000Z',
        timing: movedEdit.timing,
      },
    ]);
  });
});

describe('truncateBefore', () => {
  it('ends the series right before the split occurrence', () => {
    const series = { ...lessons(), rrule: 'FREQ=WEEKLY;BYDAY=MO,TU,WE,TH,FR;COUNT=10' };
    const result = truncateBefore(series, '2027-03-29T16:00:00.000Z');
    expect(result).toEqual({
      rrule: 'FREQ=WEEKLY;BYDAY=MO,TU,WE,TH,FR;UNTIL=20270329T155959Z',
      before: 5,
    });
    expect(truncateBefore(series, '2027-03-22T17:00:00.000Z')).toBeNull();
  });

  it('works by date for all-day series', () => {
    const series: Series = {
      timing: { allDay: true, startDate: '2026-12-01', endDate: '2026-12-02' },
      timeZone: ROME,
      rrule: 'FREQ=DAILY',
      exdates: [],
    };
    expect(truncateBefore(series, '2026-12-05')).toEqual({
      rrule: 'FREQ=DAILY;UNTIL=20261204',
      before: 4,
    });
  });
});
