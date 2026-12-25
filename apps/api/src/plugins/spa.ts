import fs from 'node:fs';
import path from 'node:path';
import fastifyStatic from '@fastify/static';
import type { FastifyInstance } from 'fastify';
import { isApiRequest } from '../lib/request-path';
import { sendError } from './errors';

/** Files that must always be revalidated: they reference the hashed assets of the current build. */
const NO_CACHE_FILES = new Set(['index.html', 'sw.js', 'manifest.webmanifest', 'registerSW.js']);

/**
 * Serves the built SPA and falls back to index.html for client-side routes (e.g. /diario/123).
 * `/api/*` never falls back: an unknown API route is a JSON 404, not an HTML page.
 */
export async function registerSpa(app: FastifyInstance, webDistDir: string | null) {
  const spaRoot =
    webDistDir !== null && fs.existsSync(path.join(webDistDir, 'index.html')) ? webDistDir : null;
  const hasSpa = spaRoot !== null;

  if (spaRoot !== null) {
    await app.register(fastifyStatic, {
      root: spaRoot,
      wildcard: false,
      index: false,
      // The .br and .gz copies written by the web build: nothing to compress at every request.
      preCompressed: true,
      // Hashed file names change on every build, so they can be cached forever.
      // @fastify/static >= 11 passes the Fastify reply (not the raw response).
      setHeaders(reply, filePath) {
        const name = path.basename(filePath);
        const relative = path.relative(spaRoot, filePath);
        if (NO_CACHE_FILES.has(name)) {
          reply.header('Cache-Control', 'no-cache');
        } else if (relative.startsWith(`assets${path.sep}`)) {
          reply.header('Cache-Control', 'public, max-age=31536000, immutable');
        } else {
          reply.header('Cache-Control', 'public, max-age=3600');
        }
      },
    });
  } else if (webDistDir !== null) {
    app.log.warn({ webDistDir }, 'WEB_DIST_DIR has no index.html: the SPA will not be served');
  }

  app.setNotFoundHandler((request, reply) => {
    const isApi = isApiRequest(request);
    const wantsPage =
      (request.method === 'GET' || request.method === 'HEAD') &&
      !isApi &&
      // A missing /assets/x.js must stay a 404, or the browser would parse HTML as JavaScript. Page
      // addresses can contain a dot too (/mercati/ENI.MI): the Accept header tells them apart.
      (path.extname(request.url.split('?')[0] ?? '') === '' ||
        (!request.url.startsWith('/assets/') &&
          (request.headers.accept ?? '').includes('text/html')));

    if (hasSpa && wantsPage) {
      return reply.header('Cache-Control', 'no-cache').sendFile('index.html');
    }
    return sendError(reply, 404, 'NOT_FOUND');
  });
}
