import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { z } from 'zod';
import {
  bookmarkInputSchema,
  bookmarkListQuerySchema,
  bookmarkListSchema,
  bookmarkOrderSchema,
  bookmarkSchema,
  bookmarkUpdateSchema,
} from '@qg/shared';
import type { BookmarkService } from './service';

const ok = z.object({ ok: z.literal(true) });
const idParams = z.object({ id: z.coerce.number().int().positive() });

export const bookmarkRoutes: FastifyPluginAsyncZod<{ bookmarks: BookmarkService }> = async (
  app,
  { bookmarks },
) => {
  app.get(
    '/',
    { schema: { querystring: bookmarkListQuerySchema, response: { 200: bookmarkListSchema } } },
    async (request) => bookmarks.list(request.query),
  );

  app.post(
    '/',
    { schema: { body: bookmarkInputSchema, response: { 201: bookmarkSchema } } },
    async (request, reply) => reply.code(201).send(await bookmarks.create(request.body)),
  );

  app.put(
    '/order',
    { schema: { body: bookmarkOrderSchema, response: { 200: ok } } },
    async (request) => {
      bookmarks.reorder(request.body.ids);
      return { ok: true as const };
    },
  );

  app.put(
    '/:id',
    { schema: { params: idParams, body: bookmarkUpdateSchema, response: { 200: bookmarkSchema } } },
    async (request) => bookmarks.update(request.params.id, request.body),
  );

  app.post(
    '/:id/refresh',
    { schema: { params: idParams, response: { 200: bookmarkSchema } } },
    async (request) => bookmarks.refresh(request.params.id),
  );

  app.delete('/:id', { schema: { params: idParams, response: { 200: ok } } }, async (request) => {
    bookmarks.delete(request.params.id);
    return { ok: true as const };
  });

  app.get(
    '/:id/image',
    { schema: { params: idParams }, compress: false },
    async (request, reply) => {
      const image = bookmarks.image(request.params.id);
      // Saved from a foreign site: never let the browser treat it as anything but an image.
      return reply
        .header('Content-Type', image.type)
        .header('X-Content-Type-Options', 'nosniff')
        .header('Content-Security-Policy', "default-src 'none'; sandbox")
        .send(image.data);
    },
  );
};
