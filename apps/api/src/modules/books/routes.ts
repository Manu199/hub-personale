import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { z } from 'zod';
import {
  bookBookmarkInputSchema,
  bookBookmarksSchema,
  bookDetailSchema,
  bookLinkInputSchema,
  bookLinkSchema,
  bookListSchema,
  bookProgressSchema,
  currentBookSchema,
} from '@qg/shared';
import type { BookService } from './service';

const ok = z.object({ ok: z.literal(true) });
const id = z.coerce.number().int().positive();

/** «Libri»: the PDF itself is read through `/api/drive/file` (byte ranges). */
export const bookRoutes: FastifyPluginAsyncZod<{ books: BookService }> = async (app, { books }) => {
  app.get('/', { schema: { response: { 200: bookListSchema } } }, async () => ({
    books: await books.list(),
  }));

  app.get('/current', { schema: { response: { 200: currentBookSchema } } }, async () => ({
    book: await books.current(),
  }));

  app.delete('/current', { schema: { response: { 200: ok } } }, () => {
    books.hideCurrent();
    return { ok: true as const };
  });

  app.post(
    '/link',
    {
      config: { rateLimit: { max: 10, timeWindow: '1 minute' } },
      schema: { body: bookLinkInputSchema, response: { 201: bookLinkSchema } },
    },
    async (request, reply) =>
      reply.code(201).send({ title: await books.addFromLink(request.body.url) }),
  );

  app.get(
    '/:id',
    { schema: { params: z.object({ id }), response: { 200: bookDetailSchema } } },
    async (request) => books.detail(request.params.id),
  );

  app.put(
    '/:id/progress',
    { schema: { params: z.object({ id }), body: bookProgressSchema, response: { 200: ok } } },
    async (request) => {
      books.saveProgress(request.params.id, request.body);
      return { ok: true as const };
    },
  );

  app.post(
    '/:id/bookmarks',
    {
      schema: {
        params: z.object({ id }),
        body: bookBookmarkInputSchema,
        response: { 201: bookBookmarksSchema },
      },
    },
    async (request, reply) =>
      reply.code(201).send({ bookmarks: books.addBookmark(request.params.id, request.body) }),
  );

  app.delete(
    '/:id/bookmarks/:bookmarkId',
    {
      schema: {
        params: z.object({ id, bookmarkId: id }),
        response: { 200: bookBookmarksSchema },
      },
    },
    async (request) => ({
      bookmarks: books.deleteBookmark(request.params.id, request.params.bookmarkId),
    }),
  );
};
