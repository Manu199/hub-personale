import crypto from 'node:crypto';

/**
 * An in-memory Navidrome for tests, answering the Subsonic API through `fetch`: checks the salted
 * token like the real server, serves a small library (one artist, two albums, a playlist), cover
 * art and audio with byte ranges (`format=raw`) or "transcoded" MP3. `offline = true` makes it
 * unreachable; `password` can be changed to simulate wrong credentials.
 */

export const FAKE_NAVIDROME = {
  url: 'http://navidrome.test',
  user: 'qg',
  password: 'navidrome-password-test',
} as const;

const PNG_1PX = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
  'base64',
);

/** 4 KiB of "FLAC" audio, so range requests have something to cut. */
export const FAKE_FLAC = new Uint8Array(4096).map((_, index) => index % 251);
export const FAKE_MP3 = new Uint8Array(1024).fill(7);

/** Twenty seconds of silence as a real WAV file (8 kHz, 8 bit, mono): browsers can play it. */
export function silentWav(seconds = 20): Uint8Array<ArrayBuffer> {
  const samples = 8000 * seconds;
  const buffer = Buffer.alloc(44 + samples, 0x80);
  buffer.write('RIFF', 0, 'ascii');
  buffer.writeUInt32LE(36 + samples, 4);
  buffer.write('WAVEfmt ', 8, 'ascii');
  buffer.writeUInt32LE(16, 16);
  buffer.writeUInt16LE(1, 20);
  buffer.writeUInt16LE(1, 22);
  buffer.writeUInt32LE(8000, 24);
  buffer.writeUInt32LE(8000, 28);
  buffer.writeUInt16LE(1, 32);
  buffer.writeUInt16LE(8, 34);
  buffer.write('data', 36, 'ascii');
  buffer.writeUInt32LE(samples, 40);
  return new Uint8Array(buffer);
}

const SONGS = [
  {
    id: 'song1',
    parent: 'album1',
    title: 'Lago di sera',
    album: 'Riva',
    artist: 'I Ciottoli',
    track: 1,
    discNumber: 1,
    year: 2024,
    genre: 'Indie',
    coverArt: 'al-album1',
    size: FAKE_FLAC.length,
    contentType: 'audio/flac',
    suffix: 'flac',
    duration: 241,
    bitRate: 1411,
    bitDepth: 24,
    samplingRate: 96000,
    albumId: 'album1',
    artistId: 'artist1',
  },
  {
    id: 'song2',
    parent: 'album1',
    title: 'Vento',
    album: 'Riva',
    artist: 'I Ciottoli',
    track: 2,
    discNumber: 1,
    year: 2024,
    coverArt: 'al-album1',
    size: FAKE_FLAC.length,
    contentType: 'audio/mp4',
    suffix: 'm4a',
    duration: 198,
    bitRate: 900,
    bitDepth: 16,
    samplingRate: 44100,
    albumId: 'album1',
    artistId: 'artist1',
  },
];

const ALBUMS = [
  {
    id: 'album1',
    name: 'Riva',
    artist: 'I Ciottoli',
    artistId: 'artist1',
    coverArt: 'al-album1',
    songCount: 2,
    duration: 439,
    year: 2024,
    genre: 'Indie',
  },
  {
    id: 'album2',
    name: 'Inverno',
    artist: 'I Ciottoli',
    artistId: 'artist1',
    coverArt: 'al-album2',
    songCount: 0,
    duration: 0,
    year: 2021,
  },
];

const ARTIST = { id: 'artist1', name: 'I Ciottoli', albumCount: 2, coverArt: 'ar-artist1' };

export interface FakeNavidromeRequest {
  method: string;
  params: Record<string, string>;
  range: string | null;
}

export class FakeNavidrome {
  offline = false;
  private readonly songs: typeof SONGS;
  private readonly audio: Uint8Array<ArrayBuffer>;

  /**
   * `playable`: songs are WAV files a browser can really play (end-to-end tests), instead of
   * placeholder bytes labelled FLAC/ALAC.
   */
  constructor(options: { playable?: boolean } = {}) {
    this.songs = options.playable
      ? SONGS.map((song) => ({
          ...song,
          contentType: 'audio/wav',
          suffix: 'wav',
          duration: 20,
          bitDepth: 8,
          samplingRate: 8000,
        }))
      : SONGS;
    this.audio = options.playable ? silentWav() : FAKE_FLAC;
  }
  /** The password the server expects (change it to simulate wrong credentials). */
  password: string = FAKE_NAVIDROME.password;
  /** Every request with its parameters (authentication removed), for assertions. */
  readonly requests: FakeNavidromeRequest[] = [];
  readonly scrobbles: { id: string; submission: boolean }[] = [];

  private json(body: Record<string, unknown>): Response {
    return Response.json({
      'subsonic-response': {
        status: 'ok',
        version: '1.16.1',
        type: 'navidrome',
        openSubsonic: true,
        ...body,
      },
    });
  }

  private failure(code: number, message: string): Response {
    return Response.json({
      'subsonic-response': { status: 'failed', version: '1.16.1', error: { code, message } },
    });
  }

  fetch = (async (input: string | URL | Request, init?: RequestInit): Promise<Response> => {
    if (this.offline) throw new TypeError('fetch failed');
    const url = new URL(
      typeof input === 'string' ? input : input instanceof URL ? input.href : input.url,
    );
    const method = url.pathname.replace(/^\/rest\//, '');
    const params = Object.fromEntries(url.searchParams.entries());
    const range = new Headers(init?.headers).get('Range');
    const { u, t, s, ...rest } = params;
    this.requests.push({ method, params: rest, range });
    const expected = crypto
      .createHash('md5')
      .update(this.password + (s ?? ''))
      .digest('hex');
    if (u !== FAKE_NAVIDROME.user || t !== expected || !s || params.f !== 'json') {
      return this.failure(40, 'Wrong username or password');
    }
    switch (method) {
      case 'getAlbumList2':
        return this.json({ albumList2: { album: params.type === 'recent' ? [] : ALBUMS } });
      case 'getPlaylists':
        return this.json({
          playlists: {
            playlist: [
              { id: 'pl1', name: 'Corsa', songCount: 1, duration: 241, coverArt: 'pl-pl1' },
            ],
          },
        });
      case 'getPlaylist':
        return params.id === 'pl1'
          ? this.json({
              playlist: {
                id: 'pl1',
                name: 'Corsa',
                songCount: 1,
                duration: 241,
                entry: [this.songs[0]],
              },
            })
          : this.failure(70, 'Playlist not found');
      case 'getArtists':
        return this.json({ artists: { index: [{ name: 'C', artist: [ARTIST] }] } });
      case 'getArtist':
        return params.id === ARTIST.id
          ? this.json({ artist: { ...ARTIST, album: ALBUMS } })
          : this.failure(70, 'Artist not found');
      case 'getAlbum': {
        const album = ALBUMS.find((item) => item.id === params.id);
        return album
          ? this.json({ album: { ...album, song: album.id === 'album1' ? this.songs : [] } })
          : this.failure(70, 'Album not found');
      }
      case 'search3': {
        const query = (params.query ?? '').toLowerCase();
        const match = (value: string) => value.toLowerCase().includes(query);
        return this.json({
          searchResult3: {
            artist: match(ARTIST.name) ? [ARTIST] : [],
            album: ALBUMS.filter((album) => match(album.name)),
            song: this.songs.filter((song) => match(song.title)),
          },
        });
      }
      case 'scrobble':
        this.scrobbles.push({ id: params.id ?? '', submission: params.submission === 'true' });
        return this.json({});
      case 'getCoverArt':
        return params.id?.startsWith('al-')
          ? new Response(PNG_1PX, { headers: { 'Content-Type': 'image/png' } })
          : new Response('not found', { status: 404 });
      case 'stream':
        return this.stream(params, range);
      default:
        return this.failure(0, `Unknown method ${method}`);
    }
  }) as typeof fetch;

  private stream(params: Record<string, string>, range: string | null): Response {
    const song = this.songs.find((item) => item.id === params.id);
    if (!song) return this.failure(70, 'Song not found');
    if (params.format !== 'raw') {
      return new Response(FAKE_MP3, {
        headers: { 'Content-Type': 'audio/mpeg', 'Content-Length': String(FAKE_MP3.length) },
      });
    }
    const match = range ? /^bytes=(\d+)-(\d*)$/.exec(range) : null;
    if (match) {
      const start = Number(match[1]);
      const end = match[2]
        ? Math.min(Number(match[2]), this.audio.length - 1)
        : this.audio.length - 1;
      return new Response(this.audio.slice(start, end + 1), {
        status: 206,
        headers: {
          'Content-Type': song.contentType,
          'Content-Length': String(end - start + 1),
          'Content-Range': `bytes ${String(start)}-${String(end)}/${String(this.audio.length)}`,
          'Accept-Ranges': 'bytes',
        },
      });
    }
    return new Response(this.audio, {
      headers: {
        'Content-Type': song.contentType,
        'Content-Length': String(this.audio.length),
        'Accept-Ranges': 'bytes',
      },
    });
  }
}
