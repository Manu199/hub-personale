import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { z } from 'zod';
import {
  calendarInputSchema,
  calendarListSchema,
  calendarOrderSchema,
  calendarSchema,
  calendarTrashSchema,
  eventDeleteQuerySchema,
  eventDetailSchema,
  eventInputSchema,
  eventUpdateSchema,
  icsFeedCreatedSchema,
  icsFeedInputSchema,
  icsFeedListSchema,
  icsFeedSchema,
  occurrenceListSchema,
  occurrenceQuerySchema,
  timetableInputSchema,
  timetableResponseSchema,
} from '@qg/shared';
import type { TaskService } from '../tasks/service';
import type { CalendarService } from './calendars';
import type { EventService } from './events';
import type { IcsFeedService } from './feeds';
import type { TimetableService } from './timetable';

export interface CalendarRoutesOptions {
  calendars: CalendarService;
  events: EventService;
  tasks: TaskService;
  feeds: IcsFeedService;
  timetable: TimetableService;
}

const ok = z.object({ ok: z.literal(true) });
const uidParams = z.object({ uid: z.uuid() });
const idParams = z.object({ id: z.coerce.number().int().positive() });

export const calendarRoutes: FastifyPluginAsyncZod<CalendarRoutesOptions> = async (
  app,
  { calendars, events, tasks, feeds, timetable },
) => {
  // --- School timetable ---------------------------------------------------------------------

  app.get('/timetable', { schema: { response: { 200: timetableResponseSchema } } }, async () => ({
    timetable: timetable.get(),
  }));
  app.put(
    '/timetable',
    { schema: { body: timetableInputSchema, response: { 200: timetableResponseSchema } } },
    async (request) => ({ timetable: timetable.save(request.body) }),
  );
  app.delete('/timetable', { schema: { response: { 200: ok } } }, async () => {
    timetable.remove();
    return { ok: true as const };
  });

  // --- Calendars ----------------------------------------------------------------------------

  app.get('/calendars', { schema: { response: { 200: calendarListSchema } } }, async () => ({
    calendars: calendars.list(),
  }));

  app.post(
    '/calendars',
    { schema: { body: calendarInputSchema, response: { 201: calendarSchema } } },
    async (request, reply) => reply.code(201).send(calendars.create(request.body)),
  );

  app.put(
    '/calendars/:id',
    { schema: { params: idParams, body: calendarInputSchema, response: { 200: calendarSchema } } },
    async (request) => calendars.update(request.params.id, request.body),
  );

  app.put(
    '/calendars-order',
    { schema: { body: calendarOrderSchema, response: { 200: calendarListSchema } } },
    async (request) => ({ calendars: calendars.reorder(request.body.ids) }),
  );

  app.delete(
    '/calendars/:id',
    {
      schema: {
        params: idParams,
        querystring: z.object({ moveTo: z.coerce.number().int().positive().optional() }),
        response: { 200: ok },
      },
    },
    async (request) => {
      calendars.delete(request.params.id, request.query.moveTo);
      return { ok: true as const };
    },
  );

  // --- Occurrences (events + dated to-do) ---------------------------------------------------

  app.get(
    '/occurrences',
    { schema: { querystring: occurrenceQuerySchema, response: { 200: occurrenceListSchema } } },
    async (request) => ({
      events: events.occurrences(request.query.from, request.query.to),
      tasks: tasks.occurrences(request.query.from, request.query.to),
    }),
  );

  // --- Events -------------------------------------------------------------------------------

  app.post(
    '/events',
    { schema: { body: eventInputSchema, response: { 201: eventDetailSchema } } },
    async (request, reply) => reply.code(201).send(events.create(request.body)),
  );

  app.get(
    '/events/:uid',
    {
      schema: {
        params: uidParams,
        querystring: z.object({ recurrenceId: z.string().max(40).optional() }),
        response: { 200: eventDetailSchema },
      },
    },
    async (request) => events.detail(request.params.uid, request.query.recurrenceId),
  );

  app.put(
    '/events/:uid',
    {
      schema: { params: uidParams, body: eventUpdateSchema, response: { 200: eventDetailSchema } },
    },
    async (request) => events.update(request.params.uid, request.body),
  );

  app.delete(
    '/events/:uid',
    { schema: { params: uidParams, querystring: eventDeleteQuerySchema, response: { 200: ok } } },
    async (request) => {
      events.delete(request.params.uid, request.query.scope, request.query.recurrenceId);
      return { ok: true as const };
    },
  );

  app.post(
    '/events/:uid/restore',
    { schema: { params: uidParams, response: { 200: ok } } },
    async (request) => {
      events.restore(request.params.uid);
      return { ok: true as const };
    },
  );

  // --- Trash (events and to-do) -------------------------------------------------------------

  app.get('/trash', { schema: { response: { 200: calendarTrashSchema } } }, async () => ({
    events: events.trash(),
    tasks: tasks.trash(),
  }));

  app.delete(
    '/trash/events/:uid',
    { schema: { params: uidParams, response: { 200: ok } } },
    async (request) => {
      events.purge(request.params.uid);
      return { ok: true as const };
    },
  );

  app.delete(
    '/trash',
    { schema: { response: { 200: z.object({ deleted: z.number().int() }) } } },
    async () => ({ deleted: events.emptyTrash() + tasks.emptyTrash() }),
  );

  // --- .ics feeds ---------------------------------------------------------------------------

  app.get('/feeds', { schema: { response: { 200: icsFeedListSchema } } }, async () => ({
    feeds: feeds.list(),
  }));

  app.post(
    '/feeds',
    { schema: { body: icsFeedInputSchema, response: { 201: icsFeedCreatedSchema } } },
    async (request, reply) => reply.code(201).send(feeds.create(request.body)),
  );

  app.put(
    '/feeds/:id',
    { schema: { params: idParams, body: icsFeedInputSchema, response: { 200: icsFeedSchema } } },
    async (request) => feeds.update(request.params.id, request.body),
  );

  app.post(
    '/feeds/:id/regenerate',
    { schema: { params: idParams, response: { 200: icsFeedCreatedSchema } } },
    async (request) => feeds.regenerate(request.params.id),
  );

  app.delete(
    '/feeds/:id',
    { schema: { params: idParams, response: { 200: ok } } },
    async (request) => {
      feeds.revoke(request.params.id);
      return { ok: true as const };
    },
  );
};

/**
 * The public feed: `/ics/<token>.ics`. Phone calendars cannot send headers or cookies, so the
 * token in the URL is the credential (256 random bits, stored hashed, revocable). Unknown tokens
 * get a plain 404, and the URL is masked in the logs.
 */
export const icsRoutes: FastifyPluginAsyncZod<{ feeds: IcsFeedService }> = async (
  app,
  { feeds },
) => {
  app.get(
    '/ics/:file',
    {
      config: { public: true, rateLimit: { max: 60, timeWindow: '1 minute' } },
      schema: { params: z.object({ file: z.string().max(100) }) },
    },
    async (request, reply) => {
      const token = request.params.file.replace(/\.ics$/, '');
      const body = feeds.render(token);
      if (body === null) {
        return reply.code(404).type('text/plain; charset=utf-8').send('Feed non trovato.');
      }
      return reply
        .header('Cache-Control', 'private, no-store')
        .header('Content-Disposition', 'inline; filename="qg.ics"')
        .type('text/calendar; charset=utf-8')
        .send(body);
    },
  );
};
