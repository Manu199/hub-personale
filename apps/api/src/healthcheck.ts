/**
 * Docker HEALTHCHECK probe. The slim image has no curl/wget, so Node does the request.
 * Exit code 0 = healthy, 1 = unhealthy.
 */
const port = process.env.PORT ?? '3000';

try {
  const response = await fetch(`http://127.0.0.1:${port}/api/health`, {
    signal: AbortSignal.timeout(4000),
  });
  process.exit(response.ok ? 0 : 1);
} catch {
  process.exit(1);
}
