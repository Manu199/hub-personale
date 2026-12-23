import type { FastifyBaseLogger } from 'fastify';
import QRCode from 'qrcode';
import {
  APP_NAME,
  APP_SHORT_NAME,
  DEFAULT_REMEMBER_DAYS,
  securityPreferencesSchema,
  type ChangePasswordRequest,
  type LoginLogPage,
  type LoginLogQuery,
  type LoginOutcome,
  type SecondFactorRequest,
  type SecurityPreferences,
  type SecurityStatus,
  type SetupRequest,
  type SessionSummary,
  type TotpConfirmRequest,
  type TotpSetupResponse,
} from '@qg/shared';
import type { AppConfig } from '../../config/env';
import type { DrizzleDb } from '../../db/client';
import { randomToken, seal, sha256Hex, unseal } from '../../lib/crypto';
import { AppError } from '../../lib/errors';
import { generateTotpSecret, totpUri, verifyTotp } from '../../lib/totp';
import { getSetting, setSetting } from '../settings/repo';
import { hashPassword, verifyPassword } from './password';
import { generateRecoveryCodes, hashRecoveryCode } from './recovery-codes';
import * as repo from './repo';
import { formatWait, lockRemainingMs, registerFailure } from './throttle';

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

/** Sessions without "ricordami" expire after this much inactivity. */
export const SESSION_IDLE_TTL_MS = 12 * HOUR;
/** last_seen_at is refreshed at most this often, to avoid a DB write on every request. */
export const SESSION_TOUCH_INTERVAL_MS = MINUTE;
/** Time to type the 2FA code after a correct password. */
export const LOGIN_CHALLENGE_TTL_MS = 5 * MINUTE;
const LOGIN_CHALLENGE_MAX_ATTEMPTS = 5;
export const TOTP_SETUP_TTL_MS = 10 * MINUTE;
const TOTP_SETUP_MAX_ATTEMPTS = 5;
/** Failures from all IPs in the last hour above which every login is slowed down. */
export const GLOBAL_FAILURE_THRESHOLD = 50;
const LOGIN_LOG_RETENTION_MS = 365 * DAY;
const THROTTLE_RETENTION_MS = 2 * DAY;
const USER_AGENT_MAX_LENGTH = 512;

const REMEMBER_DAYS_KEY = 'auth.rememberDays';
/** AES-GCM context for the sealed TOTP secret. */
const TOTP_SEAL_CONTEXT = 'qg:totp-secret:v1';

export interface ClientContext {
  ip: string;
  userAgent: string;
}

export interface AuthServiceDeps {
  db: DrizzleDb;
  config: AppConfig;
  log: FastifyBaseLogger;
  /** Current time in ms; injectable so tests can travel in time. */
  now: () => number;
  /** Delay applied to logins while under a distributed attack (0 in tests). */
  globalBrakeDelayMs?: number;
  /** Called (at most once an hour) when the global login brake kicks in. */
  onGlobalBrake?: (failures: number) => void;
}

export type LoginResult =
  | { kind: 'session'; token: string; session: repo.SessionRow }
  | { kind: 'challenge'; token: string };

interface LoginChallenge {
  expiresAt: number;
  remember: boolean;
  attempts: number;
}

interface PendingTotpSetup {
  secret: string;
  expiresAt: number;
  attempts: number;
}

/**
 * Everything about who may use the app: password, sessions, 2FA, lockout and the login log.
 * Single-user by design: there is exactly one set of credentials.
 */
export class AuthService {
  private readonly challenges = new Map<string, LoginChallenge>();
  private readonly pendingTotp = new Map<string, PendingTotpSetup>();
  private lastBrakeWarningAt = 0;
  /**
   * Proof that whoever creates the account runs the server: printed in its log at every start
   * until the account exists, so a stranger who finds the site first cannot claim it.
   */
  setupCode: string | null = null;

  constructor(private readonly deps: AuthServiceDeps) {}

  private get db() {
    return this.deps.db;
  }

  /**
   * Must run once at startup. Without a password it prepares the setup code, and it revokes
   * every session if the active password hash changed outside the app (e.g. a new QG_PASSWORD_HASH in .env).
   */
  initialize(): void {
    const hash = this.activePasswordHash();
    if (hash === null) this.setupCode = generateRecoveryCodes(1)[0] ?? null;
    const fingerprint = hash === null ? null : sha256Hex(hash);
    const state = repo.getAuthState(this.db);
    if (state.passwordFingerprint === fingerprint) return;
    if (state.passwordFingerprint !== null) {
      const revoked = repo.deleteSessions(this.db);
      this.deps.log.warn({ revoked }, 'password changed outside the app: all sessions revoked');
    }
    repo.updateAuthState(this.db, { passwordFingerprint: fingerprint });
  }

  // --- First start --------------------------------------------------------------------------

  setupRequired(): boolean {
    return this.activePasswordHash() === null;
  }

  /** Creates the account (its password) and logs in. Works once. */
  async completeSetup(input: SetupRequest, client: ClientContext): Promise<LoginResult> {
    await this.applyGlobalBrake();
    this.assertNotLocked(client);
    this.assertSetupRequired();
    if (
      this.setupCode === null ||
      hashRecoveryCode(input.code) !== hashRecoveryCode(this.setupCode)
    ) {
      this.fail(client, 'bad_setup_code', 'Codice di configurazione non corretto.');
    }
    const hash = await hashPassword(input.password);
    // Hashing takes a moment: another request may have created the account meanwhile.
    this.assertSetupRequired();
    repo.updateAuthState(this.db, {
      passwordHash: hash,
      passwordChangedAt: new Date(this.deps.now()),
      passwordFingerprint: sha256Hex(hash),
    });
    this.setupCode = null;
    this.deps.log.info('account created');
    return this.completeLogin(false, client);
  }

  private assertSetupRequired(): void {
    if (this.setupRequired()) return;
    throw new AppError(409, 'CONFLICT', 'L’account esiste già: ricarica la pagina e accedi.');
  }

  // --- Login --------------------------------------------------------------------------------

  async login(password: string, remember: boolean, client: ClientContext): Promise<LoginResult> {
    await this.applyGlobalBrake();
    this.assertNotLocked(client);

    const valid = await verifyPassword(this.requirePasswordHash(), password);
    // Checked again: other attempts sent at the same moment may have used up the tries.
    this.assertNotLocked(client);
    if (!valid) {
      this.fail(client, 'bad_password', 'Password non corretta.');
    }

    if (repo.getAuthState(this.db).totpSecretEnc !== null) {
      const token = randomToken();
      this.challenges.set(sha256Hex(token), {
        expiresAt: this.deps.now() + LOGIN_CHALLENGE_TTL_MS,
        remember,
        attempts: 0,
      });
      this.log(client, 'totp_required');
      return { kind: 'challenge', token };
    }
    return this.completeLogin(remember, client);
  }

  async verifySecondFactor(
    challengeToken: string | undefined,
    input: SecondFactorRequest,
    client: ClientContext,
  ): Promise<LoginResult> {
    await this.applyGlobalBrake();
    this.assertNotLocked(client);

    const key = challengeToken ? sha256Hex(challengeToken) : null;
    const challenge = key ? this.challenges.get(key) : undefined;
    if (!key || !challenge || challenge.expiresAt <= this.deps.now()) {
      if (key) this.challenges.delete(key);
      throw new AppError(
        401,
        'LOGIN_CHALLENGE_EXPIRED',
        'La verifica è scaduta. Inserisci di nuovo la password.',
      );
    }

    const valid =
      'code' in input
        ? this.acceptTotpCode(input.code)
        : repo.consumeRecoveryCode(
            this.db,
            hashRecoveryCode(input.recoveryCode),
            new Date(this.deps.now()),
          );
    if (!valid) {
      challenge.attempts += 1;
      if (challenge.attempts >= LOGIN_CHALLENGE_MAX_ATTEMPTS) this.challenges.delete(key);
      if ('code' in input) this.fail(client, 'bad_totp', 'Codice non valido.');
      this.fail(client, 'bad_recovery_code', 'Codice di recupero non valido o già usato.');
    }

    this.challenges.delete(key);
    return this.completeLogin(challenge.remember, client);
  }

  private completeLogin(remember: boolean, client: ClientContext): LoginResult {
    repo.clearThrottle(this.db, client.ip);
    this.log(client, 'success');
    const { token, session } = this.createSession(remember, client);
    return { kind: 'session', token, session };
  }

  // --- Sessions -----------------------------------------------------------------------------

  rememberDays(): number {
    return getSetting(
      this.db,
      REMEMBER_DAYS_KEY,
      securityPreferencesSchema.shape.rememberDays,
      DEFAULT_REMEMBER_DAYS,
    );
  }

  setPreferences(preferences: SecurityPreferences): void {
    setSetting(this.db, REMEMBER_DAYS_KEY, preferences.rememberDays, new Date(this.deps.now()));
  }

  sessionTtlMs(remember: boolean): number {
    return remember ? this.rememberDays() * DAY : SESSION_IDLE_TTL_MS;
  }

  private createSession(remember: boolean, client: ClientContext) {
    const token = randomToken();
    const now = this.deps.now();
    const session: repo.SessionRow = {
      id: sha256Hex(token),
      createdAt: new Date(now),
      lastSeenAt: new Date(now),
      expiresAt: new Date(now + this.sessionTtlMs(remember)),
      remember,
      ip: client.ip,
      userAgent: truncate(client.userAgent),
    };
    repo.insertSession(this.db, session);
    return { token, session };
  }

  /**
   * Resolves a session cookie. Sliding expiration: active sessions are extended, at most once
   * per minute. Returns `refreshed: true` when the cookie lifetime should be renewed too.
   */
  authenticate(
    token: string,
    client: ClientContext,
  ): { session: repo.SessionRow; refreshed: boolean } | null {
    const session = repo.findSession(this.db, sha256Hex(token));
    const now = this.deps.now();
    if (!session) return null;
    if (session.expiresAt.getTime() <= now) {
      repo.deleteSession(this.db, session.id);
      return null;
    }
    if (now - session.lastSeenAt.getTime() < SESSION_TOUCH_INTERVAL_MS) {
      return { session, refreshed: false };
    }
    const touched = {
      lastSeenAt: new Date(now),
      expiresAt: new Date(now + this.sessionTtlMs(session.remember)),
      ip: client.ip,
      userAgent: truncate(client.userAgent),
    };
    repo.touchSession(this.db, session.id, touched);
    return { session: { ...session, ...touched }, refreshed: true };
  }

  listSessions(currentId: string): SessionSummary[] {
    return repo.listActiveSessions(this.db, new Date(this.deps.now())).map((session) => ({
      id: session.id,
      current: session.id === currentId,
      createdAt: session.createdAt.toISOString(),
      lastSeenAt: session.lastSeenAt.toISOString(),
      expiresAt: session.expiresAt.toISOString(),
      remember: session.remember,
      ip: session.ip,
      userAgent: session.userAgent,
    }));
  }

  revokeSession(id: string): void {
    if (!repo.deleteSession(this.db, id)) {
      throw new AppError(404, 'NOT_FOUND', 'Sessione non trovata: forse è già scaduta.');
    }
    this.pendingTotp.delete(id);
  }

  /** Logs out everywhere (or everywhere else, when `keepId` is given). */
  revokeAllSessions(keepId?: string): number {
    for (const id of this.pendingTotp.keys()) if (id !== keepId) this.pendingTotp.delete(id);
    return repo.deleteSessions(this.db, keepId);
  }

  // --- Password -----------------------------------------------------------------------------

  async changePassword(
    sessionId: string,
    input: ChangePasswordRequest,
    client: ClientContext,
  ): Promise<void> {
    await this.reauthenticate(client, input.currentPassword, input.totpCode);
    if (input.newPassword === input.currentPassword) {
      throw new AppError(
        400,
        'BAD_REQUEST',
        'La nuova password deve essere diversa da quella attuale.',
      );
    }
    const hash = await hashPassword(input.newPassword);
    repo.updateAuthState(this.db, {
      passwordHash: hash,
      passwordChangedAt: new Date(this.deps.now()),
      passwordFingerprint: sha256Hex(hash),
    });
    const revoked = this.revokeAllSessions(sessionId);
    this.deps.log.info({ revoked }, 'password changed, other sessions revoked');
  }

  // --- Two-factor authentication ------------------------------------------------------------

  async beginTotpSetup(
    sessionId: string,
    currentPassword: string,
    client: ClientContext,
  ): Promise<TotpSetupResponse> {
    if (this.totpEnabled()) {
      throw new AppError(409, 'CONFLICT', 'La verifica in due passaggi è già attiva.');
    }
    await this.reauthenticate(client, currentPassword, undefined);
    const secret = generateTotpSecret();
    this.pendingTotp.set(sessionId, {
      secret,
      expiresAt: this.deps.now() + TOTP_SETUP_TTL_MS,
      attempts: 0,
    });
    const svg = await QRCode.toString(totpUri(secret, APP_NAME, APP_SHORT_NAME), {
      type: 'svg',
      margin: 1,
      errorCorrectionLevel: 'M',
    });
    return {
      qrCode: `data:image/svg+xml;base64,${Buffer.from(svg).toString('base64')}`,
      secret,
      expiresInSeconds: TOTP_SETUP_TTL_MS / 1000,
    };
  }

  /** Confirms the setup with a first code and returns the recovery codes (shown only once). */
  enableTotp(sessionId: string, code: string): string[] {
    const pending = this.pendingTotp.get(sessionId);
    const now = this.deps.now();
    if (!pending || pending.expiresAt <= now) {
      this.pendingTotp.delete(sessionId);
      throw new AppError(
        400,
        'BAD_REQUEST',
        'La configurazione è scaduta: ricomincia dalla scansione del codice QR.',
      );
    }
    const step = verifyTotp(pending.secret, code, now);
    if (step === null) {
      pending.attempts += 1;
      if (pending.attempts >= TOTP_SETUP_MAX_ATTEMPTS) this.pendingTotp.delete(sessionId);
      throw new AppError(
        400,
        'INVALID_CREDENTIALS',
        'Codice non valido. Controlla che l’ora del telefono sia corretta e riprova.',
      );
    }
    repo.updateAuthState(this.db, {
      totpSecretEnc: seal(pending.secret, this.deps.config.secretKey, TOTP_SEAL_CONTEXT),
      totpEnabledAt: new Date(now),
      totpLastStep: step,
    });
    this.pendingTotp.delete(sessionId);
    return this.issueRecoveryCodes();
  }

  async disableTotp(input: TotpConfirmRequest, client: ClientContext): Promise<void> {
    this.assertTotpEnabled();
    await this.reauthenticate(client, input.currentPassword, input.code);
    repo.updateAuthState(this.db, { totpSecretEnc: null, totpEnabledAt: null, totpLastStep: null });
    repo.replaceRecoveryCodes(this.db, [], new Date(this.deps.now()));
  }

  async regenerateRecoveryCodes(input: TotpConfirmRequest, client: ClientContext) {
    this.assertTotpEnabled();
    await this.reauthenticate(client, input.currentPassword, input.code);
    return this.issueRecoveryCodes();
  }

  private issueRecoveryCodes(): string[] {
    const codes = generateRecoveryCodes();
    repo.replaceRecoveryCodes(this.db, codes.map(hashRecoveryCode), new Date(this.deps.now()));
    return codes;
  }

  private totpEnabled(): boolean {
    return repo.getAuthState(this.db).totpSecretEnc !== null;
  }

  private assertTotpEnabled(): void {
    if (!this.totpEnabled()) {
      throw new AppError(409, 'CONFLICT', 'La verifica in due passaggi non è attiva.');
    }
  }

  /** Checks a TOTP code against the stored secret; a code (time step) is accepted only once. */
  private acceptTotpCode(code: string): boolean {
    const state = repo.getAuthState(this.db);
    if (state.totpSecretEnc === null) return false;
    const secret = unseal(state.totpSecretEnc, this.deps.config.secretKey, TOTP_SEAL_CONTEXT);
    const step = verifyTotp(secret, code, this.deps.now());
    if (step === null) return false;
    if (state.totpLastStep !== null && step <= state.totpLastStep) return false;
    repo.updateAuthState(this.db, { totpLastStep: step });
    return true;
  }

  // --- Status and log -----------------------------------------------------------------------

  securityStatus(): SecurityStatus {
    const state = repo.getAuthState(this.db);
    return {
      totpEnabled: state.totpSecretEnc !== null,
      totpEnabledAt: state.totpEnabledAt?.toISOString() ?? null,
      recoveryCodesLeft: state.totpSecretEnc === null ? 0 : repo.countUnusedRecoveryCodes(this.db),
      passwordChangedAt: state.passwordChangedAt?.toISOString() ?? null,
      passwordSource: state.passwordHash === null ? 'env' : 'database',
      rememberDays: this.rememberDays(),
    };
  }

  loginLog(query: LoginLogQuery): LoginLogPage {
    const rows = repo.pageLoginLogs(this.db, {
      before: query.before,
      limit: query.limit + 1,
      outcome: query.outcome,
    });
    const page = rows.slice(0, query.limit);
    return {
      entries: page.map((row) => ({
        id: row.id,
        at: row.at.toISOString(),
        ip: row.ip,
        userAgent: row.userAgent,
        outcome: row.outcome,
      })),
      nextBefore: rows.length > query.limit ? (page.at(-1)?.id ?? null) : null,
    };
  }

  /** Housekeeping, run hourly: expired sessions, stale lockouts, old log lines, pending flows. */
  cleanup(): void {
    const now = this.deps.now();
    repo.deleteExpiredSessions(this.db, new Date(now));
    repo.deleteStaleThrottles(this.db, new Date(now - THROTTLE_RETENTION_MS));
    repo.deleteLoginLogsBefore(this.db, new Date(now - LOGIN_LOG_RETENTION_MS));
    for (const [key, challenge] of this.challenges) {
      if (challenge.expiresAt <= now) this.challenges.delete(key);
    }
    for (const [key, pending] of this.pendingTotp) {
      if (pending.expiresAt <= now) this.pendingTotp.delete(key);
    }
  }

  // --- Internals ----------------------------------------------------------------------------

  private activePasswordHash(): string | null {
    return repo.getAuthState(this.db).passwordHash ?? this.deps.config.envPasswordHash;
  }

  private requirePasswordHash(): string {
    const hash = this.activePasswordHash();
    if (hash === null) {
      throw new AppError(409, 'CONFLICT', 'Prima crea il tuo account: ricarica la pagina.');
    }
    return hash;
  }

  /** Password (and 2FA code, when enabled) again before a sensitive change. */
  private async reauthenticate(
    client: ClientContext,
    password: string,
    totpCode: string | undefined,
  ): Promise<void> {
    this.assertNotLocked(client);
    const valid = await verifyPassword(this.requirePasswordHash(), password);
    this.assertNotLocked(client);
    if (!valid) {
      this.fail(client, 'bad_password', 'La password attuale non è corretta.');
    }
    if (this.totpEnabled()) {
      if (totpCode === undefined) {
        throw new AppError(
          400,
          'VALIDATION_FAILED',
          'Inserisci il codice dell’app di autenticazione.',
        );
      }
      if (!this.acceptTotpCode(totpCode)) this.fail(client, 'bad_totp', 'Codice non valido.');
    }
    repo.clearThrottle(this.db, client.ip);
  }

  private assertNotLocked(client: ClientContext): void {
    const remaining = lockRemainingMs(repo.getThrottle(this.db, client.ip), this.deps.now());
    if (remaining > 0) {
      this.log(client, 'locked');
      throw lockedError(remaining);
    }
  }

  /** Records a failed attempt and throws: 401 with the attempts left, or 429 once locked. */
  private fail(client: ClientContext, outcome: LoginOutcome, message: string): never {
    const now = this.deps.now();
    const result = registerFailure(repo.getThrottle(this.db, client.ip), now);
    repo.saveThrottle(this.db, client.ip, result.state);
    this.log(client, outcome);
    if (result.locked) {
      this.deps.log.warn({ ip: client.ip, lockMs: result.lockDurationMs }, 'login locked');
      throw lockedError(result.lockDurationMs);
    }
    const left = result.attemptsLeft;
    throw new AppError(
      401,
      'INVALID_CREDENTIALS',
      `${message} ${left === 1 ? 'Resta 1 tentativo' : `Restano ${left} tentativi`} prima del blocco temporaneo.`,
    );
  }

  /** Under a distributed attack (many IPs), slow every login down without locking the owner out. */
  private async applyGlobalBrake(): Promise<void> {
    const now = this.deps.now();
    const failures = repo.countFailuresSince(this.db, new Date(now - HOUR));
    if (failures < GLOBAL_FAILURE_THRESHOLD) return;
    if (now - this.lastBrakeWarningAt > HOUR) {
      this.lastBrakeWarningAt = now;
      this.deps.log.warn({ failures }, 'many failed logins in the last hour: slowing down logins');
      this.deps.onGlobalBrake?.(failures);
    }
    const delay = this.deps.globalBrakeDelayMs ?? 2000;
    if (delay > 0) await new Promise((resolve) => setTimeout(resolve, delay));
  }

  private log(client: ClientContext, outcome: LoginOutcome): void {
    repo.insertLoginLog(this.db, {
      at: new Date(this.deps.now()),
      ip: client.ip,
      userAgent: truncate(client.userAgent),
      outcome,
    });
  }
}

function lockedError(remainingMs: number): AppError {
  return new AppError(
    429,
    'RATE_LIMITED',
    `Troppi tentativi falliti: accesso bloccato per ${formatWait(remainingMs)}.`,
    Math.ceil(remainingMs / 1000),
  );
}

function truncate(value: string): string {
  return value.length > USER_AGENT_MAX_LENGTH ? value.slice(0, USER_AGENT_MAX_LENGTH) : value;
}
