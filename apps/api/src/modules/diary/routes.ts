import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { z } from 'zod';
import {
  categoryInputSchema,
  categoryListSchema,
  categoryOrderSchema,
  categorySchema,
  entryDetailSchema,
  entryInputSchema,
  entryListQuerySchema,
  entryPageSchema,
  entryUpdateSchema,
  exportQuerySchema,
  heatmapSchema,
  importReportSchema,
  savedFilterInputSchema,
  savedFilterListSchema,
  savedFilterSchema,
  tagListSchema,
  titleSuggestionsSchema,
  vaultChangePassphraseSchema,
  vaultRecoveryKeySchema,
  vaultSetupSchema,
  vaultStatusSchema,
  vaultUnlockSchema,
} from '@qg/shared';
import { AppError } from '../../lib/errors';
import { requireSession } from '../../plugins/auth-guard';
import type { CategoryService } from './categories';
import type { EntryService } from './entries';
import type { DiaryTransfer } from './transfer';
import type { VaultService } from './vault';

export interface DiaryRoutesOptions {
  categories: CategoryService;
  entries: EntryService;
  vault: VaultService;
  transfer: DiaryTransfer;
}

const ok = z.object({ ok: z.literal(true) });
const uidParams = z.object({ uid: z.uuid() });
const idParams = z.object({ id: z.coerce.number().int().positive() });
const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);

/** Diary archives can be big; everything else keeps the global 1 MB limit. */
const IMPORT_BODY_LIMIT = 50 * 1024 * 1024;

export const diaryRoutes: FastifyPluginAsyncZod<DiaryRoutesOptions> = async (app, options) => {
  const { categories, entries, vault, transfer } = options;

  app.addContentTypeParser(
    ['application/zip', 'application/octet-stream'],
    { parseAs: 'buffer', bodyLimit: IMPORT_BODY_LIMIT },
    (_request, body, done) => {
      done(null, body);
    },
  );

  // --- Categories ---------------------------------------------------------------------------

  app.get('/categories', { schema: { response: { 200: categoryListSchema } } }, async () => ({
    categories: categories.list(),
  }));

  app.post(
    '/categories',
    { schema: { body: categoryInputSchema, response: { 201: categorySchema } } },
    async (request, reply) => reply.code(201).send(categories.create(request.body)),
  );

  app.put(
    '/categories/:id',
    { schema: { params: idParams, body: categoryInputSchema, response: { 200: categorySchema } } },
    async (request) => categories.update(request.params.id, request.body),
  );

  app.put(
    '/categories-order',
    { schema: { body: categoryOrderSchema, response: { 200: categoryListSchema } } },
    async (request) => ({ categories: categories.reorder(request.body.ids) }),
  );

  app.delete(
    '/categories/:id',
    {
      schema: {
        params: idParams,
        querystring: z.object({ moveTo: z.coerce.number().int().positive().optional() }),
        response: { 200: ok },
      },
    },
    async (request) => {
      categories.delete(request.params.id, request.query.moveTo);
      return { ok: true as const };
    },
  );

  // --- Entries ------------------------------------------------------------------------------

  app.get(
    '/entries',
    { schema: { querystring: entryListQuerySchema, response: { 200: entryPageSchema } } },
    async (request) => entries.list(request.query, requireSession(request).id),
  );

  app.post(
    '/entries',
    { schema: { body: entryInputSchema, response: { 201: entryDetailSchema } } },
    async (request, reply) =>
      reply.code(201).send(entries.create(request.body, requireSession(request).id)),
  );

  app.get(
    '/entries/:uid',
    { schema: { params: uidParams, response: { 200: entryDetailSchema } } },
    async (request) => entries.get(request.params.uid, requireSession(request).id),
  );

  app.put(
    '/entries/:uid',
    {
      schema: { params: uidParams, body: entryUpdateSchema, response: { 200: entryDetailSchema } },
    },
    async (request) => entries.update(request.params.uid, request.body, requireSession(request).id),
  );

  /** Moves to the trash (restorable for 30 days). */
  app.delete(
    '/entries/:uid',
    { schema: { params: uidParams, response: { 200: ok } } },
    async (request) => {
      entries.moveToTrash(request.params.uid);
      return { ok: true as const };
    },
  );

  app.post(
    '/entries/:uid/restore',
    { schema: { params: uidParams, response: { 200: ok } } },
    async (request) => {
      entries.restore(request.params.uid);
      return { ok: true as const };
    },
  );

  app.delete(
    '/trash/:uid',
    { schema: { params: uidParams, response: { 200: ok } } },
    async (request) => {
      entries.purge(request.params.uid);
      return { ok: true as const };
    },
  );

  app.delete(
    '/trash',
    { schema: { response: { 200: z.object({ deleted: z.number().int() }) } } },
    async () => ({ deleted: entries.emptyTrash() }),
  );

  // --- Tags, titles, heatmap ----------------------------------------------------------------

  app.get('/tags', { schema: { response: { 200: tagListSchema } } }, async () => ({
    tags: entries.tags(),
  }));

  app.get(
    '/titles',
    {
      schema: {
        querystring: z.object({ q: z.string().max(200).default('') }),
        response: { 200: titleSuggestionsSchema },
      },
    },
    async (request) => ({ titles: entries.titles(request.query.q) }),
  );

  app.get(
    '/heatmap',
    {
      schema: {
        querystring: z.object({ from: isoDate, to: isoDate }),
        response: { 200: heatmapSchema },
      },
    },
    async (request) => entries.heatmap(request.query.from, request.query.to),
  );

  // --- Saved filters ------------------------------------------------------------------------

  app.get('/filters', { schema: { response: { 200: savedFilterListSchema } } }, async () => ({
    filters: entries.savedFilters(),
  }));

  app.post(
    '/filters',
    { schema: { body: savedFilterInputSchema, response: { 201: savedFilterSchema } } },
    async (request, reply) =>
      reply.code(201).send(entries.saveFilter(request.body.name, request.body.filter)),
  );

  app.delete(
    '/filters/:id',
    { schema: { params: idParams, response: { 200: ok } } },
    async (request) => {
      entries.deleteFilter(request.params.id);
      return { ok: true as const };
    },
  );

  // --- Vault (private entries) --------------------------------------------------------------

  app.get('/vault', { schema: { response: { 200: vaultStatusSchema } } }, async (request) =>
    vault.status(requireSession(request).id),
  );

  app.post(
    '/vault/setup',
    { schema: { body: vaultSetupSchema, response: { 200: vaultRecoveryKeySchema } } },
    async (request) => ({
      recoveryKey: await vault.setup(requireSession(request).id, request.body.passphrase),
    }),
  );

  app.post(
    '/vault/unlock',
    {
      config: { rateLimit: { max: 10, timeWindow: '1 minute' } },
      schema: { body: vaultUnlockSchema, response: { 200: vaultStatusSchema } },
    },
    async (request) => vault.unlock(requireSession(request).id, request.body),
  );

  app.post('/vault/lock', { schema: { response: { 200: vaultStatusSchema } } }, async (request) => {
    const { id } = requireSession(request);
    vault.lock(id);
    return vault.status(id);
  });

  app.post(
    '/vault/passphrase',
    { schema: { body: vaultChangePassphraseSchema, response: { 200: ok } } },
    async (request) => {
      await vault.changePassphrase(requireSession(request).id, request.body.newPassphrase);
      return { ok: true as const };
    },
  );

  app.post(
    '/vault/recovery-key',
    { schema: { response: { 200: vaultRecoveryKeySchema } } },
    async (request) => ({ recoveryKey: vault.newRecoveryKey(requireSession(request).id) }),
  );

  // --- Export / import ----------------------------------------------------------------------

  app.get('/export', { schema: { querystring: exportQuerySchema } }, async (request, reply) => {
    const { zip, filename } = transfer.export(
      request.query.privateEntries,
      requireSession(request).id,
    );
    return reply
      .type('application/zip')
      .header('Content-Disposition', `attachment; filename="${filename}"`)
      .send(Buffer.from(zip));
  });

  app.post(
    '/import',
    { bodyLimit: IMPORT_BODY_LIMIT, schema: { response: { 200: importReportSchema } } },
    async (request) => {
      const body = request.body;
      if (!Buffer.isBuffer(body)) {
        throw new AppError(415, 'BAD_REQUEST', 'Invia un file ZIP (application/zip).');
      }
      return transfer.import(body, requireSession(request).id);
    },
  );
};
