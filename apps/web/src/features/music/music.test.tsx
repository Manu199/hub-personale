import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Album, MusicHome, Song } from '@qg/shared';
import { findCall, jsonResponse, loggedInApi, renderRoute } from '@/test/render';
import { formatAudio, formatClock, formatTotal } from './format';

function song(overrides: Partial<Song> = {}): Song {
  return {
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
    ...overrides,
  };
}

const ALBUM: Album = {
  id: 'album1',
  name: 'Riva',
  artist: 'I Ciottoli',
  artistId: 'artist1',
  coverArt: 'al-album1',
  songCount: 2,
  durationS: 439,
  year: 2024,
  genre: 'Indie',
  songs: [
    song(),
    song({
      id: 'song2',
      title: 'Vento',
      track: 2,
      durationS: 198,
      suffix: 'm4a',
      contentType: 'audio/mp4',
      bitDepth: 16,
      samplingRate: 44100,
    }),
  ],
};

const HOME: MusicHome = {
  newest: [
    {
      id: 'album1',
      name: 'Riva',
      artist: 'I Ciottoli',
      artistId: 'artist1',
      coverArt: 'al-album1',
      songCount: 2,
      durationS: 439,
      year: 2024,
    },
  ],
  recent: [],
  random: [],
  playlists: [{ id: 'pl1', name: 'Corsa', songCount: 1, durationS: 241, coverArt: null }],
};

/** happy-dom has no media pipeline: playing just fires the events a browser would. */
beforeEach(() => {
  vi.spyOn(HTMLMediaElement.prototype, 'play').mockImplementation(function (
    this: HTMLMediaElement,
  ) {
    Object.defineProperty(this, 'paused', { value: false, configurable: true });
    this.dispatchEvent(new Event('play'));
    return Promise.resolve();
  });
  vi.spyOn(HTMLMediaElement.prototype, 'pause').mockImplementation(function (
    this: HTMLMediaElement,
  ) {
    Object.defineProperty(this, 'paused', { value: true, configurable: true });
    this.dispatchEvent(new Event('pause'));
  });
  // Like Chrome: FLAC yes, ALAC no.
  vi.spyOn(HTMLMediaElement.prototype, 'canPlayType').mockImplementation((type: string) =>
    type.includes('alac') ? '' : 'maybe',
  );
});

afterEach(() => {
  vi.restoreAllMocks();
});

function audio(): HTMLAudioElement {
  const element = document.querySelector('audio');
  if (!element) throw new Error('no <audio>');
  return element;
}

const ok = () => jsonResponse({ ok: true });

describe('music format', () => {
  it('formats clocks, totals and audio formats', () => {
    expect(formatClock(65)).toBe('1:05');
    expect(formatClock(3725)).toBe('1:02:05');
    expect(formatTotal(439)).toBe('7 min');
    expect(formatTotal(4500)).toBe('1 h 15 min');
    expect(formatAudio(song())).toBe('FLAC 24 bit/96 kHz');
    expect(
      formatAudio(song({ suffix: 'mp3', bitDepth: null, samplingRate: null, bitRate: 320 })),
    ).toBe('MP3 320 kbps');
    expect(formatAudio(song({ samplingRate: 44100, bitDepth: 16 }))).toBe('FLAC 16 bit/44,1 kHz');
  });
});

describe('music page', () => {
  it('explains how to connect Navidrome', async () => {
    loggedInApi({ 'GET /api/music/status': jsonResponse({ configured: false }) });
    renderRoute('/musica');
    expect(await screen.findByText('Navidrome non è collegato')).toBeInTheDocument();
    expect(screen.getByText(/NAVIDROME_URL/)).toBeInTheDocument();
  });

  it('shows the library and searches it', async () => {
    loggedInApi({
      'GET /api/music/status': jsonResponse({ configured: true }),
      'GET /api/music/home': jsonResponse(HOME),
      'GET /api/music/search': (_init, url) =>
        jsonResponse({
          artists: [],
          albums: [],
          songs: url.searchParams.get('q') === 'vento' ? [ALBUM.songs[1]] : [],
        }),
    });
    renderRoute('/musica');
    const newest = await screen.findByRole('list', { name: 'Aggiunti di recente' });
    expect(within(newest).getByRole('link', { name: /Riva/ })).toHaveAttribute(
      'href',
      '/musica/album/album1',
    );
    expect(screen.getByRole('link', { name: /Corsa/ })).toHaveAttribute(
      'href',
      '/musica/playlist/pl1',
    );

    await userEvent.type(screen.getByRole('searchbox', { name: 'Cerca nella musica' }), 'vento');
    const songs = await screen.findByRole('list', { name: 'Brani trovati' });
    expect(within(songs).getByText('Vento')).toBeInTheDocument();
  });
});

describe('player', () => {
  function albumApi() {
    return loggedInApi({
      'GET /api/music/albums/album1': jsonResponse(ALBUM),
      'POST /api/music/scrobble/song1': ok(),
      'POST /api/music/scrobble/song2': ok(),
    });
  }

  it('plays an album in the original quality and moves through the queue', async () => {
    const fetchMock = albumApi();
    renderRoute('/musica/album/album1');
    const tracks = await screen.findByRole('list', { name: 'Brani di Riva' });
    expect(within(tracks).getByText('FLAC 24 bit/96 kHz')).toBeInTheDocument();

    await userEvent.click(screen.getByRole('button', { name: /^Riproduci$/ }));
    const bar = await screen.findByRole('region', { name: 'Lettore musicale' });
    expect(within(bar).getByText('Lago di sera')).toBeInTheDocument();
    expect(audio().getAttribute('src')).toBe('/api/music/stream/song1?quality=original');
    expect(within(bar).getByRole('button', { name: 'Pausa' })).toBeInTheDocument();
    await waitFor(() => {
      expect(findCall(fetchMock, 'POST', '/api/music/scrobble/song1')?.body).toEqual({
        submission: false,
      });
    });

    // This "browser" cannot decode ALAC: the second song arrives as MP3 320.
    audio().dispatchEvent(new Event('ended'));
    await waitFor(() => {
      expect(within(bar).getByText('Vento')).toBeInTheDocument();
      // Set by an effect, just after the title is on screen.
      expect(audio().getAttribute('src')).toBe('/api/music/stream/song2?quality=high');
    });

    await userEvent.click(within(bar).getByRole('button', { name: 'Pausa' }));
    expect(within(bar).getByRole('button', { name: 'Riproduci' })).toBeInTheDocument();
  });

  it('seeks a converted stream by asking Navidrome to start from that second', async () => {
    albumApi();
    localStorage.setItem('qg.music.quality', JSON.stringify('low'));
    renderRoute('/musica/album/album1');
    await userEvent.click(await screen.findByRole('button', { name: 'Riproduci Lago di sera' }));
    expect(audio().getAttribute('src')).toBe('/api/music/stream/song1?quality=low');
    const slider = await screen.findByRole('slider', { name: 'Posizione nel brano' });
    // A range input has no typing: set it like a drag would.
    slider.focus();
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set?.call(slider, '120');
    slider.dispatchEvent(new Event('input', { bubbles: true }));
    slider.dispatchEvent(new Event('change', { bubbles: true }));
    await waitFor(() => {
      expect(audio().getAttribute('src')).toBe('/api/music/stream/song1?quality=low&offset=120');
    });
  });

  it('queues songs and changes the quality from the queue dialog', async () => {
    albumApi();
    renderRoute('/musica/album/album1');
    await userEvent.click(await screen.findByRole('button', { name: 'Riproduci Vento' }));
    await userEvent.click(screen.getByRole('button', { name: 'Altro per Lago di sera' }));
    await userEvent.click(await screen.findByRole('menuitem', { name: /Aggiungi alla coda/ }));

    audio().dispatchEvent(new Event('loadedmetadata'));
    await userEvent.click(screen.getByRole('button', { name: 'Coda e qualità' }));
    const queue = await screen.findByRole('list', { name: 'Brani in coda' });
    // The whole album from «Vento», then the song added at the end.
    expect(
      within(queue)
        .getAllByRole('listitem')
        .map((item) => item.textContent),
    ).toEqual([
      expect.stringContaining('Lago di sera'),
      expect.stringContaining('Vento'),
      expect.stringContaining('Lago di sera'),
    ]);
    expect(within(queue).getByRole('button', { current: true })).toHaveTextContent('Vento');
    expect(screen.getByText(/non sa riprodurre il file originale/)).toBeInTheDocument();

    await userEvent.click(screen.getByRole('combobox', { name: 'Qualità su questo dispositivo' }));
    await userEvent.click(await screen.findByRole('option', { name: /Risparmio/ }));
    expect(JSON.parse(localStorage.getItem('qg.music.quality') ?? 'null')).toBe('low');
    await waitFor(() => {
      expect(audio().getAttribute('src')).toBe('/api/music/stream/song2?quality=low');
    });

    await userEvent.click(screen.getByRole('button', { name: 'Togli Vento dalla coda' }));
    await waitFor(() => {
      expect(audio().getAttribute('src')).toBe('/api/music/stream/song1?quality=low');
    });
  });
});
