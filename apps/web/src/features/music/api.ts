import { useQuery } from '@tanstack/react-query';
import { z } from 'zod';
import {
  albumSchema,
  artistSchema,
  musicArtistsSchema,
  musicHomeSchema,
  musicSearchSchema,
  musicStatusSchema,
  playlistSchema,
  type MusicQuality,
} from '@qg/shared';
import { apiRequest } from '@/lib/api';

export const musicKeys = {
  all: ['music'] as const,
  status: () => [...musicKeys.all, 'status'] as const,
  home: () => [...musicKeys.all, 'home'] as const,
  artists: () => [...musicKeys.all, 'artists'] as const,
  artist: (id: string) => [...musicKeys.all, 'artist', id] as const,
  album: (id: string) => [...musicKeys.all, 'album', id] as const,
  playlist: (id: string) => [...musicKeys.all, 'playlist', id] as const,
  search: (query: string) => [...musicKeys.all, 'search', query] as const,
};

/** The library changes only when files are uploaded: no need to refetch on every focus. */
const STALE_MS = 5 * 60_000;

export function useMusicStatus() {
  return useQuery({
    queryKey: musicKeys.status(),
    queryFn: ({ signal }) => apiRequest('/api/music/status', musicStatusSchema, { signal }),
    staleTime: Infinity,
  });
}

export function useMusicHome(enabled: boolean) {
  return useQuery({
    queryKey: musicKeys.home(),
    queryFn: ({ signal }) => apiRequest('/api/music/home', musicHomeSchema, { signal }),
    staleTime: STALE_MS,
    enabled,
  });
}

export function useArtists(enabled: boolean) {
  return useQuery({
    queryKey: musicKeys.artists(),
    queryFn: ({ signal }) => apiRequest('/api/music/artists', musicArtistsSchema, { signal }),
    staleTime: STALE_MS,
    enabled,
  });
}

export function useArtist(id: string) {
  return useQuery({
    queryKey: musicKeys.artist(id),
    queryFn: ({ signal }) =>
      apiRequest(`/api/music/artists/${encodeURIComponent(id)}`, artistSchema, { signal }),
    staleTime: STALE_MS,
  });
}

export function useAlbum(id: string) {
  return useQuery({
    queryKey: musicKeys.album(id),
    queryFn: ({ signal }) =>
      apiRequest(`/api/music/albums/${encodeURIComponent(id)}`, albumSchema, { signal }),
    staleTime: STALE_MS,
  });
}

export function usePlaylist(id: string) {
  return useQuery({
    queryKey: musicKeys.playlist(id),
    queryFn: ({ signal }) =>
      apiRequest(`/api/music/playlists/${encodeURIComponent(id)}`, playlistSchema, { signal }),
    staleTime: STALE_MS,
  });
}

export function useMusicSearch(query: string) {
  return useQuery({
    queryKey: musicKeys.search(query),
    queryFn: ({ signal }) =>
      apiRequest(`/api/music/search?q=${encodeURIComponent(query)}`, musicSearchSchema, {
        signal,
      }),
    enabled: query.length > 0,
    staleTime: STALE_MS,
  });
}

/** Tells Navidrome a song started (submission false) or was listened to (true). */
export function scrobble(id: string, submission: boolean): Promise<unknown> {
  return apiRequest(`/api/music/scrobble/${encodeURIComponent(id)}`, z.unknown(), {
    method: 'POST',
    body: { submission },
  });
}

export function coverUrl(coverArt: string, size: number): string {
  return `/api/music/cover/${encodeURIComponent(coverArt)}?size=${String(size)}`;
}

export function streamUrl(id: string, quality: MusicQuality, offsetS: number): string {
  const offset = offsetS > 0 ? `&offset=${String(Math.floor(offsetS))}` : '';
  return `/api/music/stream/${encodeURIComponent(id)}?quality=${quality}${offset}`;
}
