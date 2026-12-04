import { X509Certificate } from 'node:crypto';
import fs from 'node:fs';
import https from 'node:https';
import type { AddressInfo } from 'node:net';
import { afterEach, describe, expect, it } from 'vitest';
import { httpsTransport, normalizeFingerprint, ProxmoxError } from './client';

// Test-only self-signed certificate (CN=pve.test), like the one every Proxmox node ships with.
const cert = fs.readFileSync(new URL('../../../test/tls/self-signed.crt', import.meta.url));
const key = fs.readFileSync(new URL('../../../test/tls/self-signed.key', import.meta.url));
const FINGERPRINT = new X509Certificate(cert).fingerprint256;

const servers: https.Server[] = [];
afterEach(async () => {
  await Promise.all(
    servers.splice(0).map(
      (server) =>
        new Promise<void>((resolve) => {
          server.closeAllConnections();
          server.close(() => resolve());
        }),
    ),
  );
});

/** A tiny Proxmox API over real TLS; records the Authorization headers it receives. */
async function proxmox(): Promise<{ url: string; authorizations: string[] }> {
  const authorizations: string[] = [];
  const server = https.createServer({ cert, key }, (request, response) => {
    authorizations.push(request.headers.authorization ?? '');
    response.setHeader('Content-Type', 'application/json');
    response.end(JSON.stringify({ data: [{ node: 'pve', status: 'online' }] }));
  });
  servers.push(server);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address() as AddressInfo;
  return { url: `https://127.0.0.1:${String(port)}`, authorizations };
}

const config = (url: string, fingerprint: string | null) => ({
  url,
  tokenId: 'qg@pve!qg',
  tokenSecret: 'segreto-di-test',
  node: null,
  fingerprint,
});

describe('httpsTransport', () => {
  it('trusts a self-signed certificate whose fingerprint is pinned', async () => {
    const server = await proxmox();
    const data = await httpsTransport(config(server.url, FINGERPRINT))('/nodes');
    expect(data).toEqual([{ node: 'pve', status: 'online' }]);
    expect(server.authorizations).toEqual(['PVEAPIToken=qg@pve!qg=segreto-di-test']);
  });

  it('never sends the token to a certificate with another fingerprint', async () => {
    const server = await proxmox();
    const wrong = normalizeFingerprint('00'.repeat(32));
    await expect(httpsTransport(config(server.url, wrong))('/nodes')).rejects.toThrow(
      /non corrisponde a PROXMOX_TLS_FINGERPRINT/,
    );
    expect(server.authorizations).toEqual([]);
  });

  it('asks for the fingerprint when none is set and the certificate is self-signed', async () => {
    const server = await proxmox();
    const request = httpsTransport(config(server.url, null))('/nodes');
    await expect(request).rejects.toBeInstanceOf(ProxmoxError);
    await expect(request).rejects.toThrow(/PROXMOX_TLS_FINGERPRINT/);
    expect(server.authorizations).toEqual([]);
  });
});
