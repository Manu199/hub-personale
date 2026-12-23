import { lookup as dnsLookup } from 'node:dns/promises';
import { BlockList, isIP } from 'node:net';

/**
 * Requests to addresses the user pastes. They leave from the homelab, so they are guarded: only
 * http(s), only public addresses at every redirect, never the LAN or this machine.
 */

export type HostLookup = (hostname: string) => Promise<string[]>;

const MAX_REDIRECTS = 4;

const defaultLookup: HostLookup = async (hostname) =>
  (await dnsLookup(hostname, { all: true, order: 'verbatim' })).map((entry) => entry.address);

/** Loopback, private, link-local, CGNAT, multicast and other non-public addresses. */
const NOT_PUBLIC = new BlockList();
for (const [network, prefix] of [
  ['0.0.0.0', 8],
  ['10.0.0.0', 8],
  ['100.64.0.0', 10],
  ['127.0.0.0', 8],
  ['169.254.0.0', 16],
  ['172.16.0.0', 12],
  ['192.168.0.0', 16],
  ['198.18.0.0', 15],
  ['224.0.0.0', 3],
] as const) {
  NOT_PUBLIC.addSubnet(network, prefix, 'ipv4');
}
for (const [network, prefix] of [
  // `::`, `::1` and the old way of writing an IPv4 address inside an IPv6 one.
  ['::', 96],
  // IPv4 addresses behind a translator (NAT64).
  ['64:ff9b::', 96],
  ['fc00::', 7],
  ['fe80::', 10],
  ['ff00::', 8],
] as const) {
  NOT_PUBLIC.addSubnet(network, prefix, 'ipv6');
}

export function isPrivateAddress(address: string): boolean {
  const version = isIP(address);
  // The IPv4 rules also cover `::ffff:…` addresses, in whatever way they are written.
  return version === 0 || NOT_PUBLIC.check(address, version === 4 ? 'ipv4' : 'ipv6');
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
