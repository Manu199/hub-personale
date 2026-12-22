import { useEffect, useReducer, useRef, useState, type ReactNode } from 'react';
import { toast } from 'sonner';
import { MUSIC_QUALITIES, type MusicQuality, type Song } from '@qg/shared';
import { moved } from '@/lib/moved';
import { usePersistentState } from '@/lib/use-persistent-state';
import { coverUrl, scrobble, streamUrl } from './api';
import {
  PlayerContext,
  PositionContext,
  PositionStore,
  shuffled,
  type Player,
} from './player-context';

/**
 * The music player: one <audio> element for the whole app (it lives in the app shell, so the
 * music keeps playing while you move between pages), a queue, the per-device quality and the
 * Media Session (lock screen, headphones, car).
 */

interface Source {
  song: Song;
  quality: MusicQuality;
  /** Where to start, in seconds. */
  offsetS: number;
  autoplay: boolean;
  /** Changes for every new song (not for a reload of the same one): one scrobble per play. */
  playId: number;
}

interface QueueState {
  queue: Song[];
  index: number;
  source: Source | null;
  plays: number;
}

type Action =
  | { type: 'play'; songs: Song[]; start: number; quality: MusicQuality }
  | { type: 'insert'; songs: Song[]; next: boolean; quality: MusicQuality }
  | { type: 'jump'; index: number; quality: MusicQuality }
  | { type: 'step'; delta: 1 | -1; quality: MusicQuality }
  | { type: 'ended'; quality: MusicQuality }
  | { type: 'remove'; index: number; quality: MusicQuality }
  | { type: 'move'; from: number; to: number }
  | { type: 'reload'; quality: MusicQuality; offsetS: number; autoplay: boolean }
  | { type: 'clear' };

const EMPTY: QueueState = { queue: [], index: -1, source: null, plays: 0 };

function start(state: QueueState, queue: Song[], index: number, quality: MusicQuality) {
  const song = queue[index];
  if (!song) return { ...state, queue, index: -1, source: null };
  const plays = state.plays + 1;
  return {
    queue,
    index,
    plays,
    source: { song, quality, offsetS: 0, autoplay: true, playId: plays },
  };
}

function reducer(state: QueueState, action: Action): QueueState {
  switch (action.type) {
    case 'play':
      return start(state, action.songs, action.start, action.quality);
    case 'insert': {
      if (state.source === null || state.queue.length === 0) {
        return start(state, action.songs, 0, action.quality);
      }
      const at = action.next ? state.index + 1 : state.queue.length;
      const queue = [...state.queue.slice(0, at), ...action.songs, ...state.queue.slice(at)];
      return { ...state, queue };
    }
    case 'jump':
      return start(state, state.queue, action.index, action.quality);
    case 'step': {
      const index = state.index + action.delta;
      if (index < 0 || index >= state.queue.length) return state;
      return start(state, state.queue, index, action.quality);
    }
    case 'ended': {
      if (state.index + 1 < state.queue.length) {
        return start(state, state.queue, state.index + 1, action.quality);
      }
      // End of the queue: back to the start of the last song, stopped.
      if (!state.source) return state;
      return { ...state, source: { ...state.source, offsetS: 0, autoplay: false } };
    }
    case 'remove': {
      const queue = state.queue.filter((_, index) => index !== action.index);
      if (action.index > state.index) return { ...state, queue };
      if (action.index < state.index) return { ...state, queue, index: state.index - 1 };
      // The song playing was removed: the next one takes its place.
      if (queue.length === 0) return EMPTY;
      return start(state, queue, Math.min(action.index, queue.length - 1), action.quality);
    }
    case 'move': {
      const order = moved([...state.queue.keys()], action.from, action.to - action.from);
      return {
        ...state,
        queue: order.flatMap((index) => state.queue[index] ?? []),
        index: order.indexOf(state.index),
      };
    }
    case 'reload':
      if (!state.source) return state;
      return {
        ...state,
        source: {
          ...state.source,
          quality: action.quality,
          offsetS: action.offsetS,
          autoplay: action.autoplay,
        },
      };
    case 'clear':
      return EMPTY;
  }
}

/** Starts playback; a refusal (autoplay rules, no click yet) just leaves the play button. */
function startPlayback(audio: HTMLAudioElement): void {
  audio.play().catch(() => undefined);
}

/** A song counts as listened after half of it, or four minutes (Last.fm's rule). */
function listenedAfter(song: Song): number {
  return Math.min(240, Math.max(1, song.durationS / 2));
}

/**
 * The quality actually requested: the original file only if this browser can decode it (Chrome
 * and Firefox play FLAC but not ALAC; Safari plays both), otherwise MP3 320.
 */
function playableQuality(audio: HTMLAudioElement, song: Song, wanted: MusicQuality): MusicQuality {
  if (wanted !== 'original') return wanted;
  const type =
    song.suffix === 'm4a' && song.bitDepth !== null
      ? 'audio/mp4; codecs="alac"'
      : song.suffix === 'flac'
        ? 'audio/flac'
        : song.contentType;
  return audio.canPlayType(type) === '' ? 'high' : 'original';
}

const isQuality = (value: unknown) => MUSIC_QUALITIES.includes(value as MusicQuality);
const isVolume = (value: unknown) => typeof value === 'number' && value >= 0 && value <= 1;

export function PlayerProvider({ children }: { children: ReactNode }) {
  const audioRef = useRef<HTMLAudioElement>(null);
  const [state, dispatch] = useReducer(reducer, EMPTY);
  const [quality, saveQuality] = usePersistentState<MusicQuality>(
    'qg.music.quality',
    'original',
    isQuality,
  );
  const [volume, saveVolume] = usePersistentState('qg.music.volume', 1, isVolume);
  const [positions] = useState(() => new PositionStore());
  const [isPlaying, setIsPlaying] = useState(false);
  const [streamingQuality, setStreamingQuality] = useState<MusicQuality | null>(null);
  /** Seconds already skipped by the server (transcoded streams restart at an offset). */
  const offsetRef = useRef(0);
  const loadedRef = useRef<{ quality: MusicQuality; playId: number } | null>(null);
  const pendingSeekRef = useRef(0);
  const scrobbledRef = useRef({ nowPlaying: 0, listened: 0 });
  const { source } = state;
  const current = source?.song ?? null;

  useEffect(() => {
    const audio = audioRef.current;
    if (!audio) return;
    if (!source) {
      audio.pause();
      audio.removeAttribute('src');
      loadedRef.current = null;
      offsetRef.current = 0;
      positions.set(0);
      return;
    }
    const actual = playableQuality(audio, source.song, source.quality);
    const original = actual === 'original';
    loadedRef.current = { quality: actual, playId: source.playId };
    offsetRef.current = original ? 0 : source.offsetS;
    pendingSeekRef.current = original ? source.offsetS : 0;
    audio.src = streamUrl(source.song.id, actual, original ? 0 : source.offsetS);
    if (source.autoplay) {
      startPlayback(audio);
    }
    if (scrobbledRef.current.nowPlaying !== source.playId) {
      scrobbledRef.current.nowPlaying = source.playId;
      scrobble(source.song.id, false).catch(() => undefined);
    }
  }, [source, positions]);

  useEffect(() => {
    if (audioRef.current) audioRef.current.volume = volume;
  }, [volume]);

  const positionNow = () => offsetRef.current + (audioRef.current?.currentTime ?? 0);

  const seek = (seconds: number) => {
    const audio = audioRef.current;
    const loaded = loadedRef.current;
    if (!audio || !loaded || !current) return;
    const target = Math.max(0, Math.min(seconds, current.durationS));
    if (loaded.quality === 'original') {
      audio.currentTime = target;
    } else {
      // A converted stream cannot jump by bytes: Navidrome starts a new one from that second.
      dispatch({
        type: 'reload',
        quality: loaded.quality,
        offsetS: target,
        autoplay: !audio.paused,
      });
    }
    positions.set(target);
  };

  const player: Player = {
    queue: state.queue,
    index: state.index,
    current,
    isPlaying,
    durationS: current?.durationS ?? 0,
    quality,
    streamingQuality,
    volume,
    playSongs: (songs, startIndex = 0) => {
      dispatch({ type: 'play', songs, start: startIndex, quality });
    },
    shuffleSongs: (songs) => {
      dispatch({ type: 'play', songs: shuffled(songs), start: 0, quality });
    },
    playNext: (songs) => {
      dispatch({ type: 'insert', songs, next: true, quality });
      toast.success(songs.length === 1 ? 'Riprodotto dopo questo brano.' : 'In coda subito dopo.');
    },
    addToQueue: (songs) => {
      dispatch({ type: 'insert', songs, next: false, quality });
      toast.success(
        songs.length === 1 ? 'Aggiunto alla coda.' : `${String(songs.length)} brani in coda.`,
      );
    },
    jumpTo: (index) => dispatch({ type: 'jump', index, quality }),
    removeAt: (index) => dispatch({ type: 'remove', index, quality }),
    move: (from, to) => dispatch({ type: 'move', from, to }),
    toggle: () => {
      const audio = audioRef.current;
      if (!audio || !current) return;
      if (audio.paused) startPlayback(audio);
      else audio.pause();
    },
    next: () => dispatch({ type: 'step', delta: 1, quality }),
    previous: () => {
      if (positionNow() > 3 || state.index === 0) seek(0);
      else dispatch({ type: 'step', delta: -1, quality });
    },
    seek,
    setQuality: (next) => {
      saveQuality(next);
      const audio = audioRef.current;
      if (audio && current) {
        dispatch({
          type: 'reload',
          quality: next,
          offsetS: Math.floor(positionNow()),
          autoplay: !audio.paused,
        });
      }
    },
    setVolume: saveVolume,
    clear: () => dispatch({ type: 'clear' }),
  };

  // Lock screen, headphones and car controls call the latest player.
  const playerRef = useRef(player);
  useEffect(() => {
    playerRef.current = player;
  });

  useEffect(() => {
    if (!('mediaSession' in navigator)) return;
    const session = navigator.mediaSession;
    const handlers: [MediaSessionAction, MediaSessionActionHandler][] = [
      ['play', () => playerRef.current.toggle()],
      ['pause', () => playerRef.current.toggle()],
      ['previoustrack', () => playerRef.current.previous()],
      ['nexttrack', () => playerRef.current.next()],
      ['seekto', (details) => playerRef.current.seek(details.seekTime ?? 0)],
    ];
    for (const [action, handler] of handlers) {
      try {
        session.setActionHandler(action, handler);
      } catch {
        // Not supported by this browser.
      }
    }
    return () => {
      for (const [action] of handlers) {
        try {
          session.setActionHandler(action, null);
        } catch {
          // Not supported by this browser.
        }
      }
    };
  }, []);

  useEffect(() => {
    if (!('mediaSession' in navigator) || typeof MediaMetadata === 'undefined') return;
    navigator.mediaSession.metadata = current
      ? new MediaMetadata({
          title: current.title,
          artist: current.artist,
          album: current.album,
          artwork: current.coverArt
            ? [256, 512].map((size) => ({
                src: new URL(coverUrl(current.coverArt ?? '', size), window.location.href).href,
                sizes: `${String(size)}x${String(size)}`,
              }))
            : [],
        })
      : null;
  }, [current]);

  const onTimeUpdate = () => {
    const loaded = loadedRef.current;
    if (!current || !loaded) return;
    const now = positionNow();
    positions.set(now);
    if (scrobbledRef.current.listened !== loaded.playId && now >= listenedAfter(current)) {
      scrobbledRef.current.listened = loaded.playId;
      scrobble(current.id, true).catch(() => undefined);
    }
    if ('mediaSession' in navigator && current.durationS > 0) {
      try {
        navigator.mediaSession.setPositionState({
          duration: current.durationS,
          position: Math.min(now, current.durationS),
          playbackRate: 1,
        });
      } catch {
        // Not supported by this browser.
      }
    }
  };

  const onError = () => {
    const audio = audioRef.current;
    const loaded = loadedRef.current;
    if (!audio?.getAttribute('src') || !loaded || !current) return;
    if (loaded.quality === 'original') {
      // The browser could not decode the original file after all: try the MP3 version.
      dispatch({
        type: 'reload',
        quality: 'high',
        offsetS: Math.floor(positionNow()),
        autoplay: true,
      });
      return;
    }
    toast.error(`Impossibile riprodurre «${current.title}». Controlla che Navidrome sia acceso.`);
    setIsPlaying(false);
  };

  return (
    <PlayerContext value={player}>
      <PositionContext value={positions}>
        {children}
        {/* eslint-disable-next-line jsx-a11y-x/media-has-caption -- music, no captions exist */}
        <audio
          ref={audioRef}
          preload="auto"
          hidden
          onTimeUpdate={onTimeUpdate}
          onLoadedMetadata={() => {
            const audio = audioRef.current;
            if (audio && pendingSeekRef.current > 0) {
              audio.currentTime = pendingSeekRef.current;
              pendingSeekRef.current = 0;
            }
            setStreamingQuality(loadedRef.current?.quality ?? null);
          }}
          onPlay={() => setIsPlaying(true)}
          onPause={() => setIsPlaying(false)}
          onEnded={() => dispatch({ type: 'ended', quality })}
          onError={onError}
        />
      </PositionContext>
    </PlayerContext>
  );
}
