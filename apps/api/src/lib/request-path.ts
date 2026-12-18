import type { FastifyRequest } from 'fastify';

/**
 * The path a request is routed by. The router decodes percent-escapes before matching, so
 * `/%61pi/expenses` reaches the `/api/expenses` route while `request.url` still reads
 * `/%61pi/…`: every "is this the API?" decision must look at the decoded path (and at the route
 * that matched), never at the raw URL, or the session and CSRF checks can be skipped.
 */
export function decodedPath(request: FastifyRequest): string {
  const raw = request.url.split('?')[0] ?? '';
  try {
    return decodeURIComponent(raw);
  } catch {
    return raw;
  }
}

function isApi(path: string): boolean {
  return path === '/api' || path.startsWith('/api/');
}

/** True for anything that is, or may be routed as, an API call. */
export function isApiRequest(request: FastifyRequest): boolean {
  const route = request.routeOptions.url;
  return (
    (route !== undefined && isApi(route)) ||
    isApi(decodedPath(request)) ||
    isApi(request.url.split('?')[0] ?? '')
  );
}
