import { describe, expect, it } from 'vitest';
import { apiErrorSchema, healthSchema, systemStatusSchema } from '../index';

const validStatus = {
  app: {
    name: 'QG · Quartier Generale',
    version: '0.1.0',
    environment: 'production',
    nodeVersion: 'v26.14.0',
    startedAt: '2026-12-01T10:00:00.000Z',
    uptimeSeconds: 42,
  },
  database: {
    ok: true,
    sqliteVersion: '3.51.0',
    journalMode: 'wal',
    sizeBytes: 4096,
    migrations: { applied: 1, latest: '0000_init' },
  },
  time: { now: '2026-12-01T10:00:42.000Z', timezone: 'Europe/Rome' },
};

describe('healthSchema', () => {
  it('accepts only status "ok"', () => {
    expect(healthSchema.safeParse({ status: 'ok' }).success).toBe(true);
    expect(healthSchema.safeParse({ status: 'degraded' }).success).toBe(false);
  });
});

describe('systemStatusSchema', () => {
  it('accepts a complete status', () => {
    expect(systemStatusSchema.parse(validStatus)).toEqual(validStatus);
  });

  it('accepts a database without migrations yet', () => {
    const status = {
      ...validStatus,
      database: { ...validStatus.database, migrations: { applied: 0, latest: null } },
    };
    expect(systemStatusSchema.safeParse(status).success).toBe(true);
  });

  it('rejects an unknown environment and a negative uptime', () => {
    expect(
      systemStatusSchema.safeParse({
        ...validStatus,
        app: { ...validStatus.app, environment: 'staging' },
      }).success,
    ).toBe(false);
    expect(
      systemStatusSchema.safeParse({
        ...validStatus,
        app: { ...validStatus.app, uptimeSeconds: -1 },
      }).success,
    ).toBe(false);
  });

  it('rejects timestamps that are not ISO 8601', () => {
    expect(
      systemStatusSchema.safeParse({
        ...validStatus,
        time: { ...validStatus.time, now: '01/12/2026' },
      }).success,
    ).toBe(false);
  });
});

describe('apiErrorSchema', () => {
  it('accepts an error with field issues', () => {
    const body = {
      error: {
        code: 'VALIDATION_FAILED',
        message: 'Alcuni campi non sono validi.',
        issues: [{ path: 'title', message: 'Troppo lungo' }],
      },
    };
    expect(apiErrorSchema.parse(body)).toEqual(body);
  });

  it('rejects unknown error codes', () => {
    expect(apiErrorSchema.safeParse({ error: { code: 'OOPS', message: 'x' } }).success).toBe(false);
  });
});
