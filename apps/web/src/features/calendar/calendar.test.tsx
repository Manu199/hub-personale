import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { describe, expect, it } from 'vitest';
import { defaultRecurrence } from '@qg/shared';
import {
  FormProblem,
  addDaysToDate,
  formToApi,
  newEventForm,
  reminderLabel,
  timingToForm,
  type RecurrenceState,
} from './event-form';
import { RecurrenceEditor } from './recurrence-editor';

describe('event form helpers', () => {
  it('shows all-day ends inclusive and sends them exclusive', () => {
    expect(timingToForm({ allDay: true, start: '2026-12-07', end: '2026-12-09' })).toMatchObject({
      startDate: '2026-12-07',
      endDate: '2026-12-08',
    });
    const form = newEventForm(1, { allDay: true, start: '2026-12-07', end: '2026-12-08' });
    expect(formToApi({ ...form, endDate: '2026-12-08' })).toEqual({
      allDay: true,
      start: '2026-12-07',
      end: '2026-12-09',
      rrule: null,
    });
  });

  it('reads times as Italian wall clock, across the DST change', () => {
    const form = newEventForm(1, {
      allDay: false,
      start: '2027-03-29T16:00:00.000Z',
      end: '2027-03-29T20:00:00.000Z',
    });
    expect(form).toMatchObject({ startDate: '2027-03-29', startTime: '18:00', endTime: '22:00' });
    expect(formToApi({ ...form, startDate: '2027-03-26', endDate: '2027-03-26' })).toMatchObject({
      start: '2027-03-26T17:00:00.000Z',
      end: '2027-03-26T21:00:00.000Z',
    });
  });

  it('writes the repetition and rejects impossible input in Italian', () => {
    const form = newEventForm(1, {
      allDay: false,
      start: '2026-12-07T17:00:00.000Z',
      end: '2026-12-07T21:00:00.000Z',
    });
    const spec = {
      ...defaultRecurrence('WEEKLY', '2026-12-07'),
      byDay: ['MO', 'TU', 'WE', 'TH', 'FR'] as const,
      end: { kind: 'until' as const, date: '2027-06-11' },
    };
    expect(
      formToApi({
        ...form,
        recurrence: { mode: 'spec', spec: { ...spec, byDay: [...spec.byDay] } },
      }).rrule,
    ).toBe('FREQ=WEEKLY;BYDAY=MO,TU,WE,TH,FR;UNTIL=20270611');
    expect(() => formToApi({ ...form, endTime: '17:00' })).toThrow(FormProblem);
    expect(() => formToApi({ ...form, endTime: '17:00' })).toThrow(
      'La fine deve essere dopo l’inizio.',
    );
    expect(addDaysToDate('2026-12-31', 1)).toBe('2027-01-01');
  });

  it('labels reminders', () => {
    expect(reminderLabel(0, false)).toBe('All’inizio');
    expect(reminderLabel(10, false)).toBe('10 minuti prima');
    expect(reminderLabel(60, false)).toBe('1 ora prima');
    expect(reminderLabel(1440, false)).toBe('1 giorno prima');
    expect(reminderLabel(0, true)).toBe('Il giorno stesso alle 9:00');
    expect(reminderLabel(1440, true)).toBe('Il giorno prima alle 9:00');
    expect(reminderLabel(10080, true)).toBe('Una settimana prima alle 9:00');
  });
});

function EditorHarness({ initial }: { initial: RecurrenceState }) {
  const [value, setValue] = useState(initial);
  return (
    <>
      <RecurrenceEditor value={value} startDate="2026-12-15" onChange={setValue} />
      <output data-testid="state">{JSON.stringify(value)}</output>
    </>
  );
}

describe('RecurrenceEditor', () => {
  it('edits weekdays and describes the rule in Italian', async () => {
    render(
      <EditorHarness initial={{ mode: 'spec', spec: defaultRecurrence('WEEKLY', '2026-12-15') }} />,
    );
    expect(screen.getByText('Ogni settimana il martedì')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'giovedì' }));
    expect(screen.getByText('Ogni settimana il martedì e il giovedì')).toBeInTheDocument();
    // The last selected day cannot be removed.
    await userEvent.click(screen.getByRole('button', { name: 'martedì' }));
    await userEvent.click(screen.getByRole('button', { name: 'giovedì' }));
    expect(screen.getByRole('button', { name: 'giovedì' })).toHaveAttribute('aria-pressed', 'true');
    await waitFor(() => {
      expect(screen.getByTestId('state').textContent).toContain('"byDay":["TH"]');
    });
  });

  it('keeps rules it cannot edit as they are', () => {
    render(<EditorHarness initial={{ mode: 'custom', rrule: 'FREQ=MONTHLY;BYMONTHDAY=1,15' }} />);
    expect(screen.getByText('FREQ=MONTHLY;BYMONTHDAY=1,15')).toBeInTheDocument();
  });
});
