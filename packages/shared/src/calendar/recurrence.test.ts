import { describe, expect, it } from 'vitest';
import {
  buildRecurrence,
  defaultRecurrence,
  describeRecurrence,
  parseRecurrence,
  rruleParts,
  weekdayOf,
  weekdayPosition,
  type RecurrenceSpec,
} from './recurrence';

describe('weekday helpers', () => {
  it('knows the day of the week and its position in the month', () => {
    expect(weekdayOf('2026-12-01')).toBe('TU');
    expect(weekdayOf('2026-12-06')).toBe('SU');
    expect(weekdayPosition('2026-12-15')).toEqual({ nth: 3, isLast: false });
    expect(weekdayPosition('2026-12-29')).toEqual({ nth: 5, isLast: true });
    expect(weekdayPosition('2026-12-25')).toEqual({ nth: 4, isLast: true });
  });
});

describe('rruleParts', () => {
  it('splits a rule and rejects duplicates or garbage', () => {
    expect(rruleParts('RRULE:FREQ=WEEKLY;byday=mo')).toEqual(
      new Map([
        ['FREQ', 'WEEKLY'],
        ['BYDAY', 'MO'],
      ]),
    );
    expect(rruleParts('FREQ=DAILY;FREQ=WEEKLY')).toBeNull();
    expect(rruleParts('FREQ')).toBeNull();
    expect(rruleParts('')).toBeNull();
  });
});

describe('build and parse round-trip', () => {
  const cases: [string, string, RecurrenceSpec, string][] = [
    [
      'weekdays until a date',
      '2026-12-01',
      {
        ...defaultRecurrence('WEEKLY', '2026-12-01'),
        byDay: ['FR', 'MO', 'TU', 'WE', 'TH'],
        end: { kind: 'until', date: '2027-06-10' },
      },
      'FREQ=WEEKLY;BYDAY=MO,TU,WE,TH,FR;UNTIL=20270610',
    ],
    [
      'every two days, ten times',
      '2026-12-01',
      {
        ...defaultRecurrence('DAILY', '2026-12-01'),
        interval: 2,
        end: { kind: 'count', count: 10 },
      },
      'FREQ=DAILY;INTERVAL=2;COUNT=10',
    ],
    [
      'monthly on the same day',
      '2026-12-15',
      defaultRecurrence('MONTHLY', '2026-12-15'),
      'FREQ=MONTHLY',
    ],
    [
      'monthly on the third Tuesday',
      '2026-12-15',
      { ...defaultRecurrence('MONTHLY', '2026-12-15'), monthlyMode: 'weekday' },
      'FREQ=MONTHLY;BYDAY=3TU',
    ],
    [
      'monthly on the last Tuesday',
      '2026-12-29',
      { ...defaultRecurrence('MONTHLY', '2026-12-29'), monthlyMode: 'last-weekday' },
      'FREQ=MONTHLY;BYDAY=-1TU',
    ],
    ['yearly', '2026-03-05', defaultRecurrence('YEARLY', '2026-03-05'), 'FREQ=YEARLY'],
  ];

  it.each(cases)('%s', (_name, startDate, spec, rrule) => {
    const built = buildRecurrence(spec, startDate);
    expect(built).toBe(rrule);
    const parsed = parseRecurrence(built, startDate);
    expect(parsed).not.toBeNull();
    expect(buildRecurrence(parsed!, startDate)).toBe(rrule);
  });

  it('reads a UTC UNTIL back as the Italian day', () => {
    // 22:59:59 UTC on 10 June is 00:59:59 on 11 June in Italy (summer time): the end of the
    // day the server writes for "until 10 June" is 21:59:59Z.
    expect(parseRecurrence('FREQ=DAILY;UNTIL=20270610T215959Z', '2027-06-01')?.end).toEqual({
      kind: 'until',
      date: '2027-06-10',
    });
  });

  it('leaves rules it cannot represent to the "custom" mode', () => {
    expect(parseRecurrence('FREQ=MONTHLY;BYMONTHDAY=1,15', '2026-12-01')).toBeNull();
    expect(parseRecurrence('FREQ=HOURLY', '2026-12-01')).toBeNull();
    expect(parseRecurrence('FREQ=MONTHLY;BYDAY=2TU', '2026-12-15')).toBeNull(); // 15th = 3rd Tue
    expect(parseRecurrence('FREQ=DAILY;COUNT=3;UNTIL=20270101', '2026-12-01')).toBeNull();
    expect(parseRecurrence('FREQ=WEEKLY;BYDAY=XX', '2026-12-01')).toBeNull();
  });
});

describe('describeRecurrence', () => {
  it('writes natural Italian', () => {
    const weekdays: RecurrenceSpec = {
      ...defaultRecurrence('WEEKLY', '2026-12-01'),
      byDay: ['MO', 'TU', 'WE', 'TH', 'FR'],
      end: { kind: 'until', date: '2027-06-10' },
    };
    expect(describeRecurrence(weekdays, '2026-12-01')).toBe(
      'Ogni giorno feriale (lun-ven), fino al 10 giugno 2027',
    );
    expect(
      describeRecurrence(
        { ...defaultRecurrence('WEEKLY', '2026-12-01'), interval: 2, byDay: ['MO', 'SU'] },
        '2026-12-01',
      ),
    ).toBe('Ogni 2 settimane il lunedì e la domenica');
    expect(
      describeRecurrence(
        { ...defaultRecurrence('MONTHLY', '2026-12-15'), monthlyMode: 'weekday' },
        '2026-12-15',
      ),
    ).toBe('Ogni mese il terzo martedì');
    expect(
      describeRecurrence(
        { ...defaultRecurrence('MONTHLY', '2026-12-27'), monthlyMode: 'last-weekday' },
        '2026-12-27',
      ),
    ).toBe("Ogni mese l'ultima domenica");
    expect(describeRecurrence(defaultRecurrence('YEARLY', '2026-03-05'), '2026-03-05')).toBe(
      'Ogni anno il 5 marzo',
    );
    expect(
      describeRecurrence(
        { ...defaultRecurrence('DAILY', '2026-12-01'), end: { kind: 'count', count: 1 } },
        '2026-12-01',
      ),
    ).toBe('Ogni giorno, una volta');
  });
});
