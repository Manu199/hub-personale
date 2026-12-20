import { z } from 'zod';

export const PASSWORD_MIN_LENGTH = 12;
export const PASSWORD_MAX_LENGTH = 256;
export const RECOVERY_CODE_COUNT = 10;
export const REMEMBER_DAYS_OPTIONS = [7, 14, 30, 60, 90] as const;
export const DEFAULT_REMEMBER_DAYS = 30;

const totpCodeSchema = z
  .string()
  .trim()
  .regex(/^\d{6}$/, { error: 'Il codice è composto da 6 cifre.' });

/** Recovery codes look like `ABCD-EFGH-JKLM`; case, spaces and dashes are ignored. */
const recoveryCodeSchema = z
  .string()
  .trim()
  .min(8, { error: 'Codice di recupero non valido.' })
  .max(32, { error: 'Codice di recupero non valido.' });

const passwordInputSchema = z
  .string()
  .min(1, { error: 'Inserisci la password.' })
  .max(PASSWORD_MAX_LENGTH, { error: 'Password troppo lunga.' });

export const newPasswordSchema = z
  .string()
  .min(PASSWORD_MIN_LENGTH, {
    error: `La password deve avere almeno ${PASSWORD_MIN_LENGTH} caratteri.`,
  })
  .max(PASSWORD_MAX_LENGTH, { error: 'Password troppo lunga.' });

// --- Login ----------------------------------------------------------------------------------

export const loginRequestSchema = z.object({
  password: passwordInputSchema,
  remember: z.boolean(),
});
export type LoginRequest = z.infer<typeof loginRequestSchema>;

export const loginResponseSchema = z.object({
  status: z.enum(['authenticated', 'totp_required']),
});
export type LoginResponse = z.infer<typeof loginResponseSchema>;

export const secondFactorRequestSchema = z.union([
  z.object({ code: totpCodeSchema }),
  z.object({ recoveryCode: recoveryCodeSchema }),
]);
export type SecondFactorRequest = z.infer<typeof secondFactorRequestSchema>;

/** First start without a password: whoever can read the server's log creates the account. */
export const setupRequestSchema = z.object({
  code: z
    .string()
    .trim()
    .min(1, { error: 'Inserisci il codice di configurazione.' })
    .max(32, { error: 'Codice di configurazione non valido.' }),
  password: newPasswordSchema,
});
export type SetupRequest = z.infer<typeof setupRequestSchema>;

// --- Current session ------------------------------------------------------------------------

export const sessionStateSchema = z.discriminatedUnion('authenticated', [
  z.object({
    authenticated: z.literal(false),
    /** No account yet: the login page creates it. */
    setupRequired: z.boolean().optional(),
  }),
  z.object({
    authenticated: z.literal(true),
    sessionId: z.string(),
    remember: z.boolean(),
    expiresAt: z.iso.datetime(),
    totpEnabled: z.boolean(),
  }),
]);
export type SessionState = z.infer<typeof sessionStateSchema>;

export const sessionSummarySchema = z.object({
  id: z.string(),
  current: z.boolean(),
  createdAt: z.iso.datetime(),
  lastSeenAt: z.iso.datetime(),
  expiresAt: z.iso.datetime(),
  remember: z.boolean(),
  ip: z.string(),
  userAgent: z.string(),
});
export type SessionSummary = z.infer<typeof sessionSummarySchema>;

export const sessionListSchema = z.object({ sessions: z.array(sessionSummarySchema) });

// --- Password and 2FA management ------------------------------------------------------------

export const changePasswordRequestSchema = z.object({
  currentPassword: passwordInputSchema,
  newPassword: newPasswordSchema,
  /** Required when 2FA is enabled. */
  totpCode: totpCodeSchema.optional(),
});
export type ChangePasswordRequest = z.infer<typeof changePasswordRequestSchema>;

export const totpSetupRequestSchema = z.object({ currentPassword: passwordInputSchema });

export const totpSetupResponseSchema = z.object({
  /** SVG QR code as a data: URL, ready for <img src>. */
  qrCode: z.string().startsWith('data:image/svg+xml;base64,'),
  /** Base32 secret for manual entry. */
  secret: z.string(),
  /** Seconds before the pending setup expires. */
  expiresInSeconds: z.number().int().positive(),
});
export type TotpSetupResponse = z.infer<typeof totpSetupResponseSchema>;

export const totpEnableRequestSchema = z.object({ code: totpCodeSchema });

export const recoveryCodesResponseSchema = z.object({ codes: z.array(z.string()) });
export type RecoveryCodesResponse = z.infer<typeof recoveryCodesResponseSchema>;

/** Disabling 2FA or regenerating recovery codes needs both factors. */
export const totpConfirmRequestSchema = z.object({
  currentPassword: passwordInputSchema,
  code: totpCodeSchema,
});
export type TotpConfirmRequest = z.infer<typeof totpConfirmRequestSchema>;

export const securityStatusSchema = z.object({
  totpEnabled: z.boolean(),
  totpEnabledAt: z.iso.datetime().nullable(),
  recoveryCodesLeft: z.number().int().nonnegative(),
  passwordChangedAt: z.iso.datetime().nullable(),
  /** 'database' after a change from the site, 'env' while the .env bootstrap hash is in use. */
  passwordSource: z.enum(['database', 'env']),
  rememberDays: z.number().int().positive(),
});
export type SecurityStatus = z.infer<typeof securityStatusSchema>;

export const securityPreferencesSchema = z.object({
  rememberDays: z.union(REMEMBER_DAYS_OPTIONS.map((days) => z.literal(days))),
});
export type SecurityPreferences = z.infer<typeof securityPreferencesSchema>;

// --- Login log ------------------------------------------------------------------------------

export const LOGIN_OUTCOMES = [
  'success',
  'bad_password',
  'bad_totp',
  'bad_recovery_code',
  'bad_setup_code',
  'locked',
  'totp_required',
] as const;
export const loginOutcomeSchema = z.enum(LOGIN_OUTCOMES);
export type LoginOutcome = z.infer<typeof loginOutcomeSchema>;

export const loginLogQuerySchema = z.object({
  /** Id of the last entry of the previous page. */
  before: z.coerce.number().int().positive().optional(),
  limit: z.coerce.number().int().min(1).max(100).default(50),
  outcome: z.enum(['all', 'success', 'failure']).default('all'),
});
export type LoginLogQuery = z.infer<typeof loginLogQuerySchema>;

export const loginLogEntrySchema = z.object({
  id: z.number().int(),
  at: z.iso.datetime(),
  ip: z.string(),
  userAgent: z.string(),
  outcome: loginOutcomeSchema,
});
export type LoginLogEntry = z.infer<typeof loginLogEntrySchema>;

export const loginLogPageSchema = z.object({
  entries: z.array(loginLogEntrySchema),
  nextBefore: z.number().int().nullable(),
});
export type LoginLogPage = z.infer<typeof loginLogPageSchema>;
