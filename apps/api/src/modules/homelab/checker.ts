import http from 'node:http';
import https from 'node:https';
import net from 'node:net';

export interface CheckTarget {
  url: string;
  skipTlsVerify: boolean;
}

export interface CheckResult {
  ok: boolean;
  latencyMs: number | null;
  /** Italian, shown on the card: "HTTP 503", "Timeout dopo 5 s"… */
  error: string | null;
}

export type ServiceChecker = (target: CheckTarget) => Promise<CheckResult>;

export const CHECK_TIMEOUT_MS = 5000;

function describeNetworkError(error: NodeJS.ErrnoException): string {
  switch (error.code) {
    case 'ECONNREFUSED':
      return 'Connessione rifiutata';
    case 'ENOTFOUND':
    case 'EAI_AGAIN':
      return 'Indirizzo sconosciuto (DNS)';
    case 'EHOSTUNREACH':
    case 'ENETUNREACH':
      return 'Host non raggiungibile';
    case 'ECONNRESET':
      return 'Connessione interrotta';
    case 'CERT_HAS_EXPIRED':
      return 'Certificato scaduto';
    case 'DEPTH_ZERO_SELF_SIGNED_CERT':
    case 'SELF_SIGNED_CERT_IN_CHAIN':
    case 'UNABLE_TO_VERIFY_LEAF_SIGNATURE':
      return 'Certificato non attendibile (attiva «Accetta certificati autofirmati»)';
    case 'ERR_TLS_CERT_ALTNAME_INVALID':
      return 'Il certificato non è per questo indirizzo';
    default:
      return error.code ?? error.message;
  }
}

/**
 * HTTP(S): any answer below 500 counts as "up" (a login page answering 401 is alive). Redirects
 * are not followed: the 3xx itself proves the server works. TCP: the port accepts a connection.
 */
export const defaultChecker: ServiceChecker = (target) => {
  const url = new URL(target.url);
  const started = performance.now();
  const elapsed = () => Math.round(performance.now() - started);

  if (url.protocol === 'tcp:') {
    return new Promise((resolve) => {
      const socket = net.connect({
        host: url.hostname.replace(/^\[|\]$/g, ''),
        port: Number(url.port),
      });
      socket.setTimeout(CHECK_TIMEOUT_MS);
      socket.once('connect', () => {
        socket.destroy();
        resolve({ ok: true, latencyMs: elapsed(), error: null });
      });
      socket.once('timeout', () => {
        socket.destroy();
        resolve({
          ok: false,
          latencyMs: null,
          error: `Timeout dopo ${String(CHECK_TIMEOUT_MS / 1000)} s`,
        });
      });
      socket.once('error', (error: NodeJS.ErrnoException) => {
        resolve({ ok: false, latencyMs: null, error: describeNetworkError(error) });
      });
    });
  }

  return new Promise((resolve) => {
    const client = url.protocol === 'https:' ? https : http;
    const request = client.request(
      url,
      {
        method: 'GET',
        timeout: CHECK_TIMEOUT_MS,
        headers: { 'User-Agent': 'QuartierGenerale/1.0 (homelab check)', Accept: '*/*' },
        ...(url.protocol === 'https:' ? { rejectUnauthorized: !target.skipTlsVerify } : {}),
      },
      (response) => {
        const status = response.statusCode ?? 0;
        // Only the status line matters: drop the body.
        response.destroy();
        resolve(
          status < 500
            ? { ok: true, latencyMs: elapsed(), error: null }
            : { ok: false, latencyMs: elapsed(), error: `HTTP ${String(status)}` },
        );
      },
    );
    request.once('timeout', () => {
      request.destroy();
      resolve({
        ok: false,
        latencyMs: null,
        error: `Timeout dopo ${String(CHECK_TIMEOUT_MS / 1000)} s`,
      });
    });
    request.once('error', (error: NodeJS.ErrnoException) => {
      resolve({ ok: false, latencyMs: null, error: describeNetworkError(error) });
    });
    request.end();
  });
};
