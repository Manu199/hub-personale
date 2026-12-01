import type { FastifyError, FastifyInstance, FastifyReply } from 'fastify';
import { hasZodFastifySchemaValidationErrors } from 'fastify-type-provider-zod';
import type { ApiErrorBody, ErrorCode, FieldIssue } from '@qg/shared';
import { AppError, DEFAULT_MESSAGES, codeForStatus } from '../lib/errors';

export interface ErrorExtras {
  issues?: FieldIssue[];
  retryAfterSeconds?: number;
}

export function sendError(
  reply: FastifyReply,
  statusCode: number,
  code: ErrorCode,
  message: string = DEFAULT_MESSAGES[code],
  extras: ErrorExtras = {},
): FastifyReply {
  const body: ApiErrorBody = { error: { code, message, ...extras } };
  if (extras.retryAfterSeconds !== undefined) {
    void reply.header('Retry-After', String(extras.retryAfterSeconds));
  }
  return reply.code(statusCode).type('application/json; charset=utf-8').send(body);
}

/**
 * Uniform error responses: every failure becomes `{ error: { code, message, issues? } }`.
 * Details of unexpected errors are logged, never sent to the client.
 */
export function registerErrorHandling(app: FastifyInstance): void {
  app.setErrorHandler((error: FastifyError, request, reply) => {
    if (error instanceof AppError) {
      return sendError(
        reply,
        error.statusCode,
        error.code,
        error.message,
        error.retryAfterSeconds === undefined ? {} : { retryAfterSeconds: error.retryAfterSeconds },
      );
    }

    if (hasZodFastifySchemaValidationErrors(error)) {
      const issues: FieldIssue[] = error.validation.map((issue) => ({
        path: issue.instancePath.replace(/^\//, '').replaceAll('/', '.'),
        message: issue.message ?? DEFAULT_MESSAGES.VALIDATION_FAILED,
      }));
      return sendError(reply, 400, 'VALIDATION_FAILED', undefined, { issues });
    }

    const statusCode = error.statusCode ?? 500;
    if (statusCode >= 500) {
      request.log.error({ err: error }, 'unhandled error');
      return sendError(reply, statusCode, codeForStatus(statusCode));
    }

    // 4xx raised by Fastify itself or a plugin (malformed JSON, body too large, 429…).
    request.log.info({ err: error, statusCode }, 'client error');
    return sendError(reply, statusCode, codeForStatus(statusCode));
  });
}
