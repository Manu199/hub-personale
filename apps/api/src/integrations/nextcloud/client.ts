import { XMLParser } from 'fast-xml-parser';
import { baseName, type DriveEntry } from '@qg/shared';
import { AppError } from '../../lib/errors';
import { CircuitBreaker } from './circuit-breaker';

/**
 * Talks to Nextcloud on the user's behalf: WebDAV for files (PROPFIND, MKCOL, PUT, MOVE,
 * DELETE, GET with ranges), the chunked upload v2 protocol for large files, OCS for public
 * links. The app password never leaves the server. Every call goes through a circuit breaker:
 * when Nextcloud is down the Drive answers "non raggiungibile" at once instead of hanging.
 *
 * Paths are relative to the user's files ("/Scuola/appunti.pdf"); callers validate them.
 */

export interface NextcloudConfig {
  url: string;
  user: string;
  password: string;
}

/** Stream-or-bytes body for PUT; `length` is sent as Content-Length (Nextcloud wants it). */
export interface UploadBody {
  stream: ReadableStream<Uint8Array> | Uint8Array;
  length: number;
}

const META_TIMEOUT_MS = 15_000;
const TRANSFER_TIMEOUT_MS = 10 * 60_000;

const PROPFIND_BODY = `<?xml version="1.0" encoding="utf-8"?>
<d:propfind xmlns:d="DAV:" xmlns:oc="http://owncloud.org/ns" xmlns:nc="http://nextcloud.org/ns">
  <d:prop>
    <d:getlastmodified/><d:getcontentlength/><d:getcontenttype/><d:resourcetype/><d:getetag/>
    <oc:fileid/><oc:size/><nc:has-preview/><d:quota-used-bytes/><d:quota-available-bytes/>
  </d:prop>
</d:propfind>`;

const parser = new XMLParser({
  removeNSPrefix: true,
  ignoreAttributes: true,
  parseTagValue: false,
  isArray: (name) => name === 'response' || name === 'propstat',
});

type Props = Record<string, unknown>;

function text(value: unknown): string {
  if (typeof value === 'string') return value;
  if (typeof value === 'number') return String(value);
  return '';
}

function encodePath(path: string): string {
  return path
    .split('/')
    .map((segment) => encodeURIComponent(segment))
    .join('/');
}

export class NextcloudClient {
  readonly breaker: CircuitBreaker;
  private readonly filesRoot: string;
  private readonly uploadsRoot: string;
  private readonly auth: string;

  constructor(
    private readonly config: NextcloudConfig,
    private readonly fetchImpl: typeof fetch,
    now: () => number,
  ) {
    this.breaker = new CircuitBreaker(now);
    const user = encodeURIComponent(config.user);
    this.filesRoot = `${config.url}/remote.php/dav/files/${user}`;
    this.uploadsRoot = `${config.url}/remote.php/dav/uploads/${user}`;
    this.auth = `Basic ${Buffer.from(`${config.user}:${config.password}`).toString('base64')}`;
  }

  fileUrl(path: string): string {
    return `${this.filesRoot}${encodePath(path)}`;
  }

  // --- Plumbing -----------------------------------------------------------------------------

  /**
   * One HTTP call through the breaker. Network errors, timeouts and 502-504 count as Nextcloud
   * being down; other statuses are returned to the caller. `bodyTimeout`: the timer keeps
   * running while the body streams (uploads); otherwise it stops once headers arrive.
   */
  private async request(
    url: string,
    init: RequestInit & { timeoutMs?: number; bodyTimeout?: boolean } = {},
  ): Promise<Response> {
    this.breaker.assertAvailable();
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), init.timeoutMs ?? META_TIMEOUT_MS);
    const headers = new Headers(init.headers);
    headers.set('Authorization', this.auth);
    try {
      const response = await this.fetchImpl(url, {
        ...init,
        headers,
        signal: controller.signal,
        // Required by Node's fetch for streaming request bodies.
        ...(init.body instanceof ReadableStream ? { duplex: 'half' } : {}),
      });
      if (!init.bodyTimeout) clearTimeout(timer);
      if (response.status >= 502 && response.status <= 504) {
        this.breaker.recordFailure(`Nextcloud ha risposto ${String(response.status)}.`);
        await response.body?.cancel();
        throw offline();
      }
      this.breaker.recordSuccess();
      return response;
    } catch (error) {
      clearTimeout(timer);
      if (error instanceof AppError) throw error;
      this.breaker.recordFailure(
        controller.signal.aborted
          ? 'Nextcloud non ha risposto in tempo.'
          : 'Nextcloud non raggiungibile.',
      );
      throw offline();
    } finally {
      if (init.bodyTimeout) clearTimeout(timer);
    }
  }

  /** Throws the right Italian error for a non-2xx answer (the body is discarded). */
  private async fail(response: Response, what: string): Promise<never> {
    await response.body?.cancel().catch(() => undefined);
    switch (response.status) {
      case 401:
      case 403:
        // Not 401: the browser would think its own session expired.
        throw new AppError(
          503,
          'SERVICE_UNAVAILABLE',
          response.status === 401
            ? 'Nextcloud ha rifiutato le credenziali: controlla NEXTCLOUD_USER e NEXTCLOUD_APP_PASSWORD nel file .env.'
            : `Nextcloud non permette di ${what}.`,
        );
      case 404:
        throw new AppError(404, 'NOT_FOUND', 'File o cartella non trovati su Nextcloud.');
      case 405:
      case 412:
        throw new AppError(409, 'CONFLICT', 'Esiste già un elemento con questo nome.');
      case 409:
        throw new AppError(409, 'CONFLICT', 'La cartella di destinazione non esiste.');
      case 413:
        throw new AppError(
          413,
          'PAYLOAD_TOO_LARGE',
          'Nextcloud ha rifiutato il file perché è troppo grande.',
        );
      case 423:
        throw new AppError(
          409,
          'CONFLICT',
          'Il file è bloccato da un’altra applicazione: riprova tra poco.',
        );
      case 507:
        throw new AppError(507, 'INSUFFICIENT_STORAGE', 'Spazio esaurito su Nextcloud.');
      default:
        throw new AppError(
          502,
          'SERVICE_UNAVAILABLE',
          `Nextcloud non è riuscito a ${what} (${String(response.status)}).`,
        );
    }
  }

  // --- Reading ------------------------------------------------------------------------------

  private toEntry(href: string, props: Props): DriveEntry | null {
    const decoded = decodeURIComponent(new URL(href, this.config.url).pathname);
    const marker = `/remote.php/dav/files/${this.config.user}`;
    const index = decoded.indexOf(marker);
    if (index === -1) return null;
    const path = decoded.slice(index + marker.length).replace(/\/+$/, '') || '/';
    const resourceType = props.resourcetype;
    const isFolder =
      typeof resourceType === 'object' && resourceType !== null && 'collection' in resourceType;
    const modified = Date.parse(text(props.getlastmodified));
    const fileId = Number(text(props.fileid));
    const size = Number(text(isFolder ? props.size : props.getcontentlength) || '0');
    return {
      path,
      name: path === '/' ? '' : baseName(path),
      kind: isFolder ? 'folder' : 'file',
      size: Number.isFinite(size) && size >= 0 ? size : 0,
      mime: isFolder ? 'inode/directory' : text(props.getcontenttype) || 'application/octet-stream',
      modifiedAt: Number.isNaN(modified) ? null : new Date(modified).toISOString(),
      etag: text(props.getetag).replace(/"/g, ''),
      fileId: Number.isInteger(fileId) && fileId > 0 ? fileId : null,
      hasPreview: text(props['has-preview']) === 'true',
    };
  }

  private async propfind(path: string, depth: '0' | '1') {
    const response = await this.request(this.fileUrl(path), {
      method: 'PROPFIND',
      headers: { Depth: depth, 'Content-Type': 'application/xml; charset=utf-8' },
      body: PROPFIND_BODY,
    });
    if (response.status !== 207) await this.fail(response, 'leggere la cartella');
    const xml = parser.parse(await response.text()) as {
      multistatus?: {
        response?: { href?: unknown; propstat?: { prop?: Props; status?: unknown }[] }[];
      };
    };
    const results: { entry: DriveEntry; props: Props }[] = [];
    for (const item of xml.multistatus?.response ?? []) {
      const ok = (item.propstat ?? []).find((stat) => text(stat.status).includes(' 200 '));
      const props = ok?.prop ?? {};
      const entry = this.toEntry(text(item.href), props);
      if (entry) results.push({ entry, props });
    }
    return results;
  }

  /** A folder and its direct children (folders first, then by name). */
  async list(path: string): Promise<{ folder: DriveEntry; entries: DriveEntry[] }> {
    const results = await this.propfind(path, '1');
    const folder = results.find((item) => item.entry.path === path)?.entry;
    if (!folder) throw new AppError(404, 'NOT_FOUND', 'Cartella non trovata su Nextcloud.');
    if (folder.kind !== 'folder') throw new AppError(400, 'BAD_REQUEST', 'Non è una cartella.');
    const collator = new Intl.Collator('it', { numeric: true, sensitivity: 'base' });
    const entries = results
      .map((item) => item.entry)
      .filter((entry) => entry.path !== path)
      .sort((a, b) =>
        a.kind === b.kind ? collator.compare(a.name, b.name) : a.kind === 'folder' ? -1 : 1,
      );
    return { folder, entries };
  }

  /**
   * Files and folders whose name contains `term` (WebDAV SEARCH, the same search as the
   * Nextcloud web interface), most recently modified first.
   */
  async search(term: string, limit: number): Promise<DriveEntry[]> {
    const escaped = term
      .replace(/[\\%_]/g, (char) => `\\${char}`)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;');
    const user = this.config.user.replace(/&/g, '&amp;').replace(/</g, '&lt;');
    const body = `<?xml version="1.0" encoding="UTF-8"?>
<d:searchrequest xmlns:d="DAV:" xmlns:oc="http://owncloud.org/ns" xmlns:nc="http://nextcloud.org/ns">
  <d:basicsearch>
    <d:select><d:prop>
      <d:getlastmodified/><d:getcontentlength/><d:getcontenttype/><d:resourcetype/><d:getetag/>
      <oc:fileid/><oc:size/><nc:has-preview/>
    </d:prop></d:select>
    <d:from><d:scope><d:href>/files/${user}</d:href><d:depth>infinity</d:depth></d:scope></d:from>
    <d:where><d:like><d:prop><d:displayname/></d:prop><d:literal>%${escaped}%</d:literal></d:like></d:where>
    <d:orderby><d:order><d:prop><d:getlastmodified/></d:prop><d:descending/></d:order></d:orderby>
    <d:limit><d:nresults>${String(limit)}</d:nresults></d:limit>
  </d:basicsearch>
</d:searchrequest>`;
    const response = await this.request(`${this.config.url}/remote.php/dav/`, {
      method: 'SEARCH',
      headers: { 'Content-Type': 'text/xml; charset=utf-8' },
      body,
    });
    if (response.status !== 207) await this.fail(response, 'cercare tra i file');
    const xml = parser.parse(await response.text()) as {
      multistatus?: {
        response?: { href?: unknown; propstat?: { prop?: Props; status?: unknown }[] }[];
      };
    };
    const entries: DriveEntry[] = [];
    for (const item of xml.multistatus?.response ?? []) {
      const ok = (item.propstat ?? []).find((stat) => text(stat.status).includes(' 200 '));
      const entry = this.toEntry(text(item.href), ok?.prop ?? {});
      if (entry && entry.path !== '/') entries.push(entry);
    }
    return entries.slice(0, limit);
  }

  /** One file or folder, or null if it does not exist. */
  async stat(path: string): Promise<DriveEntry | null> {
    try {
      const [first] = await this.propfind(path, '0');
      return first?.entry ?? null;
    } catch (error) {
      if (error instanceof AppError && error.statusCode === 404) return null;
      throw error;
    }
  }

  async quota(): Promise<{ used: number; available: number | null }> {
    const [root] = await this.propfind('/', '0');
    const used = Number(text(root?.props['quota-used-bytes']) || '0');
    const available = Number(text(root?.props['quota-available-bytes']));
    // Negative values mean "unlimited" or "unknown" in Nextcloud.
    return { used, available: Number.isFinite(available) && available >= 0 ? available : null };
  }

  /** Health check used to close the breaker again. */
  async ping(): Promise<void> {
    await this.propfind('/', '0');
  }

  /** The file as a streaming response (status 200, or 206 for a range). */
  async download(path: string, range?: string): Promise<Response> {
    const response = await this.request(this.fileUrl(path), {
      method: 'GET',
      headers: range ? { Range: range } : {},
      timeoutMs: META_TIMEOUT_MS,
    });
    if (response.status !== 200 && response.status !== 206)
      await this.fail(response, 'leggere il file');
    return response;
  }

  /** A JPEG/PNG preview generated by Nextcloud, or null if it has none. */
  async preview(fileId: number, size: number): Promise<Response | null> {
    const response = await this.request(
      `${this.config.url}/index.php/core/preview?fileId=${String(fileId)}&x=${String(size)}&y=${String(size)}&a=1&forceIcon=0`,
      { method: 'GET' },
    );
    if (response.status === 404) {
      await response.body?.cancel();
      return null;
    }
    if (!response.ok) await this.fail(response, 'creare l’anteprima');
    return response;
  }

  // --- Writing ------------------------------------------------------------------------------

  async mkdir(path: string): Promise<void> {
    const response = await this.request(this.fileUrl(path), { method: 'MKCOL' });
    if (response.status !== 201) await this.fail(response, 'creare la cartella');
  }

  /** mkdir -p: creates every missing folder of the path. */
  async ensureFolder(path: string): Promise<void> {
    const existing = await this.stat(path);
    if (existing?.kind === 'folder') return;
    if (existing)
      throw new AppError(409, 'CONFLICT', `«${baseName(path)}» esiste già ed è un file.`);
    const parent = path.slice(0, path.lastIndexOf('/')) || '/';
    if (parent !== '/') await this.ensureFolder(parent);
    try {
      await this.mkdir(path);
    } catch (error) {
      // Created meanwhile by a parallel upload: fine.
      if (!(error instanceof AppError && error.statusCode === 409)) throw error;
    }
  }

  async move(from: string, to: string): Promise<void> {
    const response = await this.request(this.fileUrl(from), {
      method: 'MOVE',
      headers: { Destination: this.fileUrl(to), Overwrite: 'F' },
    });
    if (response.status !== 201 && response.status !== 204)
      await this.fail(response, 'spostare l’elemento');
  }

  /** Deletes a file or folder: Nextcloud keeps it in its own trash bin. */
  async remove(path: string): Promise<void> {
    const response = await this.request(this.fileUrl(path), { method: 'DELETE' });
    if (response.status !== 204 && response.status !== 200)
      await this.fail(response, 'eliminare l’elemento');
  }

  /** A whole small file in one request (encrypted attachments, backups). */
  async put(
    path: string,
    body: UploadBody,
    contentType = 'application/octet-stream',
  ): Promise<void> {
    const response = await this.request(this.fileUrl(path), {
      method: 'PUT',
      headers: { 'Content-Length': String(body.length), 'Content-Type': contentType },
      body: body.stream as NonNullable<RequestInit['body']>,
      timeoutMs: TRANSFER_TIMEOUT_MS,
      bodyTimeout: true,
    });
    if (response.status !== 201 && response.status !== 204)
      await this.fail(response, 'salvare il file');
  }

  // --- Chunked upload v2 --------------------------------------------------------------------

  async startChunked(uploadId: string, destination: string): Promise<void> {
    const response = await this.request(`${this.uploadsRoot}/${uploadId}`, {
      method: 'MKCOL',
      headers: { Destination: this.fileUrl(destination) },
    });
    if (response.status !== 201) await this.fail(response, 'preparare il caricamento');
  }

  async putChunk(
    uploadId: string,
    index: number,
    body: UploadBody,
    destination: string,
    totalLength: number,
  ): Promise<void> {
    const response = await this.request(
      `${this.uploadsRoot}/${uploadId}/${String(index).padStart(5, '0')}`,
      {
        method: 'PUT',
        headers: {
          Destination: this.fileUrl(destination),
          'OC-Total-Length': String(totalLength),
          'Content-Length': String(body.length),
          'Content-Type': 'application/octet-stream',
        },
        body: body.stream as NonNullable<RequestInit['body']>,
        timeoutMs: TRANSFER_TIMEOUT_MS,
        bodyTimeout: true,
      },
    );
    if (response.status !== 201 && response.status !== 204)
      await this.fail(response, 'salvare un pezzo del file');
  }

  async finishChunked(
    uploadId: string,
    destination: string,
    totalLength: number,
    mtimeMs: number,
  ): Promise<void> {
    const response = await this.request(`${this.uploadsRoot}/${uploadId}/.file`, {
      method: 'MOVE',
      headers: {
        Destination: this.fileUrl(destination),
        'OC-Total-Length': String(totalLength),
        'X-OC-Mtime': String(Math.floor(mtimeMs / 1000)),
        Overwrite: 'F',
      },
      // Assembling a big file can take a while on a slow disk.
      timeoutMs: TRANSFER_TIMEOUT_MS,
    });
    if (response.status !== 201 && response.status !== 204)
      await this.fail(response, 'completare il caricamento');
  }

  async abortChunked(uploadId: string): Promise<void> {
    const response = await this.request(`${this.uploadsRoot}/${uploadId}`, { method: 'DELETE' });
    if (response.status !== 204 && response.status !== 404 && response.status !== 200) {
      await this.fail(response, 'annullare il caricamento');
    }
  }

  // --- Public links (OCS) -------------------------------------------------------------------

  private ocsUrl(suffix: string): string {
    return `${this.config.url}/ocs/v2.php/apps/files_sharing/api/v1/shares${suffix}`;
  }

  private async ocs(url: string, init: RequestInit = {}): Promise<unknown> {
    const response = await this.request(url, {
      ...init,
      headers: {
        'OCS-APIRequest': 'true',
        Accept: 'application/json',
        ...(init.headers as Record<string, string> | undefined),
      },
    });
    if (!response.ok) await this.fail(response, 'gestire il link di condivisione');
    const json = (await response.json()) as { ocs?: { data?: unknown } };
    return json.ocs?.data;
  }

  async listShares(path: string): Promise<OcsShare[]> {
    const data = await this.ocs(this.ocsUrl(`?path=${encodeURIComponent(path)}&reshares=false`));
    return (Array.isArray(data) ? (data as OcsShare[]) : []).filter(
      (share) => Number(share.share_type) === 3,
    );
  }

  async createShare(
    path: string,
    options: { expiresOn: string | null; password: string | null },
  ): Promise<OcsShare> {
    const form = new URLSearchParams({ path, shareType: '3', permissions: '1' });
    if (options.expiresOn) form.set('expireDate', options.expiresOn);
    if (options.password) form.set('password', options.password);
    return (await this.ocs(this.ocsUrl(''), {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: form.toString(),
    })) as OcsShare;
  }

  async deleteShare(id: string): Promise<void> {
    await this.ocs(this.ocsUrl(`/${encodeURIComponent(id)}`), { method: 'DELETE' });
  }
}

/** The fields of an OCS share QG uses. */
export interface OcsShare {
  id: string | number;
  share_type: number | string;
  url?: string;
  expiration?: string | null;
  password?: string | null;
  share_with?: string | null;
}

function offline(): AppError {
  return new AppError(
    503,
    'NEXTCLOUD_OFFLINE',
    'Nextcloud non è raggiungibile. Il resto del sito funziona: riprova tra poco.',
  );
}
