import { lookup as dnsLookup } from 'node:dns/promises';
import { isIP } from 'node:net';

/**
 * Requests to addresses the user pastes. They leave from the homelab, so they are guarded: only
 * http(s), only public addresses at every redirect, never the LAN or this machine.
 */

export type HostLookup = (hostname: string) => Promise<string[]>;

const MAX_REDIRECTS = 4;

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

export class PublicFetchError extends Error {
  constructor(
    readonly reason: 'protocol' | 'private' | 'redirects' | 'status',
    readonly status: number | null = null,
  ) {
    super(status === null ? reason : `HTTP ${String(status)}`);
  }
}

export class PublicFetcher {
  private readonly lookup: HostLookup;

  constructor(
    private readonly deps: {
      fetch: typeof fetch;
      /** DNS resolution (tests answer with fixed addresses). */
      lookup?: HostLookup;
      userAgent: string;
    },
  ) {
    this.lookup = deps.lookup ?? defaultLookup;
  }

  /** GET following redirects by hand, checking every hop against the address guard. */
  async get(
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
        headers: {
          Accept: accept,
          'User-Agent': this.deps.userAgent,
          'Accept-Language': 'it,en;q=0.8',
        },
      });
      const location = response.headers.get('location');
      if (response.status >= 300 && response.status < 400 && location) {
        await response.body?.cancel();
        url = new URL(location, url).href;
        continue;
      }
      if (!response.ok) {
        await response.body?.cancel();
        throw new PublicFetchError('status', response.status);
      }
      return { response, url };
    }
    throw new PublicFetchError('redirects');
  }

  private async assertPublic(url: string): Promise<void> {
    const parsed = new URL(url);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      throw new PublicFetchError('protocol');
    }
    const host = parsed.hostname.replace(/^\[|\]$/g, '');
    const addresses = isIP(host) ? [host] : await this.lookup(host);
    if (addresses.length === 0 || addresses.some(isPrivateAddress)) {
      throw new PublicFetchError('private');
    }
  }
}
