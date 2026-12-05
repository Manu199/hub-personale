import { z } from 'zod';
import { notificationTestResultSchema } from './notifications';

export const BRIEFING_SECTIONS = [
  'weather',
  'agenda',
  'tasks',
  'habits',
  'review',
  'work',
  'markets',
] as const;
export type BriefingSection = (typeof BRIEFING_SECTIONS)[number];
export const BRIEFING_SECTION_LABELS: Record<BriefingSection, string> = {
  weather: 'Meteo',
  agenda: 'Impegni di oggi',
  tasks: 'To-do in scadenza o scaduti',
  habits: 'Abitudini da segnare',
  review: 'Carte da ripassare',
  work: 'Ore di lavoro',
  markets: 'Portafoglio',
};

/** The summary may arrive late (server off at that time), but never after this hour. */
export const BRIEFING_LATEST_HOUR = 11;

export const briefingSettingsSchema = z.object({
  enabled: z.boolean(),
  /** "07:30", Italian time. */
  time: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, { error: 'Ora non valida (HH:MM).' }),
  /** ISO weekdays, 1 = Monday … 7 = Sunday. */
  days: z
    .array(z.number().int().min(1).max(7))
    .max(7)
    .refine((days) => new Set(days).size === days.length, { error: 'Giorni ripetuti.' }),
  sections: z
    .array(z.enum(BRIEFING_SECTIONS))
    .refine((sections) => new Set(sections).size === sections.length, {
      error: 'Sezioni ripetute.',
    }),
});
export type BriefingSettings = z.infer<typeof briefingSettingsSchema>;

export const DEFAULT_BRIEFING_SETTINGS: BriefingSettings = {
  enabled: true,
  time: '07:30',
  days: [1, 2, 3, 4, 5, 6, 7],
  sections: [...BRIEFING_SECTIONS],
};

export const briefingStateSchema = z.object({
  settings: briefingSettingsSchema,
  /** Day of the last summary sent ("2026-12-05"), null before the first. */
  lastSentDate: z.string().nullable(),
  /** At least one channel (Web Push device or ntfy) can deliver it. */
  hasChannels: z.boolean(),
});
export type BriefingState = z.infer<typeof briefingStateSchema>;

export const briefingPreviewSchema = z.object({
  title: z.string(),
  body: z.string(),
  lines: z.array(z.object({ section: z.enum(BRIEFING_SECTIONS), text: z.string() })),
});
export type BriefingPreview = z.infer<typeof briefingPreviewSchema>;

export const briefingTestResultSchema = z.object({
  preview: briefingPreviewSchema,
  delivery: notificationTestResultSchema,
});
export type BriefingTestResult = z.infer<typeof briefingTestResultSchema>;
