import { describe, expect, it, vi } from 'vitest';
import { z } from 'zod';
import { CSRF_HEADER } from '@qg/shared';
import { jsonResponse } from '@/test/render';
import { ApiError, apiRequest } from './api';

const schema = z.object({ value: z.number() });

function mockFetch(response: Response | Error) {
  const fn = vi.fn<typeof fetch>(() =>
    response instanceof Error ? Promise.reject(response) : Promise.resolve(response),
  );
  vi.stubGlobal('fetch', fn);
  return fn;
}

describe('apiRequest', () => {
  it('returns the parsed body on success', async () => {
    mockFetch(jsonResponse({ value: 42 }));
    await expect(apiRequest('/api/x', schema)).resolves.toEqual({ value: 42 });
  });

  it('adds the CSRF header and JSON body only to state-changing requests', async () => {
    const fetchMock = mockFetch(jsonResponse({ value: 1 }));
    await apiRequest('/api/x', schema);
    const getHeaders = fetchMock.mock.calls[0]?.[1]?.headers as Record<string, string>;
    expect(getHeaders[CSRF_HEADER]).toBeUndefined();

    fetchMock.mockResolvedValueOnce(jsonResponse({ value: 2 }));
    await apiRequest('/api/x', schema, { method: 'POST', body: { a: 1 } });
    const init = fetchMock.mock.calls[1]?.[1];
    expect((init?.headers as Record<string, string>)[CSRF_HEADER]).toBe('1');
    expect((init?.headers as Record<string, string>)['Content-Type']).toBe('application/json');
    expect(init?.body).toBe('{"a":1}');
    expect(init?.credentials).toBe('same-origin');
  });

  it('turns API error bodies into ApiError with the Italian message', async () => {
    mockFetch(
      jsonResponse(
        {
          error: {
            code: 'VALIDATION_FAILED',
            message: 'Alcuni dati inviati non sono validi.',
            issues: [{ path: 'title', message: 'Obbligatorio' }],
          },
        },
        400,
      ),
    );
    const error = await apiRequest('/api/x', schema).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(ApiError);
    expect(error).toMatchObject({
      status: 400,
      code: 'VALIDATION_FAILED',
      message: 'Alcuni dati inviati non sono validi.',
      issues: [{ path: 'title', message: 'Obbligatorio' }],
    });
  });

  it('handles a proxy error page that is not JSON', async () => {
    mockFetch(new Response('<html>502 Bad Gateway</html>', { status: 502 }));
    await expect(apiRequest('/api/x', schema)).rejects.toMatchObject({
      status: 502,
      code: 'SERVICE_UNAVAILABLE',
    });
  });

  it('reports network failures in Italian', async () => {
    mockFetch(new TypeError('Failed to fetch'));
    const error = await apiRequest('/api/x', schema).catch((e: unknown) => e);
    expect(error).toMatchObject({ status: 0, code: 'NETWORK_ERROR' });
    expect((error as ApiError).message).toContain('Impossibile contattare il server');
  });

  it('rejects a success body that does not match the schema', async () => {
    mockFetch(jsonResponse({ value: 'not a number' }));
    await expect(apiRequest('/api/x', schema)).rejects.toMatchObject({ code: 'INVALID_RESPONSE' });
  });

  it('lets aborts propagate untouched (TanStack Query cancels queries this way)', async () => {
    mockFetch(new DOMException('The operation was aborted.', 'AbortError'));
    await expect(apiRequest('/api/x', schema)).rejects.toMatchObject({ name: 'AbortError' });
  });
});
