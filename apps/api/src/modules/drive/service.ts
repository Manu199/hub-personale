import type { FastifyBaseLogger } from 'fastify';
import {
  baseName,
  joinPath,
  quickFoldersInputSchema,
  type DriveEntry,
  type DriveList,
  type DriveStatus,
  type QuickFolder,
  type Share,
  type ShareInput,
} from '@qg/shared';
import type { DatabaseHandle } from '../../db/client';
import { AppError } from '../../lib/errors';
import type { NextcloudClient, OcsShare } from '../../integrations/nextcloud/client';
import { getSetting, setSetting } from '../settings/repo';

/** A book is read in many small ranges: Nextcloud is not asked again about the file each time. */
const KNOWN_FILE_MS = 2 * 60_000;
const MAX_KNOWN_FILES = 500;

const QUICK_FOLDERS_KEY = 'drive.quickFolders';
/** Nextcloud creates "Documents" and "Photos" for every user. */
const DEFAULT_QUICK_FOLDERS: QuickFolder[] = [
  { label: 'Scuola', path: '/Scuola' },
  { label: 'Documenti', path: '/Documents' },
  { label: 'Foto', path: '/Photos' },
  { label: 'Diario', path: '/QG/Diario' },
];
/** Where QG keeps its own files (diary attachments, backups): not deletable from the Drive. */
export const QG_ROOT = '/QG';

/** File types the browser may show inline. Anything else (HTML, SVG…) is always downloaded. */
const INLINE_TYPES = new Set([
  'image/png',
  'image/jpeg',
  'image/gif',
  'image/webp',
  'image/avif',
  'application/pdf',
  'text/plain',
  'video/mp4',
  'video/webm',
  'audio/mpeg',
  'audio/mp4',
  'audio/ogg',
  'audio/wav',
]);

export function canShowInline(mime: string): boolean {
  return INLINE_TYPES.has(mime.split(';')[0]?.trim().toLowerCase() ?? '');
}

function toShare(share: OcsShare): Share {
  return {
    id: String(share.id),
    url: share.url ?? '',
    expiresOn: share.expiration ? share.expiration.slice(0, 10) : null,
    hasPassword: Boolean(share.password ?? share.share_with),
  };
}

/** "relazione.pdf" → "relazione (1).pdf", "(2)"… until the name is free. */
export function nextFreeName(name: string, taken: (candidate: string) => boolean): string {
  if (!taken(name)) return name;
  const dot = name.lastIndexOf('.');
  const stem = dot > 0 ? name.slice(0, dot) : name;
  const extension = dot > 0 ? name.slice(dot) : '';
  for (let i = 1; i < 10_000; i += 1) {
    const candidate = `${stem} (${String(i)})${extension}`;
    if (!taken(candidate)) return candidate;
  }
  throw new AppError(409, 'CONFLICT', 'Troppi file con lo stesso nome in questa cartella.');
}

/** Browsing and managing the user's Nextcloud files. */
export class DriveService {
  /** Files seen a moment ago, by path. Their content always comes from Nextcloud. */
  private readonly known = new Map<string, { entry: DriveEntry; until: number }>();

  constructor(
    private readonly deps: {
      database: DatabaseHandle;
      client: NextcloudClient | null;
      log: FastifyBaseLogger;
      now: () => number;
    },
  ) {}

  /** The client, or NEXTCLOUD_NOT_CONFIGURED when .env has no Nextcloud. */
  get client(): NextcloudClient {
    if (!this.deps.client) {
      throw new AppError(
        503,
        'NEXTCLOUD_NOT_CONFIGURED',
        'Il Drive non è configurato: imposta NEXTCLOUD_URL, NEXTCLOUD_USER e NEXTCLOUD_APP_PASSWORD nel file .env.',
      );
    }
    return this.deps.client;
  }

  get configured(): boolean {
    return this.deps.client !== null;
  }

  async status(): Promise<DriveStatus> {
    if (!this.deps.client) {
      return { configured: false, online: false, error: null, checkedAt: null, quota: null };
    }
    let quota: DriveStatus['quota'] = null;
    try {
      quota = await this.deps.client.quota();
    } catch {
      // Reported through the breaker state below.
    }
    const breaker = this.deps.client.breaker.status();
    return {
      configured: true,
      online: breaker.online,
      error: breaker.error,
      checkedAt: breaker.checkedAt === null ? null : new Date(breaker.checkedAt).toISOString(),
      quota,
    };
  }

  /** Scheduled: while Nextcloud is considered down, try it again so the Drive recovers alone. */
  async healthCheck(): Promise<void> {
    const client = this.deps.client;
    if (!client?.breaker.isOpen) return;
    try {
      await client.ping();
      this.deps.log.info('nextcloud is reachable again');
    } catch {
      // Still down: the breaker stays open.
    }
  }

  remember(entry: DriveEntry): void {
    if (this.known.size >= MAX_KNOWN_FILES) this.known.clear();
    this.known.set(entry.path, { entry, until: this.deps.now() + KNOWN_FILE_MS });
  }

  /** A file seen in the last two minutes. */
  recall(matches: (entry: DriveEntry) => boolean): DriveEntry | null {
    const now = this.deps.now();
    for (const { entry, until } of this.known.values()) {
      if (until > now && matches(entry)) return entry;
    }
    return null;
  }

  /** Name and type of a file to send; for a piece of it, what was seen a moment ago is enough. */
  async file(path: string, piece: boolean): Promise<DriveEntry | null> {
    const seen = piece ? this.known.get(path) : undefined;
    if (seen && seen.until > this.deps.now()) return seen.entry;
    const entry = await this.client.stat(path);
    if (piece && entry?.kind === 'file') this.remember(entry);
    return entry;
  }

  list(path: string): Promise<DriveList> {
    return this.client.list(path);
  }

  async createFolder(parent: string, name: string): Promise<DriveList['folder']> {
    const path = joinPath(parent, name);
    await this.client.mkdir(path);
    const created = await this.client.stat(path);
    if (!created)
      throw new AppError(502, 'SERVICE_UNAVAILABLE', 'Nextcloud non ha creato la cartella.');
    return created;
  }

  private assertModifiable(path: string): void {
    if (path === '/')
      throw new AppError(400, 'BAD_REQUEST', 'La cartella principale non si può modificare.');
    if (path === QG_ROOT || path.startsWith(`${QG_ROOT}/Diario/Allegati`)) {
      throw new AppError(
        400,
        'BAD_REQUEST',
        'Questa cartella è gestita da QG (allegati del diario): modificala dal diario.',
      );
    }
  }

  /** Move and/or rename. Moving a folder into itself is refused. */
  async move(from: string, toFolder: string, name?: string): Promise<DriveList['folder']> {
    this.assertModifiable(from);
    const to = joinPath(toFolder, name ?? baseName(from));
    if (to === from) {
      const same = await this.client.stat(from);
      if (!same) throw new AppError(404, 'NOT_FOUND', 'File o cartella non trovati su Nextcloud.');
      return same;
    }
    if (to.startsWith(`${from}/`)) {
      throw new AppError(400, 'BAD_REQUEST', 'Non puoi spostare una cartella dentro sé stessa.');
    }
    await this.client.move(from, to);
    this.known.clear();
    const moved = await this.client.stat(to);
    if (!moved)
      throw new AppError(502, 'SERVICE_UNAVAILABLE', 'Nextcloud non ha spostato l’elemento.');
    return moved;
  }

  /** To Nextcloud's trash bin (restorable from Nextcloud for 30 days by default). */
  async remove(path: string): Promise<void> {
    this.assertModifiable(path);
    await this.client.remove(path);
    this.known.clear();
  }

  /** A name not taken in `folder` (creating the folder if missing). */
  async freeDestination(folder: string, name: string): Promise<string> {
    await this.client.ensureFolder(folder);
    const { entries } = await this.client.list(folder);
    const names = new Set(entries.map((entry) => entry.name.toLowerCase()));
    return joinPath(
      folder,
      nextFreeName(name, (candidate) => names.has(candidate.toLowerCase())),
    );
  }

  // --- Sharing ------------------------------------------------------------------------------

  async shares(path: string): Promise<Share[]> {
    return (await this.client.listShares(path)).map(toShare);
  }

  async share(input: {
    path: string;
    expiresOn: ShareInput['expiresOn'];
    password: ShareInput['password'];
  }): Promise<Share> {
    const entry = await this.client.stat(input.path);
    if (!entry) throw new AppError(404, 'NOT_FOUND', 'File o cartella non trovati su Nextcloud.');
    return toShare(await this.client.createShare(input.path, input));
  }

  async unshare(id: string): Promise<void> {
    await this.client.deleteShare(id);
  }

  // --- Quick folders ------------------------------------------------------------------------

  quickFolders(): QuickFolder[] {
    return getSetting(
      this.deps.database.db,
      QUICK_FOLDERS_KEY,
      quickFoldersInputSchema.shape.folders,
      DEFAULT_QUICK_FOLDERS,
    );
  }

  setQuickFolders(folders: QuickFolder[]): QuickFolder[] {
    setSetting(this.deps.database.db, QUICK_FOLDERS_KEY, folders, new Date(this.deps.now()));
    return this.quickFolders();
  }
}
