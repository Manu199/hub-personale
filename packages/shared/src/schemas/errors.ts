import { z } from 'zod';

/**
 * Machine-readable error codes. The frontend switches on `code`; `message` is already a
 * human-readable Italian sentence that can be shown as-is.
 */
export const ERROR_CODES = [
  'BAD_REQUEST',
  'VALIDATION_FAILED',
  'UNAUTHORIZED',
  /** Wrong password or code (not the same as UNAUTHORIZED: the session is still valid). */
  'INVALID_CREDENTIALS',
  /** The 2FA step of a login took too long: start again from the password. */
  'LOGIN_CHALLENGE_EXPIRED',
  'FORBIDDEN',
  'CSRF_REJECTED',
  'NOT_FOUND',
  /** Private diary entries: the vault must be unlocked with the passphrase first. */
  'VAULT_LOCKED',
  'CONFLICT',
  'PAYLOAD_TOO_LARGE',
  'RATE_LIMITED',
  'INTERNAL_ERROR',
  'SERVICE_UNAVAILABLE',
  /** The Drive module: Nextcloud does not answer (the rest of the site works). */
  'NEXTCLOUD_OFFLINE',
  /** The Drive module: NEXTCLOUD_URL / USER / APP_PASSWORD are not set in .env. */
  'NEXTCLOUD_NOT_CONFIGURED',
  /** Nextcloud quota exceeded. */
  'INSUFFICIENT_STORAGE',
  /** The Music module: Navidrome does not answer or refuses the credentials. */
  'MUSIC_OFFLINE',
  /** The Music module: NAVIDROME_URL / USER / PASSWORD are not set in .env. */
  'MUSIC_NOT_CONFIGURED',
  /** Work hours: the «Work hours» Apps Script does not answer or refuses the secret. */
  'WORK_OFFLINE',
  /** Work hours: WORK_HOURS_URL / SECRET / DOCUMENTS are not set in .env. */
  'WORK_NOT_CONFIGURED',
  /** School register: the agenda could not be read (the saved events stay). */
  'SCHOOL_OFFLINE',
  /** School register: the register refused the login (the automatic sync stops). */
  'SCHOOL_LOGIN_FAILED',
  /** School register: SOGI_SOURCE is not set in .env. */
  'SCHOOL_NOT_CONFIGURED',
  /** Wallet: the REST API does not answer, refuses the token or asks to slow down. */
  'WALLET_OFFLINE',
  /** Wallet: WALLET_API_TOKEN is not set in .env. */
  'WALLET_NOT_CONFIGURED',
] as const;

export const errorCodeSchema = z.enum(ERROR_CODES);
export type ErrorCode = z.infer<typeof errorCodeSchema>;

/** One invalid field in a request (only present on `VALIDATION_FAILED`). */
export const fieldIssueSchema = z.object({
  path: z.string(),
  message: z.string(),
});
export type FieldIssue = z.infer<typeof fieldIssueSchema>;

/** Shape of every non-2xx JSON response of the API. */
export const apiErrorSchema = z.object({
  error: z.object({
    code: errorCodeSchema,
    message: z.string(),
    issues: z.array(fieldIssueSchema).optional(),
    /** For RATE_LIMITED: seconds until the client may retry (also in the Retry-After header). */
    retryAfterSeconds: z.number().int().nonnegative().optional(),
  }),
});
export type ApiErrorBody = z.infer<typeof apiErrorSchema>;
