/** Full product name, shown in the UI and in the PWA manifest. */
export const APP_NAME = 'QG · Quartier Generale';

/** Short name: PWA home-screen label and Nextcloud root folder (`/QG/...`). */
export const APP_SHORT_NAME = 'QG';

/** The single user lives in Italy: every "today", heatmap day and market hour is computed here. */
export const APP_TIMEZONE = 'Europe/Rome';

/** Locale used for every number, date and currency shown in the UI. */
export const APP_LOCALE = 'it-IT';

/**
 * Custom header required on every state-changing API request (CSRF defence in depth on top of
 * `SameSite=Strict`): a cross-site form cannot set it without a CORS preflight, which we never allow.
 */
export const CSRF_HEADER = 'x-qg-request';
