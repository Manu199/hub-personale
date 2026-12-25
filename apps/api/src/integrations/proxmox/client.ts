import https from 'node:https';
import { isIP } from 'node:net';
import tls from 'node:tls';
import type { ProxmoxGuest, ProxmoxStatus } from '@qg/shared';

/**
 * Read-only view of the Proxmox node through an API token (role PVEAuditor: it can read, never
 * change anything). Proxmox uses a self-signed certificate: instead of turning verification
 * off, the certificate is pinned by its SHA-256 fingerprint (PROXMOX_TLS_FINGERPRINT), checked
 * before the token is sent.
 */

export interface ProxmoxConfig {
  url: string;
  tokenId: string;
  tokenSecret: string;
  node: string | null;
  /** "AB:CD:…" (64 hex digits); null = normal certificate verification. */
  fingerprint: string | null;
}

/** GET of an API path ("/nodes"), answering the `data` field; throws ProxmoxError. */
export type ProxmoxTransport = (path: string) => Promise<unknown>;

export class ProxmoxError extends Error {}

const TIMEOUT_MS = 6000;
const CACHE_MS = 15_000;

/** "ab cd…" / "abcd…" / "AB:CD:…" → "AB:CD:…". */
export function normalizeFingerprint(value: string): string | null {
  const hex = value.replace(/[^0-9a-f]/gi, '').toUpperCase();
  if (hex.length !== 64) return null;
  return hex.match(/.{2}/g)?.join(':') ?? null;
}

function connect(url: URL, fingerprint: string | null): Promise<tls.TLSSocket> {
  return new Promise((resolve, reject) => {
    const host = url.hostname.replace(/^\[|\]$/g, '');
    const socket = tls.connect({
      host,
      port: Number(url.port || '443'),
      ...(isIP(host) ? {} : { servername: host }),
      // With a pinned fingerprint the chain is not checked: the fingerprint is.
      rejectUnauthorized: fingerprint === null,
    });
    socket.setTimeout(TIMEOUT_MS, () => {
      socket.destroy();
      reject(new ProxmoxError('Proxmox non ha risposto in tempo.'));
    });
    socket.once('secureConnect', () => {
      if (fingerprint !== null && socket.getPeerCertificate().fingerprint256 !== fingerprint) {
        socket.destroy();
        reject(
          new ProxmoxError(
            'Il certificato di Proxmox non corrisponde a PROXMOX_TLS_FINGERPRINT: controlla l’impronta (Proxmox → Nodo → Sistema → Certificati).',
          ),
        );
        return;
      }
      resolve(socket);
    });
    socket.once('error', (error: NodeJS.ErrnoException) => {
      if (
        fingerprint === null &&
        [
          'DEPTH_ZERO_SELF_SIGNED_CERT',
          'SELF_SIGNED_CERT_IN_CHAIN',
          'UNABLE_TO_VERIFY_LEAF_SIGNATURE',
        ].includes(error.code ?? '')
      ) {
        reject(
          new ProxmoxError(
            'Proxmox usa un certificato autofirmato: imposta PROXMOX_TLS_FINGERPRINT nel file .env.',
          ),
        );
        return;
      }
      reject(new ProxmoxError(`Proxmox non raggiungibile (${error.code ?? error.message}).`));
    });
  });
}

export function httpsTransport(config: ProxmoxConfig): ProxmoxTransport {
  const base = new URL(config.url);
  const authorization = `PVEAPIToken=${config.tokenId}=${config.tokenSecret}`;
  return async (path) => {
    const socket = await connect(base, config.fingerprint);
    return new Promise((resolve, reject) => {
      const request = https.request(
        {
          host: base.hostname,
          port: base.port || '443',
          path: `/api2/json${path}`,
          method: 'GET',
          headers: { Authorization: authorization, Accept: 'application/json' },
          // No `agent`: with `agent: false` Node builds a fresh Agent that ignores
          // createConnection and opens its own, normally verified, TLS connection.
          createConnection: () => socket,
          timeout: TIMEOUT_MS,
        },
        (response) => {
          const chunks: Buffer[] = [];
          response.on('data', (chunk: Buffer) => chunks.push(chunk));
          response.on('end', () => {
            const status = response.statusCode ?? 0;
            if (status === 401) {
              reject(
                new ProxmoxError(
                  'Proxmox ha rifiutato il token: controlla PROXMOX_TOKEN_ID e PROXMOX_TOKEN_SECRET.',
                ),
              );
              return;
            }
            if (status === 403) {
              reject(
                new ProxmoxError(
                  'Il token non ha i permessi di lettura: assegnagli il ruolo PVEAuditor su «/».',
                ),
              );
              return;
            }
            if (status !== 200) {
              reject(new ProxmoxError(`Proxmox ha risposto ${String(status)}.`));
              return;
            }
            try {
              const body = JSON.parse(Buffer.concat(chunks).toString('utf8')) as { data?: unknown };
              resolve(body.data);
            } catch {
              reject(new ProxmoxError('Risposta di Proxmox non valida.'));
            }
          });
        },
      );
      request.once('timeout', () => {
        request.destroy();
        reject(new ProxmoxError('Proxmox non ha risposto in tempo.'));
      });
      request.once('error', (error) => {
        reject(
          error instanceof ProxmoxError
            ? error
            : new ProxmoxError(`Proxmox non raggiungibile (${error.message}).`),
        );
      });
      request.end();
    });
  };
}

function num(value: unknown): number {
  const result = typeof value === 'string' ? Number(value) : value;
  return typeof result === 'number' && Number.isFinite(result) ? result : 0;
}

function record(value: unknown): Record<string, unknown> {
  return typeof value === 'object' && value !== null ? (value as Record<string, unknown>) : {};
}

function list(value: unknown): Record<string, unknown>[] {
  return Array.isArray(value) ? value.map(record) : [];
}

export class ProxmoxClient {
  private cache: { at: number; status: ProxmoxStatus } | null = null;
  private reading: Promise<ProxmoxStatus> | null = null;

  constructor(
    private readonly config: ProxmoxConfig | null,
    private readonly transport: ProxmoxTransport | null,
    private readonly now: () => number,
  ) {}

  /**
   * Never throws: problems become an Italian `error` for the page. The node takes seconds to answer
   * when it is busy: old values are returned at once (`refreshing`) while new ones are read.
   */
  async status(): Promise<ProxmoxStatus> {
    if (!this.config || !this.transport) {
      return {
        configured: false,
        node: null,
        guests: [],
        error: null,
        fetchedAt: null,
        refreshing: false,
      };
    }
    if (this.cache && this.now() - this.cache.at < CACHE_MS) return this.cache.status;
    const last = this.cache?.status;
    this.reading ??= this.refresh(this.transport, this.config.node).finally(() => {
      this.reading = null;
    });
    return last ? { ...last, refreshing: true } : this.reading;
  }

  private async refresh(transport: ProxmoxTransport, node: string | null): Promise<ProxmoxStatus> {
    const now = this.now();
    let status: ProxmoxStatus;
    try {
      status = await this.read(transport, node);
    } catch (error) {
      status = {
        configured: true,
        node: null,
        guests: [],
        error:
          error instanceof ProxmoxError ? error.message : 'Errore imprevisto leggendo Proxmox.',
        fetchedAt: new Date(now).toISOString(),
        refreshing: false,
      };
    }
    this.cache = { at: now, status };
    return status;
  }

  private async read(
    transport: ProxmoxTransport,
    configuredNode: string | null,
  ): Promise<ProxmoxStatus> {
    let node = configuredNode;
    if (node === null) {
      const nodes = list(await transport('/nodes'));
      const online = nodes.find((item) => item.status === 'online') ?? nodes[0];
      if (!online || typeof online.node !== 'string') {
        throw new ProxmoxError('Nessun nodo trovato: imposta PROXMOX_NODE.');
      }
      node = online.node;
    }
    const path = `/nodes/${encodeURIComponent(node)}`;
    const [statusData, lxc, qemu] = await Promise.all([
      transport(`${path}/status`),
      transport(`${path}/lxc`),
      transport(`${path}/qemu`),
    ]);
    const status = record(statusData);
    const memory = record(status.memory);
    const rootfs = record(status.rootfs);
    const cpuinfo = record(status.cpuinfo);
    const guest =
      (type: 'lxc' | 'qemu') =>
      (item: Record<string, unknown>): ProxmoxGuest => ({
        vmid: num(item.vmid),
        name:
          typeof item.name === 'string'
            ? item.name
            : `${type === 'lxc' ? 'CT' : 'VM'} ${String(num(item.vmid))}`,
        type,
        status: typeof item.status === 'string' ? item.status : 'unknown',
        cpu: num(item.cpu),
        memUsed: num(item.mem),
        memTotal: num(item.maxmem),
        uptimeS: num(item.uptime),
      });
    return {
      configured: true,
      node: {
        name: node,
        cpu: num(status.cpu),
        cpus: num(cpuinfo.cpus),
        memUsed: num(memory.used),
        memTotal: num(memory.total),
        diskUsed: num(rootfs.used),
        diskTotal: num(rootfs.total),
        uptimeS: num(status.uptime),
        loadAverage: (Array.isArray(status.loadavg) ? status.loadavg : []).map(num),
        version: typeof status.pveversion === 'string' ? status.pveversion : '',
      },
      guests: [...list(lxc).map(guest('lxc')), ...list(qemu).map(guest('qemu'))].sort(
        (a, b) => a.vmid - b.vmid,
      ),
      error: null,
      fetchedAt: new Date(this.now()).toISOString(),
      refreshing: false,
    };
  }
}
