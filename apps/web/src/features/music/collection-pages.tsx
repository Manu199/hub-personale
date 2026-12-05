import { ArrowLeft } from 'lucide-react';
import { Link, useParams } from 'react-router';
import { QueryState } from '@/components/query-state';
import { Button } from '@/components/ui/button';
import { useAlbum, useArtist, usePlaylist } from './api';
import { formatTotal } from './format';
import { AlbumGrid, Cover, LoadingGrid, PlayButtons, SongList } from './parts';

function BackToMusic() {
  return (
    <Button variant="ghost" size="sm" asChild className="-ml-2">
      <Link to="/musica">
        <ArrowLeft aria-hidden />
        Musica
      </Link>
    </Button>
  );
}

function songsLabel(count: number, durationS: number): string {
  const songs = count === 1 ? '1 brano' : `${String(count)} brani`;
  return durationS > 0 ? `${songs} · ${formatTotal(durationS)}` : songs;
}

export function AlbumPage() {
  const { id = '' } = useParams();
  const album = useAlbum(id);
  return (
    <div className="space-y-6">
      <BackToMusic />
      <QueryState query={album} label="l’album" skeleton={<LoadingGrid />}>
        {(data) => (
          <>
            <header className="flex flex-col gap-4 sm:flex-row sm:items-end">
              <Cover coverArt={data.coverArt} size={600} className="w-48 shadow-sm sm:w-56" />
              <div className="min-w-0 space-y-3">
                <div className="space-y-1">
                  <h1 className="text-2xl font-semibold tracking-tight">{data.name}</h1>
                  <p className="text-sm">
                    {data.artistId === null ? (
                      data.artist
                    ) : (
                      <Link
                        to={`/musica/artista/${encodeURIComponent(data.artistId)}`}
                        className="font-medium hover:underline"
                      >
                        {data.artist}
                      </Link>
                    )}
                  </p>
                  <p className="text-xs text-muted-foreground">
                    {[
                      data.year === null ? null : String(data.year),
                      data.genre,
                      songsLabel(data.songs.length, data.durationS),
                    ]
                      .filter(Boolean)
                      .join(' · ')}
                  </p>
                </div>
                <PlayButtons songs={data.songs} />
              </div>
            </header>
            {data.songs.length === 0 ? (
              <p className="text-sm text-muted-foreground">Questo album non ha brani.</p>
            ) : (
              <SongList songs={data.songs} label={`Brani di ${data.name}`} numbered />
            )}
          </>
        )}
      </QueryState>
    </div>
  );
}

export function ArtistPage() {
  const { id = '' } = useParams();
  const artist = useArtist(id);
  return (
    <div className="space-y-6">
      <BackToMusic />
      <QueryState query={artist} label="l’artista" skeleton={<LoadingGrid />}>
        {(data) => (
          <>
            <header className="flex items-center gap-4">
              <Cover coverArt={data.coverArt} size={300} className="size-20 rounded-full" />
              <div className="space-y-1">
                <h1 className="text-2xl font-semibold tracking-tight">{data.name}</h1>
                <p className="text-sm text-muted-foreground">
                  {data.albums.length === 1 ? '1 album' : `${String(data.albums.length)} album`}
                </p>
              </div>
            </header>
            <AlbumGrid albums={data.albums} label={`Album di ${data.name}`} />
          </>
        )}
      </QueryState>
    </div>
  );
}

export function PlaylistPage() {
  const { id = '' } = useParams();
  const playlist = usePlaylist(id);
  return (
    <div className="space-y-6">
      <BackToMusic />
      <QueryState query={playlist} label="la playlist" skeleton={<LoadingGrid />}>
        {(data) => (
          <>
            <header className="space-y-3">
              <div className="space-y-1">
                <h1 className="text-2xl font-semibold tracking-tight">{data.name}</h1>
                <p className="text-xs text-muted-foreground">
                  {songsLabel(data.songs.length, data.durationS)}
                </p>
              </div>
              <PlayButtons songs={data.songs} />
            </header>
            {data.songs.length === 0 ? (
              <p className="text-sm text-muted-foreground">La playlist è vuota.</p>
            ) : (
              <SongList songs={data.songs} label={`Brani di ${data.name}`} />
            )}
          </>
        )}
      </QueryState>
    </div>
  );
}
