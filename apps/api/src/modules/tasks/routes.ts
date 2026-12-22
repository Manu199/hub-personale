import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { z } from 'zod';
import {
  taskCompleteSchema,
  taskInputSchema,
  taskListQuerySchema,
  taskListSchema,
  taskOrderSchema,
  taskProjectsSchema,
  taskSchema,
  taskUpdateSchema,
} from '@qg/shared';
import type { TaskService } from './service';

const ok = z.object({ ok: z.literal(true) });
const uidParams = z.object({ uid: z.uuid() });

export const taskRoutes: FastifyPluginAsyncZod<{ tasks: TaskService }> = async (app, { tasks }) => {
  app.get(
    '/',
    { schema: { querystring: taskListQuerySchema, response: { 200: taskListSchema } } },
    async (request) => ({ tasks: tasks.list(request.query) }),
  );

  app.get('/projects', { schema: { response: { 200: taskProjectsSchema } } }, async () => ({
    projects: tasks.projects(),
  }));

  /** Returns the top-level task (for a new subtask: its parent, with the new subtask in it). */
  app.post(
    '/',
    { schema: { body: taskInputSchema, response: { 201: taskSchema } } },
    async (request, reply) => reply.code(201).send(tasks.create(request.body)),
  );

  app.put(
    '/order',
    { schema: { body: taskOrderSchema, response: { 200: ok } } },
    async (request) => {
      tasks.reorder(request.body.uids);
      return { ok: true as const };
    },
  );

  app.get(
    '/:uid',
    { schema: { params: uidParams, response: { 200: taskSchema } } },
    async (request) => tasks.get(request.params.uid),
  );

  app.put(
    '/:uid',
    { schema: { params: uidParams, body: taskUpdateSchema, response: { 200: taskSchema } } },
    async (request) => tasks.update(request.params.uid, request.body),
  );

  app.put(
    '/:uid/completed',
    { schema: { params: uidParams, body: taskCompleteSchema, response: { 200: taskSchema } } },
    async (request) => tasks.setCompleted(request.params.uid, request.body.completed),
  );

  app.delete('/:uid', { schema: { params: uidParams, response: { 200: ok } } }, async (request) => {
    tasks.delete(request.params.uid);
    return { ok: true as const };
  });

  app.post(
    '/:uid/restore',
    { schema: { params: uidParams, response: { 200: ok } } },
    async (request) => {
      tasks.restore(request.params.uid);
      return { ok: true as const };
    },
  );

  app.delete(
    '/:uid/purge',
    { schema: { params: uidParams, response: { 200: ok } } },
    async (request) => {
      tasks.purge(request.params.uid);
      return { ok: true as const };
    },
  );
};
