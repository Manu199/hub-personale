import crypto from 'node:crypto';

/**
 * Navidrome through the Subsonic API (https://www.subsonic.org/pages/api.jsp, OpenSubsonic
 * extensions). Authentication is the salted token: md5(password + salt) with a new random salt
 * on every request, so the password never travels. The browser never talks to Navidrome: QG
 * calls it from the server and passes on JSON, cover art and audio.
 */

export interface NavidromeConfig {
  url: string;
  user: string;
  password: string;
}

export type NavidromeErrorKind = 'offline' | 'auth' | 'not-found';

export class NavidromeError extends Error {
  constructor(
    message: string,
    public readonly kind: NavidromeErrorKind,
  ) {
    super(message);
    this.name = 'NavidromeError';
  }
}

/** Subsonic API version requested (Navidrome implements 1.16.1). */
const API_VERSION = '1.16.1';
const CLIENT_NAME = 'qg';
const TIMEOUT_MS = 10_000;

type Params = Record<string, string | number | boolean | undefined>;

export class NavidromeClient {
  constructor(
    private readonly config: NavidromeConfig,
    private readonly fetchFn: typeof fetch,
  ) {}

  private url(method: string, params: Params): URL {
    const salt = crypto.randomBytes(8).toString('hex');
    const token = crypto
      .createHash('md5')
      .update(this.config.password + salt)
      .digest('hex');
    const url = new URL(`${this.config.url}/rest/${method}`);
    url.searchParams.set('u', this.config.user);
    url.searchParams.set('t', token);
    url.searchParams.set('s', salt);
    url.searchParams.set('v', API_VERSION);
    url.searchParams.set('c', CLIENT_NAME);
    url.searchParams.set('f', 'json');
    for (const [key, value] of Object.entries(params)) {
      if (value !== undefined) url.searchParams.set(key, String(value));
    }
    return url;
  }

  private async send(url: URL, init: RequestInit): Promise<Response> {
    try {
      return await this.fetchFn(url, init);
    } catch (error) {
      if (
        init.signal?.aborted &&
        (init.signal.reason as Error | undefined)?.name !== 'TimeoutError'
      )
        throw error;
      throw new NavidromeError(
        error instanceof Error && error.name === 'TimeoutError'
          ? 'Navidrome non ha risposto in tempo.'
          : 'Navidrome non è raggiungibile.',
        'offline',
      );
    }
  }

  /** A JSON method ("getAlbum"): the `subsonic-response` object, or a NavidromeError. */
  async call(method: string, params: Params = {}): Promise<Record<string, unknown>> {
    const response = await this.send(this.url(method, params), {
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (!response.ok) {
      throw new NavidromeError(
        `Navidrome ha risposto con un errore (HTTP ${String(response.status)}).`,
        'offline',
      );
    }
    let body: unknown;
    try {
      body = await response.json();
    } catch {
      throw new NavidromeError('Navidrome ha risposto in un formato inatteso.', 'offline');
    }
    return subsonicRoot(body);
  }

  /**
   * A binary method (stream, getCoverArt): the raw response, 200 or 206. Subsonic reports errors
   * as JSON with status 200, so a JSON answer is turned into a NavidromeError.
   */
  async binary(
    method: string,
    params: Params,
    options: { range?: string | undefined; signal?: AbortSignal | undefined } = {},
  ): Promise<Response> {
    const response = await this.send(this.url(method, params), {
      headers: options.range ? { Range: options.range } : {},
      ...(options.signal ? { signal: options.signal } : {}),
    });
    const type = response.headers.get('Content-Type') ?? '';
    if (type.includes('json')) {
      let body: unknown;
      try {
        body = await response.json();
      } catch {
        throw new NavidromeError('Navidrome ha risposto in un formato inatteso.', 'offline');
      }
      subsonicRoot(body);
      throw new NavidromeError('Navidrome non ha restituito il file.', 'offline');
    }
    if (response.status === 404) {
      await response.body?.cancel();
      throw new NavidromeError('Non trovato su Navidrome.', 'not-found');
    }
    if (!response.ok) {
      await response.body?.cancel();
      throw new NavidromeError(
        `Navidrome ha risposto con un errore (HTTP ${String(response.status)}).`,
        'offline',
      );
    }
    return response;
  }
}

/** Unwraps `{"subsonic-response": …}`, turning `status: "failed"` into a NavidromeError. */
function subsonicRoot(body: unknown): Record<string, unknown> {
  const root =
    typeof body === 'object' && body !== null
      ? (body as Record<string, unknown>)['subsonic-response']
      : undefined;
  if (typeof root !== 'object' || root === null) {
    throw new NavidromeError('Navidrome ha risposto in un formato inatteso.', 'offline');
  }
  const record = root as Record<string, unknown>;
  if (record.status === 'ok') return record;
  const error = (record.error ?? {}) as { code?: unknown; message?: unknown };
  // Subsonic error codes: 40 wrong credentials, 41 token auth not supported (LDAP users),
  // 50 not authorized, 70 not found.
  if (error.code === 40 || error.code === 41 || error.code === 50) {
    throw new NavidromeError(
      'Navidrome rifiuta utente o password: controlla NAVIDROME_USER e NAVIDROME_PASSWORD nel file .env.',
      'auth',
    );
  }
  if (error.code === 70) throw new NavidromeError('Non trovato su Navidrome.', 'not-found');
  throw new NavidromeError(
    `Navidrome ha risposto con un errore${typeof error.message === 'string' ? `: ${error.message}` : ''}.`,
    'offline',
  );
}
