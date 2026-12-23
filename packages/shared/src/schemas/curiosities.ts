import { z } from 'zod';

export const WORD_LANGUAGES = ['en', 'es', 'it', 'pa'] as const;
export type WordLanguage = (typeof WORD_LANGUAGES)[number];
export const WORD_LANGUAGE_LABELS: Record<WordLanguage, string> = {
  en: 'Inglese',
  es: 'Spagnolo',
  it: 'Italiano',
  pa: 'Punjabi',
};

export const FACT_TOPICS = [
  'storia',
  'informatica',
  'matematica',
  'scienza',
  'spazio',
  'geografia',
  'arte',
] as const;
export type FactTopic = (typeof FACT_TOPICS)[number];
export const FACT_TOPIC_LABELS: Record<FactTopic, string> = {
  storia: 'Storia',
  informatica: 'Informatica',
  matematica: 'Matematica',
  scienza: 'Scienza',
  spazio: 'Spazio',
  geografia: 'Geografia',
  arte: 'Arte e cultura',
};

export const dailyWordSchema = z.object({
  language: z.enum(WORD_LANGUAGES),
  word: z.string(),
  /** Latin transcription (Punjabi is written in Gurmukhi). */
  reading: z.string().nullable(),
  /** In Italian. */
  meaning: z.string(),
  example: z.string(),
  /** Italian translation of the example; null for Italian words. */
  translation: z.string().nullable(),
});
export type DailyWord = z.infer<typeof dailyWordSchema>;

export const dailyFactSchema = z.object({
  topic: z.enum(FACT_TOPICS),
  title: z.string(),
  text: z.string(),
});
export type DailyFact = z.infer<typeof dailyFactSchema>;

export const curiositySettingsSchema = z.object({
  languages: z.array(z.enum(WORD_LANGUAGES)),
  topics: z.array(z.enum(FACT_TOPICS)),
});
export type CuriositySettings = z.infer<typeof curiositySettingsSchema>;

/** What the Home box shows; the fact is taken from the topics chosen in the page. */
export const curiosityHomeChoiceSchema = z.object({
  fact: z.boolean(),
  languages: z.array(z.enum(WORD_LANGUAGES)),
});
export type CuriosityHomeChoice = z.infer<typeof curiosityHomeChoiceSchema>;

/** The Home box, always about today. */
export const homeCuriositiesSchema = z.object({
  words: z.array(dailyWordSchema),
  /** Null when hidden, or without topics. */
  fact: dailyFactSchema.nullable(),
  choice: curiosityHomeChoiceSchema,
});
export type HomeCuriosities = z.infer<typeof homeCuriositiesSchema>;

export const curiositiesSchema = z.object({
  date: z.iso.date(),
  /** Today in Italy: the last day that can be opened. */
  today: z.iso.date(),
  /** One per chosen language. */
  words: z.array(dailyWordSchema),
  /** Null when no topic is chosen. */
  fact: dailyFactSchema.nullable(),
  settings: curiositySettingsSchema,
});
export type Curiosities = z.infer<typeof curiositiesSchema>;
