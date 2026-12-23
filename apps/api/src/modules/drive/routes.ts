import { Readable } from 'node:stream';
import type { ReadableStream as WebReadableStream } from 'node:stream/web';
import type { FastifyReply } from 'fastify';
import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { z } from 'zod';
import {
  attachmentListSchema,
  createFolderSchema,
  driveEntrySchema,
  driveListSchema,
  drivePathQuerySchema,
  drivePathSchema,
  driveStatusSchema,
  moveSchema,
  quickFoldersInputSchema,
  quickFoldersSchema,
  shareInputSchema,
  shareListSchema,
  shareSchema,
  uploadChunkParamsSchema,
  uploadCreateSchema,
  uploadSchema,
} from '@qg/shared';
import { AppError } from '../../lib/errors';
import { requireSession } from '../../plugins/auth-guard';
import type { EntryService } from '../diary/entries';
import type { AttachmentService } from './attachments';
import { canShowInline, type DriveService } from './service';
import type { UploadService } from './uploads';

const ok = z.object({ ok: z.literal(true) });

/** RFC 6266 / 5987: an ASCII fallback plus the exact UTF-8 name. */
export function contentDisposition(kind: 'inline' | 'attachment', name: string): string {
  const fallback = name.replace(/[^\x20-\x7e]|["\\]/g, '_');
  return `${kind}; filename="${fallback}"; filename*=UTF-8''${encodeURIComponent(name)}`;
}

/**
 * Sends a file from Nextcloud. Only a few harmless types are ever shown inline, and never with
 * the power to run scripts on this site: an HTML or SVG file someone put in the Drive must not
 * become an attack on the session.
 */
function sendFile(
  reply: FastifyReply,
  file: {
    stream: Readable;
    name: string;
    mime: string;
    status: number;
    headers: Record<string, string>;
  },
  wantInline: boolean,
) {
  const inline = wantInline && canShowInline(file.mime);
  void reply
    .code(file.status)
    .headers(file.headers)
    .header(
      'Content-Type',
      inline || file.mime === 'application/pdf' ? file.mime : 'application/octet-stream',
    )
    .header('Content-Disposition', contentDisposition(inline ? 'inline' : 'attachment', file.name));
  // PDF viewers refuse to run under a sandbox CSP; PDFs are not HTML anyway.
  if (file.mime !== 'application/pdf') {
    void reply.header(
      'Content-Security-Policy',
      "sandbox; default-src 'none'; img-src 'self' data:; media-src 'self'; style-src 'unsafe-inline'",
    );
  }
  return reply.send(file.stream);
}

export const driveRoutes: FastifyPluginAsyncZod<{
  drive: DriveService;
  uploads: UploadService;
  entries: EntryService;
}> = async (app, { drive, uploads, entries }) => {
  // Chunks are streamed to Nextcloud as they arrive: never parsed or buffered here.
  app.addContentTypeParser('application/octet-stream', (_request, payload, done) => {
    done(null, payload);
  });

  app.get('/status', { schema: { response: { 200: driveStatusSchema } } }, async () =>
    drive.status(),
  );

  app.get(
    '/list',
    { schema: { querystring: drivePathQuerySchema, response: { 200: driveListSchema } } },
    async (request) => drive.list(request.query.path),
  );

  app.post(
    '/folders',
    { schema: { body: createFolderSchema, response: { 201: driveEntrySchema } } },
    async (request, reply) =>
      reply.code(201).send(await drive.createFolder(request.body.parent, request.body.name)),
  );

  app.post(
    '/move',
    { schema: { body: moveSchema, response: { 200: driveEntrySchema } } },
    async (request) => drive.move(request.body.from, request.body.toFolder, request.body.name),
  );

  app.delete(
    '/item',
    { schema: { querystring: z.object({ path: drivePathSchema }), response: { 200: ok } } },
    async (request) => {
      await drive.remove(request.query.path);
      return { ok: true as const };
    },
  );

  app.get(
    '/file',
    {
      // Files are streamed as they are (already compressed, or a byte range of them).
      compress: false,
      schema: {
        querystring: z.object({ path: drivePathSchema, inline: z.enum(['0', '1']).default('0') }),
      },
    },
    async (request, reply) => {
      const entry = await drive.file(request.query.path, request.headers.range !== undefined);
      if (entry?.kind !== 'file')
        throw new AppError(404, 'NOT_FOUND', 'File non trovato su Nextcloud.');
      const response = await drive.client.download(entry.path, request.headers.range);
      if (!response.body)
        throw new AppError(502, 'SERVICE_UNAVAILABLE', 'Nextcloud non ha restituito il file.');
      const headers: Record<string, string> = {};
      for (const name of ['Content-Length', 'Content-Range', 'Accept-Ranges', 'Last-Modified']) {
        const value = response.headers.get(name);
        if (value) headers[name] = value;
      }
      return sendFile(
        reply,
        {
          stream: Readable.fromWeb(response.body as WebReadableStream<Uint8Array>),
          name: entry.name,
          mime: entry.mime,
          status: response.status,
          headers,
        },
        request.query.inline === '1',
      );
    },
  );

  app.get(
    '/preview',
    {
      compress: false,
      schema: {
        querystring: z.object({
          path: drivePathSchema,
          size: z.coerce.number().int().min(32).max(1024).default(256),
        }),
      },
    },
    async (request, reply) => {
      const entry = await drive.client.stat(request.query.path);
      if (entry?.fileId === null || entry?.fileId === undefined || !entry.hasPreview)
        throw new AppError(404, 'NOT_FOUND', 'Anteprima non disponibile.');
      const response = await drive.client.preview(entry.fileId, request.query.size);
      if (!response?.body) throw new AppError(404, 'NOT_FOUND', 'Anteprima non disponibile.');
      const type = response.headers.get('Content-Type') ?? 'image/png';
      if (!/^image\/(png|jpeg|webp)$/.test(type))
        throw new AppError(404, 'NOT_FOUND', 'Anteprima non disponibile.');
      return reply
        .header('Content-Type', type)
        .header('Cache-Control', 'private, max-age=300')
        .send(Readable.fromWeb(response.body as WebReadableStream<Uint8Array>));
    },
  );

  // --- Public links -------------------------------------------------------------------------

  app.get(
    '/shares',
    {
      schema: {
        querystring: z.object({ path: drivePathSchema }),
        response: { 200: shareListSchema },
      },
    },
    async (request) => ({ shares: await drive.shares(request.query.path) }),
  );

  app.post(
    '/shares',
    { schema: { body: shareInputSchema, response: { 201: shareSchema } } },
    async (request, reply) => reply.code(201).send(await drive.share(request.body)),
  );

  app.delete(
    '/shares/:id',
    { schema: { params: z.object({ id: z.string().regex(/^\d{1,12}$/) }), response: { 200: ok } } },
    async (request) => {
      await drive.unshare(request.params.id);
      return { ok: true as const };
    },
  );

  // --- Quick folders ------------------------------------------------------------------------

  app.get('/quick-folders', { schema: { response: { 200: quickFoldersSchema } } }, async () => ({
    folders: drive.quickFolders(),
  }));

  app.put(
    '/quick-folders',
    { schema: { body: quickFoldersInputSchema, response: { 200: quickFoldersSchema } } },
    async (request) => ({ folders: drive.setQuickFolders(request.body.folders) }),
  );

  // --- Chunked uploads ----------------------------------------------------------------------

  app.post(
    '/uploads',
    { schema: { body: uploadCreateSchema, response: { 201: uploadSchema } } },
    async (request, reply) => {
      let entry: { id: number; uid: string; private: boolean } | null = null;
      if (request.body.entryUid) {
        const row = entries.findRow(request.body.entryUid);
        if (row?.deleted_at !== null) throw new AppError(404, 'NOT_FOUND', 'Voce non trovata.');
        entry = { id: row.id, uid: row.uid, private: row.is_private === 1 };
      }
      return reply
        .code(201)
        .send(await uploads.create(request.body, entry, requireSession(request).id));
    },
  );

  app.get(
    '/uploads/:id',
    { schema: { params: z.object({ id: z.uuid() }), response: { 200: uploadSchema } } },
    async (request) => uploads.get(request.params.id),
  );

  app.put(
    '/uploads/:id/chunks/:n',
    { schema: { params: uploadChunkParamsSchema, response: { 200: uploadSchema } } },
    async (request) => {
      const length = Number(request.headers['content-length']);
      if (!Number.isInteger(length) || length < 0) {
        throw new AppError(411, 'BAD_REQUEST', 'Lunghezza del pezzo mancante.');
      }
      if (!(request.body instanceof Readable)) {
        throw new AppError(415, 'BAD_REQUEST', 'Invia il pezzo come application/octet-stream.');
      }
      return uploads.putChunk(
        request.params.id,
        request.params.n,
        request.body,
        length,
        requireSession(request).id,
      );
    },
  );

  app.post(
    '/uploads/:id/complete',
    { schema: { params: z.object({ id: z.uuid() }), response: { 200: uploadSchema } } },
    async (request) => uploads.complete(request.params.id, requireSession(request).id),
  );

  app.delete(
    '/uploads/:id',
    { schema: { params: z.object({ id: z.uuid() }), response: { 200: ok } } },
    async (request) => {
      await uploads.abort(request.params.id);
      return { ok: true as const };
    },
  );
};

/** Diary attachments: listed per entry, downloaded and deleted by id. */
export const attachmentRoutes: FastifyPluginAsyncZod<{
  attachments: AttachmentService;
  entries: EntryService;
}> = async (app, { attachments, entries }) => {
  // Attachment rows are deleted with their entry: an existing row has an existing entry (also
  // in the trash, where its attachments stay reachable until the entry is purged).
  app.get(
    '/entries/:uid/attachments',
    { schema: { params: z.object({ uid: z.uuid() }), response: { 200: attachmentListSchema } } },
    async (request) => {
      const row = entries.findRow(request.params.uid);
      if (!row) throw new AppError(404, 'NOT_FOUND', 'Voce non trovata.');
      return { attachments: attachments.list(row.id, requireSession(request).id) };
    },
  );

  app.get(
    '/attachments/:id',
    {
      compress: false,
      schema: {
        params: z.object({ id: z.coerce.number().int().positive() }),
        querystring: z.object({ inline: z.enum(['0', '1']).default('0') }),
      },
    },
    async (request, reply) => {
      const file = await attachments.open(
        request.params.id,
        requireSession(request).id,
        request.headers.range,
      );
      return sendFile(reply, file, request.query.inline === '1');
    },
  );

  app.delete(
    '/attachments/:id',
    {
      compress: false,
      schema: {
        params: z.object({ id: z.coerce.number().int().positive() }),
        response: { 200: ok },
      },
    },
    async (request) => {
      await attachments.delete(request.params.id);
      return { ok: true as const };
    },
  );
};
