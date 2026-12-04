/**
 * An in-memory Nextcloud for tests, answering through `fetch`: WebDAV (PROPFIND, MKCOL, PUT,
 * GET with ranges, MOVE, DELETE), chunked upload v2 (with the same rules as the real server:
 * Destination on every step, chunks 1-10000, at least 5 MiB but the last, total length checked
 * on assembly), OCS public links and previews. `offline = true` makes it unreachable.
 */

export const FAKE_NEXTCLOUD = {
  url: 'http://nextcloud.test',
  user: 'qg',
  password: 'app-password-test',
} as const;

const MIN_CHUNK = 5 * 1024 * 1024;
const FILES_PREFIX = `/remote.php/dav/files/${FAKE_NEXTCLOUD.user}`;
const UPLOADS_PREFIX = `/remote.php/dav/uploads/${FAKE_NEXTCLOUD.user}`;
const PNG_1PX = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
  'base64',
);

interface Node {
  kind: 'folder' | 'file';
  data: Uint8Array<ArrayBuffer>;
  mime: string;
  mtime: number;
  fileId: number;
}

interface Share {
  id: string;
  path: string;
  url: string;
  expiration: string | null;
  password: string | null;
}

function encodePath(path: string): string {
  return path.split('/').map(encodeURIComponent).join('/');
}

function escapeXml(value: string): string {
  return value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

const MIME: Record<string, string> = {
  pdf: 'application/pdf',
  png: 'image/png',
  jpg: 'image/jpeg',
  txt: 'text/plain',
  html: 'text/html',
};

export class FakeNextcloud {
  offline = false;
  readonly files = new Map<string, Node>();
  readonly uploads = new Map<string, { destination: string; chunks: Map<number, Uint8Array> }>();
  readonly shares: Share[] = [];
  /** "METHOD path" of every request, for assertions. */
  readonly log: string[] = [];
  private nextFileId = 100;

  constructor() {
    this.files.set('/', this.node('folder'));
  }

  private node(
    kind: 'folder' | 'file',
    data: Uint8Array<ArrayBuffer> = new Uint8Array(),
    mime = 'application/octet-stream',
  ): Node {
    this.nextFileId += 1;
    return { kind, data, mime, mtime: Date.UTC(2026, 11, 1), fileId: this.nextFileId };
  }

  /** Test setup: creates a folder (and its parents). */
  addFolder(path: string): void {
    const parts = path.split('/').filter(Boolean);
    for (let i = 1; i <= parts.length; i += 1) {
      const current = `/${parts.slice(0, i).join('/')}`;
      if (!this.files.has(current)) this.files.set(current, this.node('folder'));
    }
  }

  /** Test setup: creates a file (and its folders). */
  addFile(path: string, content: string | Uint8Array<ArrayBuffer>): void {
    this.addFolder(path.slice(0, path.lastIndexOf('/')) || '/');
    const data = typeof content === 'string' ? new TextEncoder().encode(content) : content;
    const extension = path.split('.').pop()?.toLowerCase() ?? '';
    this.files.set(path, this.node('file', data, MIME[extension] ?? 'application/octet-stream'));
  }

  read(path: string): string | null {
    const node = this.files.get(path);
    return node?.kind === 'file' ? new TextDecoder().decode(node.data) : null;
  }

  private parent(path: string): string {
    return path.slice(0, path.lastIndexOf('/')) || '/';
  }

  private children(path: string): string[] {
    const prefix = path === '/' ? '/' : `${path}/`;
    return [...this.files.keys()].filter(
      (key) => key !== path && key.startsWith(prefix) && !key.slice(prefix.length).includes('/'),
    );
  }

  private descendants(path: string): string[] {
    const prefix = path === '/' ? '/' : `${path}/`;
    return [...this.files.keys()].filter((key) => key === path || key.startsWith(prefix));
  }

  private destinationPath(header: string | null): string | null {
    if (!header) return null;
    const pathname = decodeURIComponent(new URL(header).pathname);
    if (!pathname.startsWith(FILES_PREFIX)) return null;
    return pathname.slice(FILES_PREFIX.length).replace(/\/+$/, '') || '/';
  }

  private size(path: string): number {
    return this.descendants(path).reduce(
      (total, key) => total + (this.files.get(key)?.data.length ?? 0),
      0,
    );
  }

  fetch = (async (input: string | URL | Request, init?: RequestInit): Promise<Response> => {
    if (this.offline) throw new TypeError('fetch failed');
    const url = new URL(
      typeof input === 'string' ? input : input instanceof URL ? input.href : input.url,
    );
    const method = init?.method ?? 'GET';
    const headers = new Headers(init?.headers);
    const expected = `Basic ${Buffer.from(`${FAKE_NEXTCLOUD.user}:${FAKE_NEXTCLOUD.password}`).toString('base64')}`;
    const pathname = decodeURIComponent(url.pathname);
    this.log.push(`${method} ${pathname}`);
    if (headers.get('authorization') !== expected) return new Response(null, { status: 401 });
    const body = init?.body
      ? new Uint8Array(await new Response(init.body).arrayBuffer())
      : new Uint8Array();

    if (pathname === '/remote.php/dav/' && method === 'SEARCH') {
      return this.search(new TextDecoder().decode(body));
    }
    if (pathname.startsWith(FILES_PREFIX)) {
      const path = pathname.slice(FILES_PREFIX.length).replace(/\/+$/, '') || '/';
      return this.files_(method, path, headers, body);
    }
    if (pathname.startsWith(UPLOADS_PREFIX)) {
      const [id = '', chunk] = pathname.slice(UPLOADS_PREFIX.length + 1).split('/');
      return this.uploads_(method, id, chunk, headers, body);
    }
    if (pathname.startsWith('/ocs/v2.php/apps/files_sharing/api/v1/shares')) {
      return this.ocs(method, pathname, url, body);
    }
    if (pathname === '/index.php/core/preview') {
      const fileId = Number(url.searchParams.get('fileId'));
      const entry = [...this.files.values()].find((node) => node.fileId === fileId);
      if (!entry?.mime.startsWith('image/')) return new Response(null, { status: 404 });
      return new Response(PNG_1PX, { headers: { 'Content-Type': 'image/png' } });
    }
    return new Response(null, { status: 404 });
  }) as typeof fetch;

  /** WebDAV SEARCH on the display name (`%term%`, case-insensitive), newest first. */
  private search(xml: string): Response {
    const literal = /<d:literal>%(.*)%<\/d:literal>/s.exec(xml)?.[1] ?? '';
    const term = literal
      .replace(/&lt;/g, '<')
      .replace(/&gt;/g, '>')
      .replace(/&amp;/g, '&')
      .replace(/\\([\\%_])/g, '$1')
      .toLowerCase();
    const limit = Number(/<d:nresults>(\d+)<\/d:nresults>/.exec(xml)?.[1] ?? '100');
    const paths = [...this.files.keys()]
      .filter((path) => path !== '/' && (path.split('/').pop() ?? '').toLowerCase().includes(term))
      .sort((a, b) => (this.files.get(b)?.mtime ?? 0) - (this.files.get(a)?.mtime ?? 0))
      .slice(0, limit);
    const response = `<?xml version="1.0"?><d:multistatus xmlns:d="DAV:" xmlns:oc="http://owncloud.org/ns" xmlns:nc="http://nextcloud.org/ns">${paths
      .map((path) => this.propXml(path))
      .join('')}</d:multistatus>`;
    return new Response(response, { status: 207, headers: { 'Content-Type': 'application/xml' } });
  }

  private propXml(path: string): string {
    const node = this.files.get(path);
    if (!node) return '';
    const href = `${FILES_PREFIX}${encodePath(path)}${node.kind === 'folder' && path !== '/' ? '/' : ''}`;
    const isFolder = node.kind === 'folder';
    return `<d:response><d:href>${escapeXml(href)}</d:href><d:propstat><d:prop>
      <d:getlastmodified>${new Date(node.mtime).toUTCString()}</d:getlastmodified>
      ${isFolder ? '<d:resourcetype><d:collection/></d:resourcetype>' : '<d:resourcetype/>'}
      ${isFolder ? '' : `<d:getcontentlength>${String(node.data.length)}</d:getcontentlength><d:getcontenttype>${node.mime}</d:getcontenttype>`}
      <d:getetag>"etag-${String(node.fileId)}-${String(node.mtime)}"</d:getetag>
      <oc:fileid>${String(node.fileId)}</oc:fileid>
      <oc:size>${String(this.size(path))}</oc:size>
      <nc:has-preview>${node.mime.startsWith('image/') ? 'true' : 'false'}</nc:has-preview>
      ${path === '/' ? `<d:quota-used-bytes>${String(this.size('/'))}</d:quota-used-bytes><d:quota-available-bytes>10737418240</d:quota-available-bytes>` : ''}
    </d:prop><d:status>HTTP/1.1 200 OK</d:status></d:propstat></d:response>`;
  }

  private files_(
    method: string,
    path: string,
    headers: Headers,
    body: Uint8Array<ArrayBuffer>,
  ): Response {
    const node = this.files.get(path);
    switch (method) {
      case 'PROPFIND': {
        if (!node) return new Response(null, { status: 404 });
        const paths =
          headers.get('depth') === '1' && node.kind === 'folder'
            ? [path, ...this.children(path)]
            : [path];
        const xml = `<?xml version="1.0"?><d:multistatus xmlns:d="DAV:" xmlns:oc="http://owncloud.org/ns" xmlns:nc="http://nextcloud.org/ns">${paths
          .map((item) => this.propXml(item))
          .join('')}</d:multistatus>`;
        return new Response(xml, { status: 207, headers: { 'Content-Type': 'application/xml' } });
      }
      case 'MKCOL':
        if (node) return new Response(null, { status: 405 });
        if (this.files.get(this.parent(path))?.kind !== 'folder')
          return new Response(null, { status: 409 });
        this.files.set(path, this.node('folder'));
        return new Response(null, { status: 201 });
      case 'PUT': {
        if (this.files.get(this.parent(path))?.kind !== 'folder')
          return new Response(null, { status: 409 });
        const length = Number(headers.get('content-length'));
        if (length !== body.length) return new Response(null, { status: 400 });
        const extension = path.split('.').pop()?.toLowerCase() ?? '';
        this.files.set(
          path,
          this.node('file', body, MIME[extension] ?? 'application/octet-stream'),
        );
        return new Response(null, { status: 201 });
      }
      case 'GET': {
        if (node?.kind !== 'file') return new Response(null, { status: 404 });
        const range = /^bytes=(\d+)-(\d*)$/.exec(headers.get('range') ?? '');
        if (range) {
          const start = Number(range[1]);
          const end = range[2]
            ? Math.min(Number(range[2]), node.data.length - 1)
            : node.data.length - 1;
          return new Response(node.data.slice(start, end + 1), {
            status: 206,
            headers: {
              'Content-Type': node.mime,
              'Content-Range': `bytes ${String(start)}-${String(end)}/${String(node.data.length)}`,
              'Content-Length': String(end - start + 1),
            },
          });
        }
        return new Response(node.data, {
          headers: {
            'Content-Type': node.mime,
            'Content-Length': String(node.data.length),
            'Accept-Ranges': 'bytes',
          },
        });
      }
      case 'MOVE': {
        if (!node) return new Response(null, { status: 404 });
        const destination = this.destinationPath(headers.get('destination'));
        if (!destination) return new Response(null, { status: 400 });
        if (this.files.has(destination) && headers.get('overwrite') === 'F')
          return new Response(null, { status: 412 });
        if (this.files.get(this.parent(destination))?.kind !== 'folder')
          return new Response(null, { status: 409 });
        for (const key of this.descendants(path)) {
          const moved = this.files.get(key);
          this.files.delete(key);
          if (moved) this.files.set(destination + key.slice(path.length), moved);
        }
        return new Response(null, { status: 201 });
      }
      case 'DELETE':
        if (!node || path === '/') return new Response(null, { status: 404 });
        for (const key of this.descendants(path)) this.files.delete(key);
        return new Response(null, { status: 204 });
      default:
        return new Response(null, { status: 405 });
    }
  }

  private uploads_(
    method: string,
    id: string,
    chunk: string | undefined,
    headers: Headers,
    body: Uint8Array<ArrayBuffer>,
  ): Response {
    const upload = this.uploads.get(id);
    const destination = this.destinationPath(headers.get('destination'));
    if (method === 'MKCOL' && chunk === undefined) {
      if (!destination) return new Response('Destination required', { status: 400 });
      if (upload) return new Response(null, { status: 405 });
      this.uploads.set(id, { destination, chunks: new Map() });
      return new Response(null, { status: 201 });
    }
    if (!upload) return new Response(null, { status: 404 });
    if (method === 'DELETE' && chunk === undefined) {
      this.uploads.delete(id);
      return new Response(null, { status: 204 });
    }
    if (method === 'PUT' && chunk !== undefined) {
      const index = Number(chunk);
      if (destination !== upload.destination)
        return new Response('Destination mismatch', { status: 400 });
      if (!Number.isInteger(index) || index < 1 || index > 10_000)
        return new Response(null, { status: 400 });
      if (Number(headers.get('content-length')) !== body.length)
        return new Response(null, { status: 400 });
      upload.chunks.set(index, body);
      return new Response(null, { status: 201 });
    }
    if (method === 'MOVE' && chunk === '.file') {
      if (destination !== upload.destination)
        return new Response('Destination mismatch', { status: 400 });
      const ordered = [...upload.chunks.entries()]
        .sort(([a], [b]) => a - b)
        .map(([, data]) => data);
      if (ordered.slice(0, -1).some((data) => data.length < MIN_CHUNK)) {
        return new Response('Chunk too small', { status: 400 });
      }
      const total = ordered.reduce((sum, data) => sum + data.length, 0);
      if (total !== Number(headers.get('oc-total-length')))
        return new Response('Length mismatch', { status: 400 });
      if (this.files.has(destination) && headers.get('overwrite') === 'F')
        return new Response(null, { status: 412 });
      if (this.files.get(this.parent(destination))?.kind !== 'folder')
        return new Response(null, { status: 409 });
      const data = new Uint8Array(total);
      let offset = 0;
      for (const part of ordered) {
        data.set(part, offset);
        offset += part.length;
      }
      const extension = destination.split('.').pop()?.toLowerCase() ?? '';
      const node = this.node('file', data, MIME[extension] ?? 'application/octet-stream');
      node.mtime = Number(headers.get('x-oc-mtime') ?? '0') * 1000 || node.mtime;
      this.files.set(destination, node);
      this.uploads.delete(id);
      return new Response(null, { status: 201 });
    }
    return new Response(null, { status: 405 });
  }

  private ocs(method: string, pathname: string, url: URL, body: Uint8Array): Response {
    const json = (data: unknown) =>
      new Response(JSON.stringify({ ocs: { meta: { status: 'ok' }, data } }), {
        headers: { 'Content-Type': 'application/json' },
      });
    const id = pathname.split('/shares/')[1];
    if (method === 'GET') {
      const path = url.searchParams.get('path');
      return json(
        this.shares
          .filter((share) => share.path === path)
          .map((share) => ({
            ...share,
            share_type: 3,
            expiration: share.expiration && `${share.expiration} 00:00:00`,
          })),
      );
    }
    if (method === 'POST') {
      const form = new URLSearchParams(new TextDecoder().decode(body));
      const path = form.get('path') ?? '';
      if (!this.files.has(path)) return new Response(null, { status: 404 });
      const share: Share = {
        id: String(this.shares.length + 1),
        path,
        url: `https://cloud.test/s/token${String(this.shares.length + 1)}`,
        expiration: form.get('expireDate'),
        password: form.get('password'),
      };
      this.shares.push(share);
      return json({
        ...share,
        share_type: 3,
        expiration: share.expiration && `${share.expiration} 00:00:00`,
      });
    }
    if (method === 'DELETE' && id) {
      const index = this.shares.findIndex((share) => share.id === id);
      if (index === -1) return new Response(null, { status: 404 });
      this.shares.splice(index, 1);
      return json([]);
    }
    return new Response(null, { status: 405 });
  }
}
