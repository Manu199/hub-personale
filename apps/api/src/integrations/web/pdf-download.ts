import { randomUUID } from 'node:crypto';
import { createWriteStream } from 'node:fs';
import { mkdir, rm } from 'node:fs/promises';
import path from 'node:path';
import { Readable, Transform } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { DRIVE_NAME_MAX } from '@qg/shared';
import { AppError } from '../../lib/errors';
import { PublicFetcher, PublicFetchError, type HostLookup } from './public-fetch';

const MAX_BYTES = 100 * 1024 * 1024;
/** Under the 60 s after which the reverse proxy gives up on an answer. */
const TIMEOUT_MS = 45_000;
const USER_AGENT = 'Mozilla/5.0 (compatible; QuartierGenerale/1.0; +pdf download)';
/** The header may come after a few stray bytes, as every PDF reader accepts. */
const HEADER_WINDOW = 1024;

const notPdf = () =>
  new AppError(
    400,
    'BAD_REQUEST',
    'Questo link non porta a un PDF ma a una pagina: apri la pagina e copia il link del file.',
  );
const tooLarge = () =>
  new AppError(
    413,
    'PAYLOAD_TOO_LARGE',
    'Il PDF supera 100 MB: scaricalo tu e usa il pulsante «Carica».',
  );

export interface DownloadedPdf {
  /** On this machine, removed as soon as `use` ends. */
  file: string;
  name: string;
  size: number;
}

/** Downloads the PDF behind a link to a temporary file: a big one never sits in memory. */
export class PdfDownloader {
  private readonly web: PublicFetcher;

  constructor(
    private readonly deps: {
      fetch: typeof fetch;
      lookup?: HostLookup;
      workDir: string;
      timeoutMs?: number;
    },
  ) {
    this.web = new PublicFetcher({
      fetch: deps.fetch,
      ...(deps.lookup ? { lookup: deps.lookup } : {}),
      userAgent: USER_AGENT,
    });
  }

  async download<T>(url: string, use: (pdf: DownloadedPdf) => Promise<T>): Promise<T> {
    await mkdir(this.deps.workDir, { recursive: true });
    const file = path.join(this.deps.workDir, `${randomUUID()}.pdf`);
    try {
      return await use({ file, ...(await this.fetchTo(url, file)) });
    } finally {
      await rm(file, { force: true });
    }
  }

  private async fetchTo(url: string, file: string): Promise<{ name: string; size: number }> {
    const signal = AbortSignal.timeout(this.deps.timeoutMs ?? TIMEOUT_MS);
    try {
      const { response, url: finalUrl } = await this.web.get(url, signal, 'application/pdf');
      const body = response.body as ReadableStream<Uint8Array> | null;
      if (!body) throw notPdf();
      if (Number(response.headers.get('content-length') ?? '0') > MAX_BYTES) {
        await body.cancel();
        throw tooLarge();
      }
      const size = { bytes: 0 };
      await pipeline(
        Readable.fromWeb(body as Parameters<typeof Readable.fromWeb>[0]),
        pdfOnly(size),
        createWriteStream(file),
        { signal },
      );
      return {
        name: pdfName(response.headers.get('content-disposition'), finalUrl),
        size: size.bytes,
      };
    } catch (error) {
      throw toAppError(error, signal.aborted);
    }
  }
}

/** Lets a PDF through, stopping at the first bytes of anything else and past the size limit. */
function pdfOnly(size: { bytes: number }): Transform {
  let head: Buffer | null = Buffer.alloc(0);
  const looksRight = (bytes: Buffer) => bytes.subarray(0, HEADER_WINDOW).includes('%PDF-');
  return new Transform({
    transform(chunk: Buffer, _encoding, done) {
      size.bytes += chunk.length;
      if (size.bytes > MAX_BYTES) {
        done(tooLarge());
        return;
      }
      if (head === null) {
        done(null, chunk);
        return;
      }
      head = Buffer.concat([head, chunk]);
      if (looksRight(head)) {
        const start = head;
        head = null;
        done(null, start);
      } else {
        done(head.length >= HEADER_WINDOW ? notPdf() : null);
      }
    },
    flush(done) {
      done(head === null ? null : notPdf());
    },
  });
}

function toAppError(error: unknown, timedOut: boolean): AppError {
  if (error instanceof AppError) return error;
  if (timedOut) {
    return new AppError(
      400,
      'BAD_REQUEST',
      'Il sito è troppo lento o il file è troppo grande: scaricalo tu e usa il pulsante «Carica».',
    );
  }
  if (error instanceof PublicFetchError) {
    if (error.reason === 'private') {
      return new AppError(400, 'BAD_REQUEST', 'Si possono usare solo link di siti pubblici.');
    }
    if (error.status === 401 || error.status === 403) {
      return new AppError(
        400,
        'BAD_REQUEST',
        'Il sito non permette di scaricare questo file da qui: scaricalo tu e usa «Carica».',
      );
    }
    if (error.status === 404 || error.status === 410) {
      return new AppError(400, 'BAD_REQUEST', 'A questo link non c’è più nessun file.');
    }
  }
  return new AppError(400, 'BAD_REQUEST', 'Non riesco a scaricare il file: controlla il link.');
}

function decode(value: string): string {
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
}

/** The name the site gives the file, or the last piece of its address. */
export function pdfName(disposition: string | null, url: string): string {
  const extended = /filename\*\s*=\s*utf-8'[^']*'([^;]+)/i.exec(disposition ?? '')?.[1];
  const plain = /filename\s*=\s*(?:"([^"]+)"|([^;]+))/i.exec(disposition ?? '');
  const given = extended ? decode(extended.trim()) : (plain?.[1] ?? plain?.[2]);
  const raw = given ?? decode(new URL(url).pathname.split('/').pop() ?? '');
  const stem = raw
    .replace(/\.pdf\s*$/i, '')
    // What Nextcloud refuses in a name.
    .replace(/[\\/:*?"<>|\p{Cc}]+/gu, ' ')
    .replace(/\s+/g, ' ')
    .replace(/^[\s.]+|[\s.]+$/g, '')
    .slice(0, DRIVE_NAME_MAX - 20)
    .trim();
  return `${stem === '' ? 'Libro' : stem}.pdf`;
}
