import { describe, expect, it } from 'vitest';
import { lessonHour, lessonPattern, parseTimetableText, retimeLessons } from './lesson-hours';
import type { TimetableWeekday } from './timetable';

const slot = (weekday: TimetableWeekday, start: string, end: string) => ({ weekday, start, end });

describe('lesson hours', () => {
  it('computes the nth hour and refuses midnight', () => {
    expect(lessonHour('07:50', 55, 2)).toEqual({ start: '09:40', end: '10:35' });
    expect(lessonHour('22:30', 60, 1)).toBeNull();
  });

  it('reads the pattern of a filled timetable', () => {
    expect(lessonPattern([])).toBeNull();
    expect(lessonPattern([slot('MO', '09:00', '10:00'), slot('TU', '08:10', '09:00')])).toEqual({
      start: '08:10',
      minutes: 50,
    });
  });

  it('moves every lesson keeping order and free hours', () => {
    const week = [
      slot('MO', '09:00', '10:00'),
      slot('MO', '08:00', '09:00'),
      slot('MO', '11:00', '12:00'),
      slot('TU', '09:00', '10:00'),
    ];
    expect(retimeLessons(week, '07:50', 50)).toEqual([
      slot('MO', '08:40', '09:30'),
      slot('MO', '07:50', '08:40'),
      slot('MO', '10:20', '11:10'),
      slot('TU', '08:40', '09:30'),
    ]);
    expect(retimeLessons(week, '22:00', 60)).toBeNull();
  });
});

describe('parseTimetableText', () => {
  it('reads days, rooms and free hours', () => {
    expect(
      parseTimetableText('Lunedì: Storia (Aula 1, piano 2), -, Inglese\nmar: Arte (Lab)\n'),
    ).toEqual({
      days: [
        {
          weekday: 'MO',
          hours: [
            { title: 'Storia', location: 'Aula 1, piano 2' },
            null,
            { title: 'Inglese', location: '' },
          ],
        },
        { weekday: 'TU', hours: [{ title: 'Arte', location: 'Lab' }] },
      ],
      unread: [],
    });
  });

  it('returns the lines it cannot read, repeated days included', () => {
    expect(parseTimetableText('Sabato: Arte\nmarzo: Arte\nciao\nVen: A\nVenerdì: B')).toEqual({
      days: [{ weekday: 'FR', hours: [{ title: 'A', location: '' }] }],
      unread: ['Sabato: Arte', 'marzo: Arte', 'ciao', 'Venerdì: B'],
    });
  });
});
