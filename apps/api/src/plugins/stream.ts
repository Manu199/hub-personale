import type { FastifyInstance } from 'fastify';
import type { Quote } from '@qg/shared';
import type { MarketService } from '../modules/market/service';

const HEARTBEAT_MS = 25_000;
/**
 * A stream is closed after this long: the browser reconnects at once, and the reconnection
 * goes through the session check again (a revoked session stops receiving data).
 */
const MAX_LIFETIME_MS = 15 * 60_000;

/**
 * GET /api/stream — one Server-Sent Events connection per tab carrying every live update
 * (prices now; other modules add their events here). HTTP/1.1 browsers allow only six
 * connections per site, so modules must not open streams of their own.
 *
 * Behind Nginx Proxy Manager the X-Accel-Buffering header disables buffering for this answer.
 */
export function registerStream(app: FastifyInstance, market: MarketService): void {
  app.get('/api/stream', async (request, reply) => {
    reply.hijack();
    const raw = reply.raw;
    raw.writeHead(200, {
      'Content-Type': 'text/event-stream; charset=utf-8',
      'Cache-Control': 'no-store',
      Connection: 'keep-alive',
      'X-Accel-Buffering': 'no',
      'X-Content-Type-Options': 'nosniff',
    });
    const send = (event: string, data: unknown) => {
      raw.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
    };
    // Reconnect quickly after the planned close or a network hiccup.
    raw.write('retry: 3000\n\n');
    send('quotes', { quotes: market.allQuotes() });

    const onQuotes = (quotes: Quote[]) => send('quotes', { quotes });
    market.events.on('quotes', onQuotes);
    // While a page is open, delayed prices are fetched more often.
    const release = market.watch();
    const heartbeat = setInterval(() => raw.write(': ping\n\n'), HEARTBEAT_MS);
    const lifetime = setTimeout(() => raw.end(), MAX_LIFETIME_MS);
    const cleanup = () => {
      clearInterval(heartbeat);
      clearTimeout(lifetime);
      market.events.off('quotes', onQuotes);
      release();
    };
    request.raw.on('close', cleanup);
    raw.on('close', cleanup);
  });
}
