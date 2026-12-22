import { createContext, use, useSyncExternalStore } from 'react';
import type { MusicQuality, Song } from '@qg/shared';

export function shuffled<T>(items: readonly T[]): T[] {
  const result = [...items];
  for (let i = result.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [result[i], result[j]] = [result[j] as T, result[i] as T];
  }
  return result;
}

export interface Player {
  queue: Song[];
  index: number;
  current: Song | null;
  isPlaying: boolean;
  /** Seconds the song lasts (from the library: transcoded streams do not know it). */
  durationS: number;
  quality: MusicQuality;
  /** The quality being streamed: "original" may fall back to MP3 in this browser. */
  streamingQuality: MusicQuality | null;
  volume: number;
  playSongs: (songs: Song[], startIndex?: number) => void;
  shuffleSongs: (songs: Song[]) => void;
  playNext: (songs: Song[]) => void;
  addToQueue: (songs: Song[]) => void;
  jumpTo: (index: number) => void;
  removeAt: (index: number) => void;
  /** Moves a song of the queue; the one playing goes on. */
  move: (from: number, to: number) => void;
  toggle: () => void;
  next: () => void;
  previous: () => void;
  seek: (seconds: number) => void;
  setQuality: (quality: MusicQuality) => void;
  setVolume: (volume: number) => void;
  clear: () => void;
}

/**
 * Seconds into the current song. It changes a few times a second, so it lives in a tiny store
 * outside React state: only the components showing it re-render.
 */
export class PositionStore {
  private value = 0;
  private readonly listeners = new Set<() => void>();

  get = (): number => this.value;

  set(value: number): void {
    if (value === this.value) return;
    this.value = value;
    for (const listener of this.listeners) listener();
  }

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };
}

export const PlayerContext = createContext<Player | null>(null);
export const PositionContext = createContext<PositionStore | null>(null);

export function usePlayer(): Player {
  const player = use(PlayerContext);
  if (!player) throw new Error('usePlayer outside PlayerProvider');
  return player;
}

/** Seconds into the current song (updated a few times a second: kept apart from the rest). */
export function usePlayerPosition(): number {
  const store = use(PositionContext);
  if (!store) throw new Error('usePlayerPosition outside PlayerProvider');
  return useSyncExternalStore(store.subscribe, store.get);
}
