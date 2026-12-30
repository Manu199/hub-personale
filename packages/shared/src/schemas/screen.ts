import { z } from 'zod';
import { HOME_WIDGET_IDS, homeWeatherSchema, type HomeWidgetId } from './home';
import { SERVICE_STATUSES } from './homelab';

/** Boxes a screen link can show. Never the diary, whatever the profile says. */
export const SCREEN_WIDGET_IDS: readonly HomeWidgetId[] = [
  'week',
  'needs',
  'weather',
  'agenda',
  'tasks',
  'habits',
  'review',
  'markets',
  'work',
  'expenses',
  'wallet',
  'homelab',
  'reading',
  'curiosities',
];

/** Money and working hours: switched off when a profile gets its link, the owner may add them. */
export const PRIVATE_WIDGET_IDS: readonly HomeWidgetId[] = ['work', 'expenses', 'wallet'];

/** One line of a box, ready to show: a link gets nothing more than what it is there to display. */
export const screenLineSchema = z.object({
  /** "Oggi 18:00", "Scaduta"; null without one. */
  label: z.string().nullable(),
  text: z.string(),
  /** On the right: a price, an amount. */
  value: z.string().nullable(),
  tone: z.enum(['normal', 'good', 'bad', 'muted']),
  /** Only for curiosities: the explanation or the example, for the phone's widget. */
  detail: z.string().nullable(),
  /** Only for services: drawn as a dot. */
  status: z.enum(SERVICE_STATUSES).nullable(),
});
export type ScreenLine = z.infer<typeof screenLineSchema>;

export const screenCardSchema = z.object({
  id: z.enum(HOME_WIDGET_IDS),
  title: z.string(),
  lines: z.array(screenLineSchema),
  /** Lines left out because they do not fit. */
  more: z.number().int(),
});
export type ScreenCard = z.infer<typeof screenCardSchema>;

/** What a screen link shows: read-only, only the boxes chosen in its profile. */
export const screenSchema = z.object({
  weather: homeWeatherSchema.nullable(),
  cards: z.array(screenCardSchema),
});
export type Screen = z.infer<typeof screenSchema>;

/** One event on one day; an event of several days is repeated on each of them. */
export const screenEventSchema = z.object({
  title: z.string(),
  /** "18:00", only on the day it starts; null when it lasts all day or began before. */
  time: z.string().nullable(),
  /** When it is over, to stop showing it among the next ones. */
  end: z.iso.datetime(),
  /** Its calendar's colour; null for the school register. */
  color: z.string().nullable(),
});
export type ScreenEvent = z.infer<typeof screenEventSchema>;

/**
 * The month and the weeks after it, for the phone's widget: from the Monday before the 1st, only
 * the days with something. Null when the profile does not show the agenda.
 */
export const screenCalendarSchema = z.object({
  days: z.array(z.object({ date: z.iso.date(), events: z.array(screenEventSchema) })).nullable(),
});
export type ScreenCalendar = z.infer<typeof screenCalendarSchema>;
