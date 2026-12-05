import type { Song } from '@qg/shared';

/** Track clock: 65 → "1:05", 3725 → "1:02:05". */
export function formatClock(totalSeconds: number): string {
  const s = Number.isFinite(totalSeconds) && totalSeconds > 0 ? Math.floor(totalSeconds) : 0;
  const hours = Math.floor(s / 3600);
  const minutes = Math.floor((s % 3600) / 60);
  const seconds = String(s % 60).padStart(2, '0');
  return hours > 0
    ? `${String(hours)}:${String(minutes).padStart(2, '0')}:${seconds}`
    : `${String(minutes)}:${seconds}`;
}

/** Album length: 2400 → "40 min", 4500 → "1 h 15 min". */
export function formatTotal(totalSeconds: number): string {
  const minutes = Math.round(totalSeconds / 60);
  if (minutes < 60) return `${String(minutes)} min`;
  const rest = minutes % 60;
  return rest === 0
    ? `${String(Math.floor(minutes / 60))} h`
    : `${String(Math.floor(minutes / 60))} h ${String(rest)} min`;
}

const LOSSLESS = new Set(['flac', 'alac', 'wav', 'aiff', 'aif', 'ape', 'wv', 'dsf', 'dff']);

/** "FLAC 24 bit/96 kHz", "MP3 320 kbps", "M4A". */
export function formatAudio(song: Pick<Song, 'suffix' | 'bitDepth' | 'samplingRate' | 'bitRate'>) {
  const name = song.suffix.toUpperCase() || 'Audio';
  if (song.bitDepth !== null && song.samplingRate !== null) {
    const khz = song.samplingRate / 1000;
    return `${name} ${String(song.bitDepth)} bit/${khz.toLocaleString('it-IT')} kHz`;
  }
  if (!LOSSLESS.has(song.suffix) && song.bitRate !== null) {
    return `${name} ${String(song.bitRate)} kbps`;
  }
  return name;
}
