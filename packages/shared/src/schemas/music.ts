import { z } from 'zod';

/** Navidrome ids (songs, albums, artists, playlists, cover art): letters, digits, `_`, `-`, `.`. */
export const musicIdSchema = z
  .string()
  .regex(/^[\w.-]{1,100}$/, { error: 'Identificativo non valido.' });

/**
 * Streaming quality, chosen per device:
 * - `original`: the file as it is (FLAC/ALAC stay lossless);
 * - `high`: MP3 320 kbps; `low`: MP3 128 kbps (mobile data). MP3 plays in every browser.
 */
export const MUSIC_QUALITIES = ['original', 'high', 'low'] as const;
export type MusicQuality = (typeof MUSIC_QUALITIES)[number];
export const musicQualitySchema = z.enum(MUSIC_QUALITIES);
export const MUSIC_QUALITY_LABELS: Record<MusicQuality, string> = {
  original: 'Originale (lossless)',
  high: 'Alta · MP3 320 kbps',
  low: 'Risparmio · MP3 128 kbps',
};

export const songSchema = z.object({
  id: z.string(),
  title: z.string(),
  artist: z.string(),
  artistId: z.string().nullable(),
  album: z.string(),
  albumId: z.string().nullable(),
  track: z.number().int().nullable(),
  disc: z.number().int().nullable(),
  year: z.number().int().nullable(),
  durationS: z.number().int(),
  coverArt: z.string().nullable(),
  /** File extension: "flac", "m4a", "mp3"… */
  suffix: z.string(),
  /** MIME type of the original file. */
  contentType: z.string(),
  bitRate: z.number().int().nullable(),
  bitDepth: z.number().int().nullable(),
  samplingRate: z.number().int().nullable(),
});
export type Song = z.infer<typeof songSchema>;

export const albumSummarySchema = z.object({
  id: z.string(),
  name: z.string(),
  artist: z.string(),
  artistId: z.string().nullable(),
  coverArt: z.string().nullable(),
  songCount: z.number().int(),
  durationS: z.number().int(),
  year: z.number().int().nullable(),
});
export type AlbumSummary = z.infer<typeof albumSummarySchema>;

export const albumSchema = albumSummarySchema.extend({
  genre: z.string().nullable(),
  songs: z.array(songSchema),
});
export type Album = z.infer<typeof albumSchema>;

export const artistSummarySchema = z.object({
  id: z.string(),
  name: z.string(),
  albumCount: z.number().int(),
  coverArt: z.string().nullable(),
});
export type ArtistSummary = z.infer<typeof artistSummarySchema>;

export const artistSchema = artistSummarySchema.extend({ albums: z.array(albumSummarySchema) });
export type Artist = z.infer<typeof artistSchema>;

export const playlistSummarySchema = z.object({
  id: z.string(),
  name: z.string(),
  songCount: z.number().int(),
  durationS: z.number().int(),
  coverArt: z.string().nullable(),
});
export type PlaylistSummary = z.infer<typeof playlistSummarySchema>;

export const playlistSchema = playlistSummarySchema.extend({ songs: z.array(songSchema) });
export type Playlist = z.infer<typeof playlistSchema>;

export const musicStatusSchema = z.object({
  /** NAVIDROME_* variables are set in .env. */
  configured: z.boolean(),
});
export type MusicStatus = z.infer<typeof musicStatusSchema>;

export const musicHomeSchema = z.object({
  /** Added most recently. */
  newest: z.array(albumSummarySchema),
  /** Played most recently. */
  recent: z.array(albumSummarySchema),
  random: z.array(albumSummarySchema),
  playlists: z.array(playlistSummarySchema),
});
export type MusicHome = z.infer<typeof musicHomeSchema>;

export const musicArtistsSchema = z.object({ artists: z.array(artistSummarySchema) });
export type MusicArtists = z.infer<typeof musicArtistsSchema>;

export const musicSearchQuerySchema = z.object({ q: z.string().trim().min(1).max(200) });

export const musicSearchSchema = z.object({
  artists: z.array(artistSummarySchema),
  albums: z.array(albumSummarySchema),
  songs: z.array(songSchema),
});
export type MusicSearch = z.infer<typeof musicSearchSchema>;

export const scrobbleSchema = z.object({
  /** false = "now playing", true = listened (counts in Navidrome's statistics). */
  submission: z.boolean(),
});
