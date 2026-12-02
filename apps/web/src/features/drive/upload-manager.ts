import { useSyncExternalStore } from 'react';
import { z } from 'zod';
import { CSRF_HEADER, apiErrorSchema, uploadSchema, type Upload } from '@qg/shared';
import { ApiError, apiRequest, errorMessage } from '@/lib/api';

export type UploadStatus = 'queued' | 'uploading' | 'waiting' | 'done' | 'error' | 'cancelled';

export interface UploadItem {
  key: string;
  name: string;
  size: number;
  folder: string;
  /** Bytes confirmed by the server plus the progress of the chunk in flight. */
  sent: number;
  status: UploadStatus;
  error: string | null;
  /** Final path on Nextcloud once done (empty for private attachments). */
  destPath: string | null;
  entryUid: string | null;
}

interface Job extends UploadItem {
  file: File;
  upload: Upload | null;
  xhr: XMLHttpRequest | null;
  onDone: ((upload: Upload) => void) | null;
}

const PARALLEL_FILES = 2;
const RETRY_DELAYS_MS = [1_000, 4_000, 10_000, 30_000];

/** One chunk PUT with upload progress (fetch cannot report it). */
function putChunk(
  job: Job,
  url: string,
  blob: Blob,
  onProgress: (loaded: number) => void,
): Promise<Upload> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    job.xhr = xhr;
    xhr.open('PUT', url);
    xhr.withCredentials = true;
    xhr.setRequestHeader('Content-Type', 'application/octet-stream');
    xhr.setRequestHeader(CSRF_HEADER, '1');
    xhr.upload.onprogress = (event) => onProgress(event.loaded);
    xhr.onload = () => {
      job.xhr = null;
      let payload: unknown;
      try {
        payload = JSON.parse(xhr.responseText);
      } catch {
        payload = undefined;
      }
      if (xhr.status === 200) {
        const parsed = uploadSchema.safeParse(payload);
        if (parsed.success) resolve(parsed.data);
        else
          reject(new ApiError(xhr.status, 'INVALID_RESPONSE', 'Risposta non valida dal server.'));
        return;
      }
      const error = apiErrorSchema.safeParse(payload);
      reject(
        error.success
          ? new ApiError(xhr.status, error.data.error.code, error.data.error.message)
          : new ApiError(
              xhr.status,
              'INTERNAL_ERROR',
              `Errore ${String(xhr.status)} durante il caricamento.`,
            ),
      );
    };
    xhr.onerror = () => {
      job.xhr = null;
      reject(new ApiError(0, 'NETWORK_ERROR', 'Connessione persa durante il caricamento.'));
    };
    xhr.onabort = () => {
      job.xhr = null;
      reject(new ApiError(0, 'NETWORK_ERROR', 'Caricamento annullato.'));
    };
    xhr.send(blob);
  });
}

/** Errors worth retrying: network, server or Nextcloud temporarily down. */
function isTransient(error: unknown): boolean {
  if (!(error instanceof ApiError)) return true;
  return (
    error.code === 'NETWORK_ERROR' ||
    error.code === 'NEXTCLOUD_OFFLINE' ||
    error.code === 'RATE_LIMITED' ||
    error.status >= 500
  );
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function waitUntilOnline(): Promise<void> {
  if (navigator.onLine) return Promise.resolve();
  return new Promise((resolve) => {
    window.addEventListener('online', () => resolve(), { once: true });
  });
}

/**
 * Uploads in the background of the app: two files at a time, each in 10 MiB chunks sent one
 * after another. A failed chunk is retried with growing pauses, waiting for the network to come
 * back; a reloaded page that gets the same file again resumes from the missing chunks. While
 * something is uploading the screen is kept awake (phones pause JavaScript when it locks) and
 * closing the page asks for confirmation.
 */
class UploadManager {
  private jobs: Job[] = [];
  private snapshot: UploadItem[] = [];
  private readonly listeners = new Set<() => void>();
  private wakeLock: WakeLockSentinel | null = null;
  private counter = 0;

  subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  getSnapshot = () => this.snapshot;

  private emit(): void {
    this.snapshot = this.jobs.map(
      ({ key, name, size, folder, sent, status, error, destPath, entryUid }) => ({
        key,
        name,
        size,
        folder,
        sent,
        status,
        error,
        destPath,
        entryUid,
      }),
    );
    for (const listener of this.listeners) listener();
    void this.updateWakeLock();
  }

  get busy(): boolean {
    return this.jobs.some(
      (job) => job.status === 'uploading' || job.status === 'queued' || job.status === 'waiting',
    );
  }

  add(
    files: Iterable<File>,
    folder: string,
    options: { entryUid?: string; onDone?: (upload: Upload) => void } = {},
  ): void {
    for (const file of files) {
      this.counter += 1;
      this.jobs.push({
        key: `${String(this.counter)}-${file.name}`,
        name: file.name,
        size: file.size,
        folder,
        sent: 0,
        status: 'queued',
        error: null,
        destPath: null,
        entryUid: options.entryUid ?? null,
        file,
        upload: null,
        xhr: null,
        onDone: options.onDone ?? null,
      });
    }
    this.emit();
    this.pump();
  }

  cancel(key: string): void {
    const job = this.jobs.find((item) => item.key === key);
    if (!job || job.status === 'done' || job.status === 'cancelled') return;
    job.status = 'cancelled';
    job.xhr?.abort();
    if (job.upload) {
      // Frees the upload folder on Nextcloud; if this fails Nextcloud drops it after 24 h.
      void apiRequest(`/api/drive/uploads/${job.upload.id}`, z.object({ ok: z.literal(true) }), {
        method: 'DELETE',
      }).catch(() => undefined);
    }
    this.emit();
    this.pump();
  }

  retry(key: string): void {
    const job = this.jobs.find((item) => item.key === key);
    if (job?.status !== 'error') return;
    job.status = 'queued';
    job.error = null;
    this.emit();
    this.pump();
  }

  /** Forgets finished, failed and cancelled uploads. */
  clearFinished(): void {
    this.jobs = this.jobs.filter(
      (job) => job.status === 'queued' || job.status === 'uploading' || job.status === 'waiting',
    );
    this.emit();
  }

  private pump(): void {
    const running = this.jobs.filter(
      (job) => job.status === 'uploading' || job.status === 'waiting',
    ).length;
    const next = this.jobs
      .filter((job) => job.status === 'queued')
      .slice(0, Math.max(0, PARALLEL_FILES - running));
    for (const job of next) {
      job.status = 'uploading';
      void this.run(job).finally(() => {
        this.emit();
        this.pump();
      });
    }
    if (next.length > 0) this.emit();
  }

  private async run(job: Job): Promise<void> {
    try {
      job.upload = await this.withRetries(job, () =>
        apiRequest('/api/drive/uploads', uploadSchema, {
          method: 'POST',
          body: {
            folder: job.folder,
            fileName: job.name,
            size: job.size,
            lastModified: job.file.lastModified,
            fingerprint: `${job.name}|${String(job.size)}|${String(job.file.lastModified)}`,
            ...(job.entryUid ? { entryUid: job.entryUid } : {}),
          },
        }),
      );
      const upload = job.upload;
      const received = new Set(upload.received);
      const confirmed = () =>
        [...received].reduce(
          (total, n) =>
            total + Math.min(upload.chunkSize, upload.size - (n - 1) * upload.chunkSize),
          0,
        );
      job.sent = confirmed();
      this.emit();
      for (let n = 1; n <= upload.chunkCount; n += 1) {
        if (received.has(n)) continue;
        const blob = job.file.slice((n - 1) * upload.chunkSize, n * upload.chunkSize);
        const base = confirmed();
        await this.withRetries(job, () =>
          putChunk(job, `/api/drive/uploads/${upload.id}/chunks/${String(n)}`, blob, (loaded) => {
            job.sent = base + loaded;
            this.emit();
          }),
        );
        received.add(n);
        job.sent = confirmed();
        this.emit();
      }
      const done = await this.withRetries(job, () =>
        apiRequest(`/api/drive/uploads/${upload.id}/complete`, uploadSchema, { method: 'POST' }),
      );
      job.status = 'done';
      job.sent = job.size;
      job.destPath = done.destPath || null;
      job.onDone?.(done);
    } catch (error) {
      if (this.isCancelled(job)) return;
      job.status = 'error';
      job.error = errorMessage(error);
    }
  }

  private isCancelled(job: Job): boolean {
    return job.status === 'cancelled';
  }

  /** Runs a step, retrying transient failures with growing pauses (and after reconnecting). */
  private async withRetries<T>(job: Job, step: () => Promise<T>): Promise<T> {
    for (let attempt = 0; ; attempt += 1) {
      if (this.isCancelled(job)) throw new Error('cancelled');
      try {
        const result = await step();
        if (job.status === 'waiting') {
          job.status = 'uploading';
          job.error = null;
        }
        return result;
      } catch (error) {
        if (this.isCancelled(job) || !isTransient(error) || attempt >= RETRY_DELAYS_MS.length)
          throw error;
        job.status = 'waiting';
        job.error = navigator.onLine
          ? `${errorMessage(error)} Nuovo tentativo tra poco…`
          : 'In attesa della connessione…';
        this.emit();
        await waitUntilOnline();
        await sleep(RETRY_DELAYS_MS[attempt] ?? 30_000);
      }
    }
  }

  /** The browser drops the wake lock when the page is hidden: take it again on return. */
  refreshWakeLock(): void {
    void this.updateWakeLock();
  }

  private async updateWakeLock(): Promise<void> {
    if (!('wakeLock' in navigator)) return;
    const uploading = this.jobs.some(
      (job) => job.status === 'uploading' || job.status === 'waiting',
    );
    try {
      if (uploading && !this.wakeLock && document.visibilityState === 'visible') {
        this.wakeLock = await navigator.wakeLock.request('screen');
        this.wakeLock.addEventListener('release', () => {
          this.wakeLock = null;
        });
      } else if (!uploading && this.wakeLock) {
        await this.wakeLock.release();
        this.wakeLock = null;
      }
    } catch {
      // Not allowed (battery saver, iframe…): uploads still work while the screen stays on.
    }
  }
}

export const uploadManager = new UploadManager();

if (typeof window !== 'undefined') {
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') uploadManager.refreshWakeLock();
  });
  window.addEventListener('beforeunload', (event) => {
    if (uploadManager.busy) event.preventDefault();
  });
}

export function useUploads(): UploadItem[] {
  return useSyncExternalStore(uploadManager.subscribe, uploadManager.getSnapshot);
}
