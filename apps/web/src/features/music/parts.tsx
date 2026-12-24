import { ListEnd, ListPlus, MoreHorizontal, Music, Pause, Play } from 'lucide-react';
import { useState, type MouseEvent } from 'react';
import { Link, useNavigate } from 'react-router';
import type { AlbumSummary, Song } from '@qg/shared';
import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { qgCarryAlong } from '@/lib/qg-motion';
import { cn } from '@/lib/utils';
import { coverUrl } from './api';
import { formatAudio, formatClock } from './format';
import { usePlayer } from './player-context';
import { QGAnimatedMark } from '@/components/qg-motion';

/** Cover art, or a note icon when there is none (or it fails to load). */
export function Cover({
  coverArt,
  size,
  className,
  shared = false,
}: {
  coverArt: string | null;
  /** Requested pixel size (the image is shown smaller on screen). */
  size: number;
  className?: string;
  /** The cover of the album page: it travels there from the grid. */
  shared?: boolean;
}) {
  const [failed, setFailed] = useState(false);
  return (
    <div
      className={cn(
        'flex aspect-square shrink-0 items-center justify-center overflow-hidden rounded-md bg-muted text-muted-foreground',
        shared && 'qg-carried',
        className,
      )}
      data-cover
    >
      {coverArt && !failed ? (
        <img
          src={coverUrl(coverArt, size)}
          alt=""
          loading="lazy"
          decoding="async"
          className="size-full object-cover"
          onError={() => setFailed(true)}
        />
      ) : (
        <Music className="size-1/3" aria-hidden />
      )}
    </div>
  );
}

export function AlbumGrid({ albums, label }: { albums: AlbumSummary[]; label: string }) {
  return (
    <ul
      aria-label={label}
      className="grid grid-cols-2 gap-x-4 gap-y-5 sm:grid-cols-3 lg:grid-cols-4"
    >
      {albums.map((album) => (
        <li key={album.id}>
          <AlbumTile album={album} />
        </li>
      ))}
    </ul>
  );
}

/** What the album page can draw before its data arrives. */
export interface AlbumPreview {
  coverArt: string | null;
  name: string;
}

function AlbumTile({ album }: { album: AlbumSummary }) {
  const to = `/musica/album/${encodeURIComponent(album.id)}`;
  const navigate = useNavigate();
  const preview: AlbumPreview = { coverArt: album.coverArt, name: album.name };
  const open = (event: MouseEvent<HTMLAnchorElement>) => {
    // Anything but a plain click (a new tab, for instance) is the browser's.
    if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) {
      return;
    }
    const cover = event.currentTarget.querySelector<HTMLElement>('[data-cover]');
    const moving = qgCarryAlong(cover, async () => {
      await navigate(to, { state: preview, flushSync: true });
    });
    if (moving) event.preventDefault();
  };
  return (
    <Link
      to={to}
      state={preview}
      onClick={open}
      className="group block space-y-2 rounded-lg focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
    >
      <Cover
        coverArt={album.coverArt}
        size={300}

        className="w-full transition-opacity group-hover:opacity-90"
      />
      <span className="block">
        <span className="line-clamp-2 text-sm font-medium">{album.name}</span>
        <span className="block truncate text-xs text-muted-foreground">
          {album.artist}
          {album.year !== null && ` · ${String(album.year)}`}
        </span>
      </span>
    </Link>
  );
}

/** Play / shuffle buttons for a list of songs. */
export function PlayButtons({ songs }: { songs: Song[] }) {
  const player = usePlayer();
  if (songs.length === 0) return null;
  return (
    <div className="flex flex-wrap gap-2">
      <Button onClick={() => player.playSongs(songs)}>
        <Play aria-hidden />
        Riproduci
      </Button>
      <Button variant="outline" onClick={() => player.shuffleSongs(songs)}>
        Casuale
      </Button>
      <Button variant="ghost" onClick={() => player.addToQueue(songs)}>
        <ListPlus aria-hidden />
        In coda
      </Button>
    </div>
  );
}

/**
 * Songs of an album, a playlist or a search. A click plays the list from that song;
 * `numbered` shows track numbers (albums) instead of the artist (playlists, search).
 */
export function SongList({
  songs,
  label,
  numbered = false,
}: {
  songs: Song[];
  label: string;
  numbered?: boolean;
}) {
  const player = usePlayer();
  const multiDisc = numbered && new Set(songs.map((song) => song.disc ?? 1)).size > 1;
  return (
    <ol aria-label={label} className="divide-y rounded-xl border">
      {songs.map((song, index) => {
        const isCurrent = player.current?.id === song.id;
        const firstOfDisc =
          multiDisc && (index === 0 || songs[index - 1]?.disc !== song.disc) && song.disc !== null;
        return (
          <li key={`${song.id}-${String(index)}`}>
            {firstOfDisc && (
              <p className="bg-muted/50 px-3 py-1.5 text-xs font-medium text-muted-foreground">
                Disco {String(song.disc)}
              </p>
            )}
            <div className={cn('flex items-center gap-2 pr-1', isCurrent && 'bg-accent/40')}>
              <button
                type="button"
                onClick={() => (isCurrent ? player.toggle() : player.playSongs(songs, index))}
                className="flex min-w-0 flex-1 items-center gap-3 px-3 py-2.5 text-left focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none focus-visible:ring-inset"
                aria-label={`${isCurrent && player.isPlaying ? 'Metti in pausa' : 'Riproduci'} ${song.title}`}
              >
                <span className="w-6 shrink-0 text-center text-sm text-muted-foreground qg-num">
                  {isCurrent ? (
                    player.isPlaying ? (
                      <Pause className="mx-auto size-4 text-foreground" aria-hidden />
                    ) : (
                      <Play className="mx-auto size-4 text-foreground" aria-hidden />
                    )
                  ) : numbered && song.track !== null ? (
                    song.track
                  ) : (
                    index + 1
                  )}
                </span>
                <span className="min-w-0 flex-1">
                  <span className={cn('block truncate text-sm', isCurrent && 'font-medium')}>
                    {song.title}
                  </span>
                  <span className="block truncate text-xs text-muted-foreground">
                    {numbered ? formatAudio(song) : `${song.artist} · ${song.album}`}
                  </span>
                </span>
                <span className="shrink-0 text-xs text-muted-foreground qg-num">
                  {formatClock(song.durationS)}
                </span>
              </button>
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button variant="ghost" size="icon" aria-label={`Altro per ${song.title}`}>
                    <MoreHorizontal aria-hidden />
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end">
                  <DropdownMenuItem onSelect={() => player.playNext([song])}>
                    <ListEnd aria-hidden />
                    Riproduci dopo
                  </DropdownMenuItem>
                  <DropdownMenuItem onSelect={() => player.addToQueue([song])}>
                    <ListPlus aria-hidden />
                    Aggiungi alla coda
                  </DropdownMenuItem>
                  {song.albumId !== null && !numbered && (
                    <DropdownMenuItem asChild>
                      <Link to={`/musica/album/${encodeURIComponent(song.albumId)}`}>
                        <Music aria-hidden />
                        Vai all’album
                      </Link>
                    </DropdownMenuItem>
                  )}
                </DropdownMenuContent>
              </DropdownMenu>
            </div>
          </li>
        );
      })}
    </ol>
  );
}

export function LoadingGrid() {
  return (
    <div role="status" aria-label="Caricamento in corso" className="flex justify-center py-10">
      <QGAnimatedMark variant="loader" size={24} />
    </div>
  );
}
