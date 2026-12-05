import { afterEach, describe, expect, it } from 'vitest';
import {
  albumSchema,
  apiErrorSchema,
  artistSchema,
  musicArtistsSchema,
  musicHomeSchema,
  musicSearchSchema,
  musicStatusSchema,
  playlistSchema,
} from '@qg/shared';
import { FAKE_FLAC, FAKE_NAVIDROME } from './fake-navidrome';
import { CSRF, createTestApp, login, type TestAppOptions, type TestContext } from './helpers';

const contexts: TestContext[] = [];
afterEach(async () => {
  for (const ctx of contexts.splice(0)) await ctx.close();
});

async function setup(options: TestAppOptions = { withNavidrome: true }) {
  const ctx = await createTestApp(options);
  contexts.push(ctx);
  const cookies = await login(ctx.app, { remember: true });
  const call = (
    method: 'GET' | 'POST',
    url: string,
    payload?: unknown,
    headers: Record<string, string> = {},
  ) =>
    ctx.app.inject({
      method,
      url,
      cookies,
      headers: { ...(method === 'GET' ? {} : CSRF), ...headers },
      ...(payload === undefined ? {} : { payload: payload as object }),
    });
  return { ctx, call };
}

describe('music', () => {
  it('reports when Navidrome is not configured', async () => {
    const { call } = await setup({});
    expect(musicStatusSchema.parse((await call('GET', '/api/music/status')).json())).toEqual({
      configured: false,
    });
    const home = await call('GET', '/api/music/home');
    expect(home.statusCode).toBe(503);
    expect(apiErrorSchema.parse(home.json()).error.code).toBe('MUSIC_NOT_CONFIGURED');
  });

  it('browses the library with a salted token, never the password', async () => {
    const { ctx, call } = await setup();
    expect(musicStatusSchema.parse((await call('GET', '/api/music/status')).json())).toEqual({
      configured: true,
    });

    const home = musicHomeSchema.parse((await call('GET', '/api/music/home')).json());
    expect(home.newest.map((album) => album.name)).toEqual(['Riva', 'Inverno']);
    expect(home.recent).toEqual([]);
    expect(home.playlists).toEqual([
      { id: 'pl1', name: 'Corsa', songCount: 1, durationS: 241, coverArt: 'pl-pl1' },
    ]);

    const artists = musicArtistsSchema.parse((await call('GET', '/api/music/artists')).json());
    expect(artists.artists).toEqual([
      { id: 'artist1', name: 'I Ciottoli', albumCount: 2, coverArt: 'ar-artist1' },
    ]);
    const artist = artistSchema.parse((await call('GET', '/api/music/artists/artist1')).json());
    expect(artist.albums.map((album) => album.id)).toEqual(['album1', 'album2']);

    const album = albumSchema.parse((await call('GET', '/api/music/albums/album1')).json());
    expect(album).toMatchObject({ name: 'Riva', year: 2024, genre: 'Indie', songCount: 2 });
    expect(album.songs[0]).toEqual({
      id: 'song1',
      title: 'Lago di sera',
      artist: 'I Ciottoli',
      artistId: 'artist1',
      album: 'Riva',
      albumId: 'album1',
      track: 1,
      disc: 1,
      year: 2024,
      durationS: 241,
      coverArt: 'al-album1',
      suffix: 'flac',
      contentType: 'audio/flac',
      bitRate: 1411,
      bitDepth: 24,
      samplingRate: 96000,
    });

    const playlist = playlistSchema.parse((await call('GET', '/api/music/playlists/pl1')).json());
    expect(playlist.songs.map((song) => song.title)).toEqual(['Lago di sera']);

    const search = musicSearchSchema.parse((await call('GET', '/api/music/search?q=vent')).json());
    expect(search.songs.map((song) => song.title)).toEqual(['Vento']);
    expect(search.artists).toEqual([]);

    // Every request carried user, token and salt; the password never left the server.
    const navidrome = ctx.http.navidrome;
    expect(navidrome.requests.length).toBeGreaterThan(5);
    for (const request of navidrome.requests) {
      expect(JSON.stringify(request.params)).not.toContain(FAKE_NAVIDROME.password);
    }
  });

  it('answers 404 for unknown items and refuses malformed ids', async () => {
    const { call } = await setup();
    const missing = await call('GET', '/api/music/albums/nessuno');
    expect(missing.statusCode).toBe(404);
    expect(apiErrorSchema.parse(missing.json()).error.code).toBe('NOT_FOUND');
    expect((await call('GET', '/api/music/albums/..%2Fetc')).statusCode).toBe(400);
  });

  it('explains wrong credentials and an unreachable server', async () => {
    const { ctx, call } = await setup();
    ctx.http.navidrome.password = 'un’altra';
    const refused = await call('GET', '/api/music/artists');
    expect(refused.statusCode).toBe(502);
    const body = apiErrorSchema.parse(refused.json());
    expect(body.error.code).toBe('MUSIC_OFFLINE');
    expect(body.error.message).toContain('NAVIDROME_PASSWORD');

    ctx.http.navidrome.password = FAKE_NAVIDROME.password;
    ctx.http.navidrome.offline = true;
    const offline = await call('GET', '/api/music/artists');
    expect(offline.statusCode).toBe(502);
    expect(apiErrorSchema.parse(offline.json()).error.message).toBe(
      'Navidrome non è raggiungibile.',
    );
  });

  it('streams the original file with byte ranges', async () => {
    const { ctx, call } = await setup();
    const whole = await call('GET', '/api/music/stream/song1');
    expect(whole.statusCode).toBe(200);
    expect(whole.headers['content-type']).toBe('audio/flac');
    expect(whole.headers['accept-ranges']).toBe('bytes');
    expect(whole.headers['content-encoding']).toBeUndefined();
    expect(new Uint8Array(whole.rawPayload)).toEqual(FAKE_FLAC);

    const part = await call('GET', '/api/music/stream/song1', undefined, {
      Range: 'bytes=100-199',
    });
    expect(part.statusCode).toBe(206);
    expect(part.headers['content-range']).toBe(`bytes 100-199/${String(FAKE_FLAC.length)}`);
    expect(new Uint8Array(part.rawPayload)).toEqual(FAKE_FLAC.slice(100, 200));
    expect(ctx.http.navidrome.requests.at(-1)).toMatchObject({
      method: 'stream',
      params: { id: 'song1', format: 'raw' },
      range: 'bytes=100-199',
    });
  });

  it('transcodes to MP3 for the lower qualities, starting at an offset', async () => {
    const { ctx, call } = await setup();
    const low = await call('GET', '/api/music/stream/song1?quality=low&offset=60', undefined, {
      Range: 'bytes=0-',
    });
    expect(low.statusCode).toBe(200);
    expect(low.headers['content-type']).toBe('audio/mpeg');
    expect(ctx.http.navidrome.requests.at(-1)).toMatchObject({
      method: 'stream',
      params: {
        id: 'song1',
        format: 'mp3',
        maxBitRate: '128',
        timeOffset: '60',
        estimateContentLength: 'true',
      },
      range: null,
    });
    await call('GET', '/api/music/stream/song1?quality=high');
    expect(ctx.http.navidrome.requests.at(-1)?.params).toMatchObject({
      format: 'mp3',
      maxBitRate: '320',
    });
    expect((await call('GET', '/api/music/stream/song1?quality=lossy')).statusCode).toBe(400);
  });

  it('passes on cover art and records plays', async () => {
    const { ctx, call } = await setup();
    const cover = await call('GET', '/api/music/cover/al-album1?size=200');
    expect(cover.statusCode).toBe(200);
    expect(cover.headers['content-type']).toBe('image/png');
    expect(cover.headers['content-security-policy']).toContain('sandbox');
    expect(ctx.http.navidrome.requests.at(-1)?.params).toMatchObject({ size: '200' });
    expect((await call('GET', '/api/music/cover/ar-nessuno')).statusCode).toBe(404);

    expect((await call('POST', '/api/music/scrobble/song1', { submission: false })).json()).toEqual(
      { ok: true },
    );
    await call('POST', '/api/music/scrobble/song1', { submission: true });
    expect(ctx.http.navidrome.scrobbles).toEqual([
      { id: 'song1', submission: false },
      { id: 'song1', submission: true },
    ]);
  });

  it('requires a session', async () => {
    const ctx = await createTestApp({ withNavidrome: true });
    contexts.push(ctx);
    const res = await ctx.app.inject({ method: 'GET', url: '/api/music/stream/song1' });
    expect(res.statusCode).toBe(401);
  });
});
