import type { SchoolSourceConfig } from '../../config/env';
import { HttpAgendaSource } from './http-source';
import { FileAgendaSource, type SchoolAgendaSource } from './source';

/** The agenda source configured in .env (SOGI_SOURCE), or null when the register is not set. */
export function createSchoolSource(
  config: SchoolSourceConfig | null,
  fetchFn: typeof fetch,
): SchoolAgendaSource | null {
  if (!config) return null;
  return config.source === 'file'
    ? new FileAgendaSource(config.file)
    : new HttpAgendaSource(config, fetchFn);
}
