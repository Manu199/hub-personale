import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import type { DriveEntry } from '@qg/shared';
import { jsonResponse, loggedInApi, renderRoute } from '@/test/render';

function entry(
  path: string,
  kind: 'folder' | 'file',
  overrides: Partial<DriveEntry> = {},
): DriveEntry {
  return {
    path,
    name: path.split('/').pop() ?? '',
    kind,
    size: kind === 'folder' ? 2048 : 1536,
    mime: kind === 'folder' ? 'inode/directory' : 'application/pdf',
    modifiedAt: '2026-11-30T10:00:00.000Z',
    etag: 'e',
    fileId: 1,
    hasPreview: false,
    ...overrides,
  };
}

const ONLINE = {
  configured: true,
  online: true,
  error: null,
  checkedAt: null,
  quota: { used: 1024 ** 3, available: 9 * 1024 ** 3 },
};

describe('drive page', () => {
  it('explains how to connect Nextcloud when it is not configured', async () => {
    loggedInApi({
      'GET /api/drive/status': jsonResponse({
        ...ONLINE,
        configured: false,
        online: false,
        quota: null,
      }),
    });
    renderRoute('/drive');
    expect(
      await screen.findByText('Il Drive non è ancora collegato a Nextcloud'),
    ).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Carica' })).not.toBeInTheDocument();
  });

  it('lists a folder, shows the quota and opens subfolders', async () => {
    loggedInApi({
      'GET /api/drive/status': jsonResponse(ONLINE),
      'GET /api/drive/quick-folders': jsonResponse({
        folders: [{ label: 'Scuola', path: '/Scuola' }],
      }),
      'GET /api/drive/list': (_init, url) =>
        jsonResponse(
          url.searchParams.get('path') === '/Scuola'
            ? { folder: entry('/Scuola', 'folder'), entries: [entry('/Scuola/Reti', 'folder')] }
            : {
                folder: entry('/', 'folder', { name: '' }),
                entries: [entry('/Scuola', 'folder'), entry('/relazione.pdf', 'file')],
              },
        ),
    });
    const { router } = renderRoute('/drive');
    expect(await screen.findByText('Spazio usato: 1 GB di 10 GB (10%)')).toBeInTheDocument();
    expect(await screen.findByRole('button', { name: /^relazione\.pdf/ })).toHaveTextContent(
      '1,5 KB',
    );
    await userEvent.click(screen.getByRole('button', { name: /^Scuola Cartella/ }));
    await waitFor(() => {
      expect(router.state.location.search).toBe('?path=%2FScuola');
    });
    expect(await screen.findByRole('button', { name: /^Reti/ })).toBeInTheDocument();
    expect(screen.getByRole('navigation', { name: 'Percorso' })).toHaveTextContent(
      'NextcloudScuola',
    );
  });

  it('says when Nextcloud is down', async () => {
    loggedInApi({
      'GET /api/drive/status': jsonResponse({
        ...ONLINE,
        online: false,
        error: 'Nextcloud non raggiungibile.',
        quota: null,
      }),
      'GET /api/drive/quick-folders': jsonResponse({ folders: [] }),
      'GET /api/drive/list': jsonResponse(
        { error: { code: 'NEXTCLOUD_OFFLINE', message: 'Nextcloud non è raggiungibile.' } },
        503,
      ),
    });
    renderRoute('/drive');
    expect(await screen.findByText('Nextcloud non è raggiungibile')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Controlla adesso' })).toBeInTheDocument();
  });
});
