import type { CookieSerializeOptions } from '@fastify/cookie';
import type { AppConfig } from '../../config/env';
import { LOGIN_CHALLENGE_TTL_MS } from './service';

/**
 * Cookie names and attributes. Over HTTPS the `__Host-` prefix makes the browser enforce
 * Secure + Path=/ + no Domain, so no subdomain can ever overwrite the session cookie.
 * Over plain http (local development) Secure cookies would be dropped by Safari, so the
 * prefix and the Secure flag are omitted there.
 */
export function cookieNames(config: AppConfig) {
  const prefix = config.https ? '__Host-' : '';
  return {
    session: `${prefix}qg_session`,
    challenge: `${prefix}qg_login_challenge`,
    /** Recognises a browser across logins (for "new device" alerts). */
    device: `${prefix}qg_device`,
  };
}

function baseOptions(config: AppConfig): CookieSerializeOptions {
  return { httpOnly: true, secure: config.https, sameSite: 'strict', path: '/' };
}

/** "Ricordami" → persistent cookie; otherwise a browser-session cookie (gone when it closes). */
export function sessionCookieOptions(
  config: AppConfig,
  remember: boolean,
  ttlMs: number,
): CookieSerializeOptions {
  return remember
    ? { ...baseOptions(config), maxAge: Math.floor(ttlMs / 1000) }
    : baseOptions(config);
}

export function challengeCookieOptions(config: AppConfig): CookieSerializeOptions {
  return { ...baseOptions(config), maxAge: Math.floor(LOGIN_CHALLENGE_TTL_MS / 1000) };
}

export function clearCookieOptions(config: AppConfig): CookieSerializeOptions {
  return baseOptions(config);
}

export function deviceCookieOptions(
  config: AppConfig,
  maxAgeSeconds: number,
): CookieSerializeOptions {
  return { ...baseOptions(config), maxAge: maxAgeSeconds };
}
