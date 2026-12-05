import type {
  Album,
  AlbumSummary,
  Artist,
  ArtistSummary,
  MusicHome,
  MusicQuality,
  MusicSearch,
  Playlist,
  PlaylistSummary,
  Song,
} from '@qg/shared';
import { NavidromeError, type NavidromeClient } from '../../integrations/navidrome/client';
import { AppError, DEFAULT_MESSAGES } from '../../lib/errors';

type Raw = Record<string, unknown>;

function record(value: unknown): Raw {
  return typeof value === 'object' && value !== null && !Array.isArray(value) ? (value as Raw) : {};
}

function list(value: unknown): Raw[] {
  return Array.isArray(value) ? value.map(record) : [];
}

function text(value: unknown, fallback: string): string {
  if (typeof value === 'string' && value.trim() !== '') return value;
  if (typeof value === 'number') return String(value);
  return fallback;
}

function textOrNull(value: unknown): string | null {
  const result = text(value, '');
  return result === '' ? null : result;
}

/** A positive integer, or null (Subsonic uses 0 for "unknown" bit depth and sample rate). */
function positiveOrNull(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) && value > 0
    ? Math.round(value)
    : null;
}

function count(value: unknown): number {
  return typeof value === 'number' && Number.isFinite(value) && value > 0 ? Math.round(value) : 0;
}

export function toSong(raw: Raw): Song {
  return {
    id: text(raw.id, ''),
    title: text(raw.title, 'Senza titolo'),
    artist: text(raw.artist, 'Artista sconosciuto'),
    artistId: textOrNull(raw.artistId),
    album: text(raw.album, ''),
    albumId: textOrNull(raw.albumId ?? raw.parent),
    track: positiveOrNull(raw.track),
    disc: positiveOrNull(raw.discNumber),
    year: positiveOrNull(raw.year),
    durationS: count(raw.duration),
    coverArt: textOrNull(raw.coverArt),
    suffix: text(raw.suffix, '').toLowerCase(),
    contentType: text(raw.contentType, 'application/octet-stream'),
    bitRate: positiveOrNull(raw.bitRate),
    bitDepth: positiveOrNull(raw.bitDepth),
    samplingRate: positiveOrNull(raw.samplingRate),
  };
}

export function toAlbumSummary(raw: Raw): AlbumSummary {
  return {
    id: text(raw.id, ''),
    name: text(raw.name ?? raw.album ?? raw.title, 'Album senza nome'),
    artist: text(raw.artist, 'Artista sconosciuto'),
    artistId: textOrNull(raw.artistId),
    coverArt: textOrNull(raw.coverArt),
    songCount: count(raw.songCount),
    durationS: count(raw.duration),
    year: positiveOrNull(raw.year),
  };
}

function toArtistSummary(raw: Raw): ArtistSummary {
  return {
    id: text(raw.id, ''),
    name: text(raw.name, 'Artista sconosciuto'),
    albumCount: count(raw.albumCount),
    coverArt: textOrNull(raw.coverArt),
  };
}

function toPlaylistSummary(raw: Raw): PlaylistSummary {
  return {
    id: text(raw.id, ''),
    name: text(raw.name, 'Playlist senza nome'),
    songCount: count(raw.songCount),
    durationS: count(raw.duration),
    coverArt: textOrNull(raw.coverArt),
  };
}

/** Stream parameters for each quality: the original file, or MP3 at a fixed bit rate. */
const QUALITY_PARAMS: Record<MusicQuality, { format: string; maxBitRate?: number }> = {
  original: { format: 'raw' },
  high: { format: 'mp3', maxBitRate: 320 },
  low: { format: 'mp3', maxBitRate: 128 },
};

export interface StreamRequest {
  id: string;
  quality: MusicQuality;
  /** Seconds to start from (transcoded qualities: they cannot be seeked with byte ranges). */
  offsetS: number;
  range: string | undefined;
  signal: AbortSignal;
}

/** The Music page: library browsing and playback through Navidrome. */
export class MusicService {
  constructor(private readonly client: NavidromeClient | null) {}

  get configured(): boolean {
    return this.client !== null;
  }

  private async run<T>(work: (client: NavidromeClient) => Promise<T>): Promise<T> {
    if (!this.client)
      throw new AppError(503, 'MUSIC_NOT_CONFIGURED', DEFAULT_MESSAGES.MUSIC_NOT_CONFIGURED);
    try {
      return await work(this.client);
    } catch (error) {
      if (error instanceof NavidromeError) {
        if (error.kind === 'not-found') throw new AppError(404, 'NOT_FOUND', error.message);
        throw new AppError(502, 'MUSIC_OFFLINE', error.message);
      }
      throw error;
    }
  }

  home(): Promise<MusicHome> {
    return this.run(async (client) => {
      const albums = (type: string) =>
        client
          .call('getAlbumList2', { type, size: 12 })
          .then((root) => list(record(root.albumList2).album).map(toAlbumSummary));
      const [newest, recent, random, playlists] = await Promise.all([
        albums('newest'),
        albums('recent'),
        albums('random'),
        client
          .call('getPlaylists')
          .then((root) => list(record(root.playlists).playlist).map(toPlaylistSummary)),
      ]);
      return { newest, recent, random, playlists };
    });
  }

  artists(): Promise<ArtistSummary[]> {
    return this.run(async (client) => {
      const root = await client.call('getArtists');
      return list(record(root.artists).index).flatMap((index) =>
        list(index.artist).map(toArtistSummary),
      );
    });
  }

  artist(id: string): Promise<Artist> {
    return this.run(async (client) => {
      const raw = record((await client.call('getArtist', { id })).artist);
      return { ...toArtistSummary(raw), albums: list(raw.album).map(toAlbumSummary) };
    });
  }

  album(id: string): Promise<Album> {
    return this.run(async (client) => {
      const raw = record((await client.call('getAlbum', { id })).album);
      return {
        ...toAlbumSummary(raw),
        genre: textOrNull(raw.genre),
        songs: list(raw.song).map(toSong),
      };
    });
  }

  playlist(id: string): Promise<Playlist> {
    return this.run(async (client) => {
      const raw = record((await client.call('getPlaylist', { id })).playlist);
      return { ...toPlaylistSummary(raw), songs: list(raw.entry).map(toSong) };
    });
  }

  search(query: string): Promise<MusicSearch> {
    return this.run(async (client) => {
      const raw = record(
        (
          await client.call('search3', {
            query,
            artistCount: 10,
            albumCount: 20,
            songCount: 30,
          })
        ).searchResult3,
      );
      return {
        artists: list(raw.artist).map(toArtistSummary),
        albums: list(raw.album).map(toAlbumSummary),
        songs: list(raw.song).map(toSong),
      };
    });
  }

  cover(id: string, size: number, signal: AbortSignal): Promise<Response> {
    return this.run((client) => client.binary('getCoverArt', { id, size }, { signal }));
  }

  stream(request: StreamRequest): Promise<Response> {
    const { format, maxBitRate } = QUALITY_PARAMS[request.quality];
    const transcoded = format !== 'raw';
    return this.run((client) =>
      client.binary(
        'stream',
        {
          id: request.id,
          format,
          maxBitRate,
          // Lets the browser know the length of a transcoded stream (duration, progress bar).
          estimateContentLength: transcoded ? true : undefined,
          timeOffset: transcoded && request.offsetS > 0 ? request.offsetS : undefined,
        },
        // A transcoded stream starting at an offset is a new stream: no byte range.
        {
          range: transcoded && request.offsetS > 0 ? undefined : request.range,
          signal: request.signal,
        },
      ),
    );
  }

  scrobble(id: string, submission: boolean): Promise<void> {
    return this.run(async (client) => {
      await client.call('scrobble', { id, submission });
    });
  }
}
