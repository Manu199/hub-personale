import { Search, Settings2 } from 'lucide-react';
import { useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import type { AlbumSummary, MusicHome } from '@qg/shared';
import { QueryState } from '@/components/query-state';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Input } from '@/components/ui/input';
import { useDebounced } from '@/lib/use-debounced';
import { cn } from '@/lib/utils';
import { useArtists, useMusicHome, useMusicSearch, useMusicStatus } from './api';
import { AlbumGrid, Cover, LoadingGrid, SongList } from './parts';
import { QGAnimatedMark } from '@/components/qg-motion';

type View = 'home' | 'artists';

export function MusicPage() {
  const status = useMusicStatus();
  const [searchParams, setSearchParams] = useSearchParams();
  const [text, setText] = useState(searchParams.get('q') ?? '');
  const query = useDebounced(text.trim(), 300);
  const view: View = searchParams.get('vista') === 'artisti' ? 'artists' : 'home';
  const configured = status.data?.configured === true;

  const setView = (next: View) =>
    setSearchParams(next === 'artists' ? { vista: 'artisti' } : {}, { replace: true });

  return (
    <div className="space-y-6">
      <header className="space-y-1">
        <h1 className="text-2xl font-semibold tracking-tight">Musica</h1>
        <p className="text-sm text-muted-foreground">
          La tua libreria su Navidrome, anche in qualità originale.
        </p>
      </header>

      <QueryState query={status} label="la musica" skeleton={<LoadingGrid />}>
        {(data) =>
          !data.configured ? (
            <NotConfigured />
          ) : (
            <div className="space-y-6">
              <div className="relative">
                <Search
                  className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground"
                  aria-hidden
                />
                <Input
                  type="search"
                  value={text}
                  onChange={(event) => setText(event.target.value)}
                  placeholder="Cerca artisti, album, brani…"
                  aria-label="Cerca nella musica"
                  className="pl-9"
                />
              </div>
              {query !== '' ? (
                <SearchResults query={query} />
              ) : (
                <>
                  <div role="tablist" aria-label="Vista" className="flex gap-2">
                    {(
                      [
                        ['home', 'Per te'],
                        ['artists', 'Artisti'],
                      ] as const
                    ).map(([id, label]) => (
                      <button
                        key={id}
                        type="button"
                        role="tab"
                        aria-selected={view === id}
                        onClick={() => setView(id)}
                        className={cn(
                          'rounded-full border px-3 py-1 text-sm transition-colors focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none',
                          view === id
                            ? 'border-primary bg-primary text-primary-foreground'
                            : 'text-muted-foreground hover:text-foreground',
                        )}
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                  {view === 'home' ? (
                    <HomeView enabled={configured} />
                  ) : (
                    <ArtistsView enabled={configured} />
                  )}
                </>
              )}
            </div>
          )
        }
      </QueryState>
    </div>
  );
}

function NotConfigured() {
  return (
    <Alert>
      <Settings2 aria-hidden />
      <AlertTitle>Navidrome non è collegato</AlertTitle>
      <AlertDescription>
        <p>
          Crea in Navidrome un utente dedicato (non amministratore), poi scrivi nel file .env del
          server NAVIDROME_URL, NAVIDROME_USER e NAVIDROME_PASSWORD e riavvia QG.
        </p>
      </AlertDescription>
    </Alert>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  const id = `music-${title.toLowerCase().replace(/\W+/g, '-')}`;
  return (
    <section className="space-y-3" aria-labelledby={id}>
      <h2 id={id} className="text-lg font-medium">
        {title}
      </h2>
      {children}
    </section>
  );
}

function HomeView({ enabled }: { enabled: boolean }) {
  const home = useMusicHome(enabled);
  return (
    <QueryState query={home} label="la libreria" skeleton={<LoadingGrid />}>
      {(data) => <HomeSections data={data} />}
    </QueryState>
  );
}

function HomeSections({ data }: { data: MusicHome }) {
  const sections: [string, AlbumSummary[]][] = [
    ['Ascoltati di recente', data.recent],
    ['Aggiunti di recente', data.newest],
    ['Scelti a caso', data.random],
  ];
  if (data.newest.length === 0 && data.playlists.length === 0) {
    return (
      <div className="flex flex-col items-center gap-3 rounded-xl border border-dashed px-4 py-10 text-center text-sm text-muted-foreground">
        <QGAnimatedMark variant="idle" size={36} />
        <p>
          La libreria è vuota. Carica gli album nella cartella Musica di Nextcloud: compaiono qui
          dopo pochi secondi.
        </p>
      </div>
    );
  }
  return (
    <div className="space-y-8">
      {data.playlists.length > 0 && (
        <Section title="Playlist">
          <ul aria-label="Playlist" className="grid gap-2 sm:grid-cols-2">
            {data.playlists.map((playlist) => (
              <li key={playlist.id}>
                <Link
                  to={`/musica/playlist/${encodeURIComponent(playlist.id)}`}
                  className="flex items-center gap-3 rounded-lg border bg-card p-2 hover:bg-accent/50 focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
                >
                  <Cover coverArt={playlist.coverArt} size={96} className="size-12" />
                  <span className="min-w-0">
                    <span className="block truncate text-sm font-medium">{playlist.name}</span>
                    <span className="block text-xs text-muted-foreground">
                      {playlist.songCount === 1 ? '1 brano' : `${String(playlist.songCount)} brani`}
                    </span>
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </Section>
      )}
      {sections
        .filter(([, albums]) => albums.length > 0)
        .map(([title, albums]) => (
          <Section key={title} title={title}>
            <AlbumGrid albums={albums} label={title} />
          </Section>
        ))}
    </div>
  );
}

function ArtistsView({ enabled }: { enabled: boolean }) {
  const artists = useArtists(enabled);
  return (
    <QueryState query={artists} label="gli artisti" skeleton={<LoadingGrid />}>
      {(data) =>
        data.artists.length === 0 ? (
          <p className="text-sm text-muted-foreground">Nessun artista nella libreria.</p>
        ) : (
          <ul aria-label="Artisti" className="divide-y rounded-xl border">
            {data.artists.map((artist) => (
              <li key={artist.id}>
                <Link
                  to={`/musica/artista/${encodeURIComponent(artist.id)}`}
                  className="flex items-center gap-3 px-3 py-2 hover:bg-accent/50 focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none focus-visible:ring-inset"
                >
                  <Cover coverArt={artist.coverArt} size={96} className="size-10 rounded-full" />
                  <span className="min-w-0 flex-1 truncate text-sm font-medium">{artist.name}</span>
                  <span className="text-xs text-muted-foreground">
                    {artist.albumCount === 1 ? '1 album' : `${String(artist.albumCount)} album`}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        )
      }
    </QueryState>
  );
}

function SearchResults({ query }: { query: string }) {
  const search = useMusicSearch(query);
  return (
    <QueryState query={search} label="i risultati" skeleton={<LoadingGrid />}>
      {(data) =>
        data.artists.length + data.albums.length + data.songs.length === 0 ? (
          <p className="text-sm text-muted-foreground">Nessun risultato per «{query}».</p>
        ) : (
          <div className="space-y-8">
            {data.artists.length > 0 && (
              <Section title="Artisti">
                <ul aria-label="Artisti trovati" className="flex flex-wrap gap-2">
                  {data.artists.map((artist) => (
                    <li key={artist.id}>
                      <Link
                        to={`/musica/artista/${encodeURIComponent(artist.id)}`}
                        className="inline-flex items-center rounded-full border px-3 py-1 text-sm hover:bg-accent/50 focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
                      >
                        {artist.name}
                      </Link>
                    </li>
                  ))}
                </ul>
              </Section>
            )}
            {data.songs.length > 0 && (
              <Section title="Brani">
                <SongList songs={data.songs} label="Brani trovati" />
              </Section>
            )}
            {data.albums.length > 0 && (
              <Section title="Album">
                <AlbumGrid albums={data.albums} label="Album trovati" />
              </Section>
            )}
          </div>
        )
      }
    </QueryState>
  );
}
