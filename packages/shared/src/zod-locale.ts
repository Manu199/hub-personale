import { z } from 'zod';
// Named import from 'zod/locales' so the bundler keeps only Italian, not all ~40 locales.
import { it as italian } from 'zod/locales';

/**
 * Switches zod's built-in validation messages to Italian. Call once at startup in every app
 * (API and web) so that field errors shown to the user are in the UI language.
 */
export function configureItalianZodMessages(): void {
  z.config(italian());
}
