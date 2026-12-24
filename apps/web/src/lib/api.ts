import type { z } from 'zod';
import { CSRF_HEADER, apiErrorSchema, type ErrorCode, type FieldIssue } from '@qg/shared';

export type ClientErrorCode = ErrorCode | 'NETWORK_ERROR' | 'INVALID_RESPONSE';

/** Every failed API call rejects with this: `message` is Italian and ready for the UI. */
export class ApiError extends Error {
  constructor(
    public readonly status: number,
    public readonly code: ClientErrorCode,
    message: string,
    public readonly issues: FieldIssue[] = [],
    /** For RATE_LIMITED: seconds before a new attempt is allowed. */
    public readonly retryAfterSeconds?: number,
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

export interface ApiRequestOptions {
  method?: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
  /** Serialized as JSON. */
  body?: unknown;
  signal?: AbortSignal;
  /** `Authorization: Bearer …`, for pages opened with a secret link instead of a login. */
  bearer?: string;
}

/**
 * Calls the API and validates the response against `schema`, so a backend/frontend mismatch
 * surfaces as a clear error instead of `undefined` deep inside a component.
 */
export async function apiRequest<T>(
  path: string,
  schema: z.ZodType<T>,
  options: ApiRequestOptions = {},
): Promise<T> {
  const method = options.method ?? 'GET';
  const headers: Record<string, string> = { Accept: 'application/json' };
  if (!SAFE_METHODS.has(method)) headers[CSRF_HEADER] = '1';
  if (options.body !== undefined) headers['Content-Type'] = 'application/json';

  if (options.bearer !== undefined) headers.Authorization = `Bearer ${options.bearer}`;

  let response: Response;
  try {
    response = await fetch(path, {
      method,
      headers,
      credentials: 'same-origin',
      // A deletion sent while the app is being closed still leaves (lib/undo.ts).
      keepalive: method === 'DELETE',
      ...(options.body !== undefined ? { body: JSON.stringify(options.body) } : {}),
      ...(options.signal ? { signal: options.signal } : {}),
    });
  } catch (error) {
    if (error instanceof DOMException && error.name === 'AbortError') throw error;
    throw new ApiError(
      0,
      'NETWORK_ERROR',
      'Impossibile contattare il server. Controlla la connessione e riprova.',
    );
  }

  const payload: unknown = await response.json().catch(() => undefined);

  if (!response.ok) {
    const parsed = apiErrorSchema.safeParse(payload);
    if (parsed.success) {
      const { code, message, issues, retryAfterSeconds } = parsed.data.error;
      throw new ApiError(response.status, code, message, issues ?? [], retryAfterSeconds);
    }
    throw new ApiError(
      response.status,
      response.status >= 500 ? 'SERVICE_UNAVAILABLE' : 'BAD_REQUEST',
      response.status >= 500
        ? 'Il server non risponde correttamente. Riprova tra poco.'
        : 'La richiesta non è andata a buon fine.',
    );
  }

  const parsed = schema.safeParse(payload);
  if (!parsed.success) {
    throw new ApiError(
      response.status,
      'INVALID_RESPONSE',
      'Il server ha inviato una risposta inattesa. Ricarica la pagina.',
    );
  }
  return parsed.data;
}

/** The Italian message of a failed request, or a generic one for unexpected errors. */
export function errorMessage(error: unknown): string {
  return error instanceof ApiError ? error.message : 'Errore imprevisto. Riprova.';
}
