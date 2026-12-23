import {
  curiosityHomeChoiceSchema,
  curiositySettingsSchema,
  FACT_TOPICS,
  WORD_LANGUAGES,
  type Curiosities,
  type CuriosityHomeChoice,
  type CuriositySettings,
  type DailyFact,
  type HomeCuriosities,
  type WordLanguage,
} from '@qg/shared';
import type { DrizzleDb } from '../../db/client';
import { AppError } from '../../lib/errors';
import { localDateOf } from '../../lib/time';
import { getSetting, setSetting } from '../settings/repo';
import { FACTS } from './facts';
import { WORDS } from './words';

const SETTING_KEY = 'curiosities.settings';
const HOME_KEY = 'curiosities.home';

/** One item a day, in order: nothing comes back until the whole list has been seen. */
function ofDay<T>(items: readonly T[], date: string): T | undefined {
  return items[(Date.parse(date) / 86_400_000) % items.length];
}

/**
 * «Curiosità»: a word a day in each chosen language and a fact a day among the chosen topics.
 * The texts are part of QG (`words.ts`, `facts.ts`): no service to pay or that can be down, and
 * the same day always shows the same things.
 */
export class CuriosityService {
  constructor(
    private readonly db: DrizzleDb,
    private readonly now: () => number,
  ) {}

  settings(): CuriositySettings {
    return getSetting(this.db, SETTING_KEY, curiositySettingsSchema, {
      languages: [...WORD_LANGUAGES],
      topics: [...FACT_TOPICS],
    });
  }

  setSettings(value: CuriositySettings): CuriositySettings {
    // Always in the order of the lists, without duplicates.
    const clean: CuriositySettings = {
      languages: WORD_LANGUAGES.filter((language) => value.languages.includes(language)),
      topics: FACT_TOPICS.filter((topic) => value.topics.includes(topic)),
    };
    setSetting(this.db, SETTING_KEY, clean, new Date(this.now()));
    return clean;
  }

  day(requested?: string): Curiosities {
    const today = localDateOf(this.now());
    const date = requested ?? today;
    if (date > today) throw new AppError(400, 'BAD_REQUEST', 'Le curiosità di domani? Domani.');
    const settings = this.settings();
    return {
      date,
      today,
      words: this.words(settings.languages, date),
      fact: this.fact(date),
      settings,
    };
  }

  /** Today's items for the Home box: its languages do not depend on the page's ones. */
  home(): HomeCuriosities {
    const choice = getSetting(this.db, HOME_KEY, curiosityHomeChoiceSchema, {
      fact: true,
      languages: [...WORD_LANGUAGES],
    });
    const today = localDateOf(this.now());
    return {
      words: this.words(choice.languages, today),
      fact: choice.fact ? this.fact(today) : null,
      choice,
    };
  }

  setHome(value: CuriosityHomeChoice): HomeCuriosities {
    const clean: CuriosityHomeChoice = {
      fact: value.fact,
      languages: WORD_LANGUAGES.filter((language) => value.languages.includes(language)),
    };
    setSetting(this.db, HOME_KEY, clean, new Date(this.now()));
    return this.home();
  }

  private words(languages: readonly WordLanguage[], date: string) {
    return languages.flatMap((language) => ofDay(WORDS[language], date) ?? []);
  }

  private fact(date: string): DailyFact | null {
    const { topics } = this.settings();
    return (
      ofDay(
        FACTS.filter((fact) => topics.includes(fact.topic)),
        date,
      ) ?? null
    );
  }
}
