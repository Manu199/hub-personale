import { Readable } from 'node:stream';
import type { ReadableStream as WebReadableStream } from 'node:stream/web';
import type { FastifyReply } from 'fastify';
import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { z } from 'zod';
import {
  albumSchema,
  artistSchema,
  musicArtistsSchema,
  musicHomeSchema,
  musicIdSchema,
  musicQualitySchema,
  musicSearchQuerySchema,
  musicSearchSchema,
  musicStatusSchema,
  playlistSchema,
  scrobbleSchema,
} from '@qg/shared';
import { AppError } from '../../lib/errors';
import type { MusicService } from './service';

const idParams = z.object({ id: musicIdSchema });
const ok = z.object({ ok: z.literal(true) });

/** Audio and images are passed on as they are; nothing else may come through these routes. */
const AUDIO_TYPE = /^(audio\/[\w.+-]+|application\/ogg)$/i;
const IMAGE_TYPE = /^image\/(png|jpeg|gif|webp)$/i;

/** Aborts the request to Navidrome when the browser goes away (skip, pause, page closed). */
function abortOnClose(reply: FastifyReply): AbortSignal {
  const controller = new AbortController();
  reply.raw.once('close', () => controller.abort());
  return controller.signal;
}

function passOn(
  reply: FastifyReply,
  response: Response,
  type: string,
  headerNames: readonly string[],
) {
  const body = response.body;
  if (!body) throw new AppError(502, 'MUSIC_OFFLINE', 'Navidrome non ha restituito il file.');
  void reply.code(response.status).header('Content-Type', type);
  for (const name of headerNames) {
    const value = response.headers.get(name);
    if (value) void reply.header(name, value);
  }
  // Never interpreted as a page, whatever is inside.
  void reply.header('Content-Security-Policy', "sandbox; default-src 'none'");
  return reply.send(Readable.fromWeb(body as WebReadableStream<Uint8Array>));
}

export const musicRoutes: FastifyPluginAsyncZod<{ music: MusicService }> = async (
  app,
  { music },
) => {
  app.get('/status', { schema: { response: { 200: musicStatusSchema } } }, () => ({
    configured: music.configured,
  }));

  app.get('/home', { schema: { response: { 200: musicHomeSchema } } }, () => music.home());

  app.get('/artists', { schema: { response: { 200: musicArtistsSchema } } }, async () => ({
    artists: await music.artists(),
  }));

  app.get(
    '/artists/:id',
    { schema: { params: idParams, response: { 200: artistSchema } } },
    (request) => music.artist(request.params.id),
  );

  app.get(
    '/albums/:id',
    { schema: { params: idParams, response: { 200: albumSchema } } },
    (request) => music.album(request.params.id),
  );

  app.get(
    '/playlists/:id',
    { schema: { params: idParams, response: { 200: playlistSchema } } },
    (request) => music.playlist(request.params.id),
  );

  app.get(
    '/search',
    { schema: { querystring: musicSearchQuerySchema, response: { 200: musicSearchSchema } } },
    (request) => music.search(request.query.q),
  );

  app.get(
    '/cover/:id',
    {
      compress: false,
      schema: {
        params: idParams,
        querystring: z.object({ size: z.coerce.number().int().min(32).max(1200).default(300) }),
      },
    },
    async (request, reply) => {
      const response = await music.cover(
        request.params.id,
        request.query.size,
        abortOnClose(reply),
      );
      const type = response.headers.get('Content-Type') ?? '';
      if (!IMAGE_TYPE.test(type)) {
        await response.body?.cancel();
        throw new AppError(404, 'NOT_FOUND', 'Copertina non disponibile.');
      }
      return passOn(reply, response, type, ['Content-Length']);
    },
  );

  app.get(
    '/stream/:id',
    {
      // Audio is already compressed, and byte ranges must reach the browser untouched.
      compress: false,
      schema: {
        params: idParams,
        querystring: z.object({
          quality: musicQualitySchema.default('original'),
          offset: z.coerce.number().int().min(0).max(86_400).default(0),
        }),
      },
    },
    async (request, reply) => {
      const response = await music.stream({
        id: request.params.id,
        quality: request.query.quality,
        offsetS: request.query.offset,
        range: request.headers.range,
        signal: abortOnClose(reply),
      });
      const type = (response.headers.get('Content-Type') ?? '').split(';')[0]?.trim() ?? '';
      if (!AUDIO_TYPE.test(type)) {
        await response.body?.cancel();
        throw new AppError(502, 'MUSIC_OFFLINE', 'Navidrome non ha restituito un file audio.');
      }
      return passOn(reply, response, type, ['Content-Length', 'Content-Range', 'Accept-Ranges']);
    },
  );

  app.post(
    '/scrobble/:id',
    { schema: { params: idParams, body: scrobbleSchema, response: { 200: ok } } },
    async (request) => {
      await music.scrobble(request.params.id, request.body.submission);
      return { ok: true as const };
    },
  );
};
