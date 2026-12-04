import { describe, expect, it } from 'vitest';
import { addDays, daysBetween, isoWeekday, weekStart } from '../dates';
import { parseCapture } from './capture';

// Wednesday 2 December 2026.
const TODAY = '2026-12-02';

describe('dates', () => {
  it('adds days across months, years and leap days', () => {
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
    expect(addDays('2028-02-28', 1)).toBe('2028-02-29');
    expect(addDays('2026-03-01', -1)).toBe('2026-02-28');
    expect(daysBetween('2026-12-02', '2027-01-01')).toBe(30);
  });

  it('knows weekdays and week starts (Monday)', () => {
    expect(isoWeekday(TODAY)).toBe(3);
    expect(isoWeekday('2026-12-06')).toBe(7);
    expect(weekStart(TODAY)).toBe('2026-11-30');
    expect(weekStart('2026-11-30')).toBe('2026-11-30');
    expect(weekStart('2026-12-06')).toBe('2026-11-30');
  });
});

describe('parseCapture', () => {
  it('defaults to a diary entry, also with an explicit d:', () => {
    expect(parseCapture('Oggi ho capito il subnetting', TODAY)).toEqual({
      kind: 'entry',
      body: 'Oggi ho capito il subnetting',
    });
    expect(parseCapture('d: t: non è una to-do', TODAY)).toEqual({
      kind: 'entry',
      body: 't: non è una to-do',
    });
  });

  it('creates to-do with or without a due date and time', () => {
    expect(parseCapture('t: compra il latte', TODAY)).toEqual({
      kind: 'task',
      title: 'compra il latte',
      dueDate: null,
      dueTime: null,
    });
    expect(parseCapture('T: domani compra il latte', TODAY)).toMatchObject({
      dueDate: '2026-12-03',
      dueTime: null,
    });
    expect(parseCapture('t: ven 18:00 chiama Marco', TODAY)).toEqual({
      kind: 'task',
      title: 'chiama Marco',
      dueDate: '2026-12-04',
      dueTime: '18:00',
    });
    expect(parseCapture('t: alle 21 ritira il pacco', TODAY)).toMatchObject({
      dueDate: TODAY,
      dueTime: '21:00',
      title: 'ritira il pacco',
    });
  });

  it('understands Italian dates: weekdays, numeric and month names', () => {
    const date = (text: string) => {
      const parsed = parseCapture(`e: ${text} titolo`, TODAY);
      return parsed.kind === 'event' ? parsed.date : parsed;
    };
    expect(date('oggi')).toBe(TODAY);
    expect(date('dopodomani')).toBe('2026-12-04');
    // Today counts for its own weekday; the others are the coming ones.
    expect(date('mercoledì')).toBe(TODAY);
    expect(date('Lunedi')).toBe('2026-12-07');
    expect(date('dom')).toBe('2026-12-06');
    expect(date('12/12')).toBe('2026-12-12');
    // A day already gone this year means next year.
    expect(date('3/1')).toBe('2027-01-03');
    expect(date('1/12')).toBe('2027-12-01');
    expect(date('5/3/27')).toBe('2027-03-05');
    expect(date('24 dicembre')).toBe('2026-12-24');
    expect(date('il 6 gen')).toBe('2027-01-06');
    expect(date('29 febbraio 2028')).toBe('2028-02-29');
  });

  it('creates timed events with a default hour, a range or all-day ones', () => {
    expect(parseCapture('e: domani 18:00 palestra', TODAY)).toEqual({
      kind: 'event',
      title: 'palestra',
      date: '2026-12-03',
      startTime: '18:00',
      endTime: '19:00',
    });
    expect(parseCapture('evento: 12/12 alle 9-11 verifica reti', TODAY)).toMatchObject({
      date: '2026-12-12',
      startTime: '09:00',
      endTime: '11:00',
      title: 'verifica reti',
    });
    expect(parseCapture('e: 18.30-20 cena', TODAY)).toMatchObject({
      date: TODAY,
      startTime: '18:30',
      endTime: '20:00',
    });
    expect(parseCapture('e: sabato cena dai nonni', TODAY)).toEqual({
      kind: 'event',
      title: 'cena dai nonni',
      date: '2026-12-05',
      startTime: null,
      endTime: null,
    });
    expect(parseCapture('e: 23:30 osservazione stelle', TODAY)).toMatchObject({
      endTime: '23:59',
    });
    // Time and date in either order.
    expect(parseCapture('e: 20:00 venerdì cinema', TODAY)).toMatchObject({
      date: '2026-12-04',
      startTime: '20:00',
      title: 'cinema',
    });
  });

  it('keeps numbers that are part of the title', () => {
    expect(parseCapture('e: domani 3 libri da restituire', TODAY)).toMatchObject({
      date: '2026-12-03',
      startTime: null,
      title: '3 libri da restituire',
    });
  });

  it('explains what is wrong', () => {
    expect(parseCapture('   ', TODAY)).toEqual({ kind: 'invalid', message: 'Scrivi qualcosa.' });
    expect(parseCapture('t: domani', TODAY)).toEqual({
      kind: 'invalid',
      message: 'Scrivi cosa c’è da fare.',
    });
    expect(parseCapture('e: 31/02 festa', TODAY)).toEqual({
      kind: 'invalid',
      message: 'Data non valida: 31/02.',
    });
    expect(parseCapture('e: 25:00 festa', TODAY)).toEqual({
      kind: 'invalid',
      message: 'Orario non valido.',
    });
    expect(parseCapture('e: 20-18 festa', TODAY)).toEqual({
      kind: 'invalid',
      message: 'L’orario di fine deve essere dopo l’inizio.',
    });
    expect(parseCapture('t: 9-10 riunione', TODAY)).toEqual({
      kind: 'invalid',
      message: 'Per una to-do indica un solo orario.',
    });
  });
});

describe('parseCapture: links and expenses', () => {
  const options = { expenseCategories: ['Cibo', 'Trasporti', 'Altro'] };

  it('turns a bare link (with #tags) into a bookmark', () => {
    expect(parseCapture('https://example.org/a?b=1 #Reti #scuola/info', TODAY)).toEqual({
      kind: 'bookmark',
      url: 'https://example.org/a?b=1',
      tags: ['reti', 'scuola/info'],
    });
    expect(parseCapture('l: https://example.org', TODAY)).toMatchObject({ kind: 'bookmark' });
    expect(parseCapture('l: example.org', TODAY).kind).toBe('invalid');
    expect(parseCapture('https://example.org e altro testo', TODAY).kind).not.toBe('bookmark');
  });

  it('reads amount, date and category of an expense', () => {
    expect(parseCapture('s: 4,50 cibo caffè al bar', TODAY, options)).toEqual({
      kind: 'expense',
      amountCents: 450,
      category: 'Cibo',
      note: 'caffè al bar',
      date: TODAY,
    });
    expect(parseCapture('spesa: ieri 32 benzina #trasporti', TODAY, options)).toEqual({
      kind: 'expense',
      amountCents: 3200,
      category: 'Trasporti',
      note: 'benzina',
      date: '2026-12-01',
    });
    expect(parseCapture('s: 12/12 20 regalo', TODAY, options)).toMatchObject({
      date: '2025-12-12',
      amountCents: 2000,
      category: null,
      note: 'regalo',
    });
    expect(parseCapture('s: 15 altroieri', TODAY, options)).toMatchObject({
      date: '2026-11-30',
      note: '',
    });
  });

  it('explains what is wrong with an expense', () => {
    expect(parseCapture('s: caffè', TODAY, options).kind).toBe('invalid');
    expect(parseCapture('s: 31/2 5 pane', TODAY, options)).toMatchObject({ kind: 'invalid' });
  });
});
