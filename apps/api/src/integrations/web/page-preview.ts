import { lookup as dnsLookup } from 'node:dns/promises';
import { isIP } from 'node:net';

/**
 * Reads title, description and preview image of a web page for the bookmarks. The request
 * leaves from the homelab, so it is guarded: only http(s), only public addresses (a link to
 * 192.168.x.x or localhost is saved without preview instead of probing the LAN), at most a few
 * redirects, a short timeout and small bodies.
 */

export interface PagePreview {
  title: string | null;
  description: string | null;
  siteName: string | null;
  image: { data: Buffer; type: string } | null;
}

export type HostLookup = (hostname: string) => Promise<string[]>;

export interface PagePreviewerDeps {
  fetch: typeof fetch;
  /** DNS resolution (tests answer with fixed addresses). */
  lookup?: HostLookup;
  timeoutMs?: number;
}

const MAX_HTML_BYTES = 1024 * 1024;
const MAX_IMAGE_BYTES = 512 * 1024;
const MAX_REDIRECTS = 4;
const IMAGE_TYPES = new Set(['image/png', 'image/jpeg', 'image/webp', 'image/gif']);
const USER_AGENT = 'Mozilla/5.0 (compatible; QuartierGenerale/1.0; +bookmark preview)';

const defaultLookup: HostLookup = async (hostname) =>
  (await dnsLookup(hostname, { all: true, order: 'verbatim' })).map((entry) => entry.address);

/** Loopback, private, link-local, CGNAT, multicast and other non-public addresses. */
export function isPrivateAddress(address: string): boolean {
  const version = isIP(address);
  if (version === 4) {
    const [a = 0, b = 0] = address.split('.').map(Number);
    return (
      a === 0 ||
      a === 10 ||
      a === 127 ||
      a >= 224 ||
      (a === 100 && b >= 64 && b <= 127) ||
      (a === 169 && b === 254) ||
      (a === 172 && b >= 16 && b <= 31) ||
      (a === 192 && b === 168) ||
      (a === 198 && (b === 18 || b === 19))
    );
  }
  if (version === 6) {
    const lower = address.toLowerCase();
    const mapped = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/.exec(lower);
    if (mapped?.[1]) return isPrivateAddress(mapped[1]);
    return (
      lower === '::' ||
      lower === '::1' ||
      /^f[cd]/.test(lower) ||
      /^fe[89ab]/.test(lower) ||
      lower.startsWith('ff')
    );
  }
  return true;
}

class PreviewError extends Error {}

export class PagePreviewer {
  private readonly lookup: HostLookup;
  private readonly timeoutMs: number;

  constructor(private readonly deps: PagePreviewerDeps) {
    this.lookup = deps.lookup ?? defaultLookup;
    this.timeoutMs = deps.timeoutMs ?? 8000;
  }

  /** Never throws: a page that cannot be read gives null (the bookmark is kept anyway). */
  async preview(url: string): Promise<PagePreview | null> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), this.timeoutMs);
    try {
      const page = await this.get(url, controller.signal, 'text/html,application/xhtml+xml');
      const type = page.response.headers.get('content-type') ?? '';
      if (!/text\/html|application\/xhtml/i.test(type)) {
        await page.response.body?.cancel();
        return null;
      }
      const bytes = await readLimited(page.response, MAX_HTML_BYTES, true);
      const html = decodeHtml(bytes, type);
      const meta = parseMeta(html);
      const imageUrl = meta.image === null ? null : resolveUrl(meta.image, page.url);
      const image =
        imageUrl === null ? null : await this.image(imageUrl, controller.signal).catch(() => null);
      return {
        title: meta.title,
        description: meta.description,
        siteName: meta.siteName,
        image,
      };
    } catch {
      return null;
    } finally {
      clearTimeout(timer);
    }
  }

  private async image(url: string, signal: AbortSignal): Promise<PagePreview['image']> {
    const { response } = await this.get(url, signal, 'image/webp,image/png,image/jpeg,image/gif');
    const type = (response.headers.get('content-type') ?? '').split(';')[0]?.trim().toLowerCase();
    if (type === undefined || !IMAGE_TYPES.has(type)) {
      await response.body?.cancel();
      return null;
    }
    const data = await readLimited(response, MAX_IMAGE_BYTES, false);
    return { data, type };
  }

  /** GET following redirects by hand, checking every hop against the address guard. */
  private async get(
    start: string,
    signal: AbortSignal,
    accept: string,
  ): Promise<{ response: Response; url: string }> {
    let url = start;
    for (let hop = 0; hop <= MAX_REDIRECTS; hop += 1) {
      await this.assertPublic(url);
      const response = await this.deps.fetch(url, {
        redirect: 'manual',
        signal,
        headers: { Accept: accept, 'User-Agent': USER_AGENT, 'Accept-Language': 'it,en;q=0.8' },
      });
      const location = response.headers.get('location');
      if (response.status >= 300 && response.status < 400 && location) {
        await response.body?.cancel();
        url = new URL(location, url).href;
        continue;
      }
      if (!response.ok) {
        await response.body?.cancel();
        throw new PreviewError(`HTTP ${String(response.status)}`);
      }
      return { response, url };
    }
    throw new PreviewError('too many redirects');
  }

  private async assertPublic(url: string): Promise<void> {
    const parsed = new URL(url);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      throw new PreviewError('protocol');
    }
    const host = parsed.hostname.replace(/^\[|\]$/g, '');
    const addresses = isIP(host) ? [host] : await this.lookup(host);
    if (addresses.length === 0 || addresses.some(isPrivateAddress)) {
      throw new PreviewError('private address');
    }
  }
}

/** Reads at most `limit` bytes; HTML may be cut (the head is enough), images may not. */
async function readLimited(response: Response, limit: number, truncate: boolean): Promise<Buffer> {
  const declared = Number(response.headers.get('content-length') ?? '0');
  if (!truncate && declared > limit) {
    await response.body?.cancel();
    throw new PreviewError('too large');
  }
  const body = response.body as ReadableStream<Uint8Array> | null;
  const reader = body?.getReader();
  if (!reader) return Buffer.alloc(0);
  const chunks: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.length;
    if (total > limit) {
      await reader.cancel();
      if (!truncate) throw new PreviewError('too large');
      chunks.push(value.subarray(0, value.length - (total - limit)));
      break;
    }
    chunks.push(value);
  }
  return Buffer.concat(chunks);
}

function decodeHtml(bytes: Buffer, contentType: string): string {
  const headerCharset = /charset=["']?([\w-]+)/i.exec(contentType)?.[1];
  const head = bytes.subarray(0, 4096).toString('latin1');
  const metaCharset = /<meta[^>]+charset=["']?([\w-]+)/i.exec(head)?.[1];
  const label = (headerCharset ?? metaCharset ?? 'utf-8').toLowerCase();
  try {
    return new TextDecoder(label).decode(bytes);
  } catch {
    return new TextDecoder('utf-8').decode(bytes);
  }
}

const ENTITIES: Record<string, string> = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  nbsp: ' ',
  hellip: '…',
  ndash: '–',
  mdash: '—',
  laquo: '«',
  raquo: '»',
  rsquo: '’',
  lsquo: '‘',
  rdquo: '”',
  ldquo: '“',
  egrave: 'è',
  eacute: 'é',
  agrave: 'à',
  igrave: 'ì',
  ograve: 'ò',
  ugrave: 'ù',
};

export function decodeEntities(text: string): string {
  return text.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (match, entity: string) => {
    if (entity.startsWith('#x') || entity.startsWith('#X')) {
      const code = Number.parseInt(entity.slice(2), 16);
      return Number.isFinite(code) && code <= 0x10ffff ? String.fromCodePoint(code) : match;
    }
    if (entity.startsWith('#')) {
      const code = Number(entity.slice(1));
      return Number.isFinite(code) && code <= 0x10ffff ? String.fromCodePoint(code) : match;
    }
    return ENTITIES[entity.toLowerCase()] ?? match;
  });
}

function clean(value: string | undefined, max: number): string | null {
  if (value === undefined) return null;
  const text = decodeEntities(value).replace(/\s+/g, ' ').trim();
  if (text === '') return null;
  return text.length > max ? `${text.slice(0, max - 1)}…` : text;
}

/** Open Graph / Twitter / standard meta tags of a page. */
export function parseMeta(html: string): {
  title: string | null;
  description: string | null;
  siteName: string | null;
  image: string | null;
} {
  const head = html.slice(0, 300_000);
  const meta = new Map<string, string>();
  for (const tag of head.match(/<meta\b[^>]*>/gi) ?? []) {
    const attributes = new Map<string, string>();
    for (const match of tag.matchAll(/([a-zA-Z:_-]+)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'>]+))/g)) {
      attributes.set((match[1] ?? '').toLowerCase(), match[2] ?? match[3] ?? match[4] ?? '');
    }
    const key = (attributes.get('property') ?? attributes.get('name') ?? '').toLowerCase();
    const content = attributes.get('content');
    if (key !== '' && content !== undefined && !meta.has(key)) meta.set(key, content);
  }
  const titleTag = /<title[^>]*>([\s\S]*?)<\/title>/i.exec(head)?.[1];
  return {
    title: clean(meta.get('og:title') ?? meta.get('twitter:title') ?? titleTag, 300),
    description: clean(
      meta.get('og:description') ?? meta.get('twitter:description') ?? meta.get('description'),
      1000,
    ),
    siteName: clean(meta.get('og:site_name') ?? meta.get('application-name'), 100),
    image: clean(
      meta.get('og:image') ?? meta.get('twitter:image') ?? meta.get('og:image:url'),
      2048,
    ),
  };
}

function resolveUrl(value: string, base: string): string | null {
  try {
    const url = new URL(value, base);
    return url.protocol === 'http:' || url.protocol === 'https:' ? url.href : null;
  } catch {
    return null;
  }
}
