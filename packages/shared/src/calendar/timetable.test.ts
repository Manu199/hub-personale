import { describe, expect, it } from 'vitest';
import { addDays } from '../dates';
import { timetableInputSchema } from '../schemas/timetable';
import {
  easterDate,
  excludedSchoolDays,
  findSchoolBreaks,
  italianHolidays,
  readSchoolGrid,
  type TextPiece,
} from './timetable';

const period = { startDate: '2026-09-14', endDate: '2027-06-09' };

describe('italian holidays', () => {
  it('computes Easter and Easter Monday', () => {
    expect(easterDate(2026)).toBe('2026-04-05');
    expect(easterDate(2027)).toBe('2027-03-28');
    expect(italianHolidays(2027).find((h) => h.name === 'Lunedì dell’Angelo')?.date).toBe(
      '2027-03-29',
    );
  });
});

describe('excludedSchoolDays', () => {
  it('lists weekdays on holidays and in breaks, never weekends', () => {
    const days = excludedSchoolDays({
      startDate: '2026-12-21',
      endDate: '2027-01-08',
      nationalHolidays: true,
      breaks: [{ name: 'Vacanze di Natale', from: '2026-12-23', to: '2027-01-06' }],
    });
    expect(days[0]).toEqual({ date: '2026-12-23', reason: 'Vacanze di Natale' });
    expect(days.map((d) => d.date)).not.toContain('2026-12-26');
    expect(days.map((d) => d.date)).not.toContain('2027-01-07');
    // 23–24, 25 (Christmas), 28–31 December, 1 and 4–6 January.
    expect(days).toHaveLength(11);
  });

  it('skips national holidays only when asked', () => {
    const base = { startDate: '2026-12-07', endDate: '2026-12-09', breaks: [] };
    expect(excludedSchoolDays({ ...base, nationalHolidays: true })).toEqual([
      { date: '2026-12-08', reason: 'Immacolata' },
    ]);
    expect(excludedSchoolDays({ ...base, nationalHolidays: false })).toEqual([]);
  });
});

describe('findSchoolBreaks', () => {
  it('reads ranges and single days written in Italian', () => {
    const text = [
      'CALENDARIO SCOLASTICO 2026/2027',
      'Inizio delle lezioni: lunedì 14 settembre 2026',
      'Ponte dei Santi: lunedì 2 novembre 2026',
      'Vacanze natalizie: dal 23 dicembre 2026 al 6 gennaio 2027',
      'Carnevale: dal 15 al 16 febbraio',
      'Vacanze pasquali 25/03/2027 - 30/03/2027',
      'Sospensione 03/05/2027',
      'Termine delle lezioni: 9 giugno 2027',
    ].join('\n');
    expect(findSchoolBreaks(text, period)).toEqual([
      { name: 'Ponte dei Santi', from: '2026-11-02', to: '2026-11-02' },
      { name: 'Vacanze natalizie', from: '2026-12-23', to: '2027-01-06' },
      { name: 'Carnevale', from: '2027-02-15', to: '2027-02-16' },
      { name: 'Vacanze pasquali', from: '2027-03-25', to: '2027-03-30' },
      { name: 'Sospensione', from: '2027-05-03', to: '2027-05-03' },
    ]);
  });

  it('gives a range across months without a year the right years', () => {
    expect(findSchoolBreaks('Natale dal 23 dicembre al 6 gennaio', period)).toEqual([
      { name: 'Natale', from: '2026-12-23', to: '2027-01-06' },
    ]);
  });

  it('ignores dates outside the school year and impossible dates', () => {
    expect(findSchoolBreaks('Esami 15 luglio 2027\nErrore 31/02/2027', period)).toEqual([]);
  });
});

/** A school calendar drawn as a table, September to June, like the PDFs schools publish. */
function gridPieces(labels: Record<string, string>, title = 'CALENDARIO a.s. 2026-2027') {
  const names = 'settembre ottobre novembre dicembre gennaio febbraio marzo aprile maggio giugno';
  const short = ['do', 'lu', 'ma', 'me', 'gio', 've', 'sa'];
  const pieces: TextPiece[] = [{ x: 300, y: 425, text: title }];
  names.split(' ').forEach((text, i) => pieces.push({ x: 15 + i * 60, y: 418, text }));
  for (let day = 1; day <= 31; day += 1) {
    pieces.push({ x: 7, y: 418 - day * 8, text: String(day) });
  }
  for (let date = '2026-09-01'; date <= '2027-06-30'; date = addDays(date, 1)) {
    const [, month = 0, day = 0] = date.split('-').map(Number);
    const x = 15 + ((month + 3) % 12) * 60;
    const y = 418 - day * 8;
    pieces.push({ x, y, text: short[new Date(date).getUTCDay()] ?? '' });
    const label = labels[date];
    if (label) pieces.push({ x: x + 14, y, text: label });
  }
  return pieces;
}

describe('readSchoolGrid', () => {
  const labels: Record<string, string> = {
    '2026-09-14': 'Inizio',
    '2026-11-01': 'Tutti i Santi',
    '2026-11-04': 'FAD',
    '2026-12-07': 'VACANZA',
    '2026-12-08': 'Immacolata',
    '2027-03-08': "MOBILITA' 2",
    '2027-03-09': "MOBILITA' 3",
    '2027-06-08': 'Fine',
  };
  for (let date = '2026-12-23'; date <= '2027-01-06'; date = addDays(date, 1)) {
    // Sundays have no label in the table.
    if (new Date(date).getUTCDay() !== 0) labels[date] = 'Natale';
  }

  it('reads days off, first and last day, and keeps the other words apart', () => {
    expect(readSchoolGrid(gridPieces(labels), period)).toEqual({
      startDate: '2026-09-14',
      endDate: '2027-06-08',
      breaks: [
        { name: 'VACANZA', from: '2026-12-07', to: '2026-12-07' },
        { name: 'Immacolata', from: '2026-12-08', to: '2026-12-08' },
        { name: 'Natale', from: '2026-12-23', to: '2027-01-06' },
      ],
      others: [
        {
          label: 'FAD',
          days: 1,
          periods: [{ name: 'FAD', from: '2026-11-04', to: '2026-11-04' }],
        },
        {
          label: "MOBILITA'",
          days: 2,
          periods: [{ name: "MOBILITA'", from: '2027-03-08', to: '2027-03-09' }],
        },
      ],
    });
  });

  it('refuses a table whose weekdays do not match the year, and plain text', () => {
    expect(readSchoolGrid(gridPieces(labels, 'a.s. 2025-2026'), period)).toBeNull();
    expect(readSchoolGrid([{ x: 0, y: 0, text: 'Natale' }], period)).toBeNull();
  });
});

describe('timetableInputSchema', () => {
  it('refuses a lesson that ends before it starts', () => {
    const result = timetableInputSchema.safeParse({
      calendarId: 1,
      ...period,
      nationalHolidays: true,
      breaks: [],
      slots: [
        { id: 'a', weekday: 'MO', start: '09:00', end: '08:00', title: 'Storia', location: '' },
      ],
    });
    expect(result.success).toBe(false);
  });
});
