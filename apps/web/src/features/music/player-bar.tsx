import {
  ListMusic,
  Pause,
  Play,
  SkipBack,
  SkipForward,
  Trash2,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { useId, useState } from 'react';
import { Link } from 'react-router';
import { MUSIC_QUALITIES, MUSIC_QUALITY_LABELS, type MusicQuality, type Song } from '@qg/shared';
import { QGDeleteRow } from '@/components/qg-rows';
import { SortableList } from '@/components/sortable-list';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Label } from '@/components/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { cn } from '@/lib/utils';
import { formatAudio, formatClock } from './format';
import { Cover } from './parts';
import { usePlayer, usePlayerPosition } from './player-context';
import { IconSwap } from '@/lib/motion';

/**
 * Always visible while something is in the queue: above the bottom bar on phones, along the
 * bottom of the page next to the sidebar on desktop.
 */
export function PlayerBar() {
  const player = usePlayer();
  const [queueOpen, setQueueOpen] = useState(false);
  const { current } = player;
  if (!current) return null;
  return (
    <section
      aria-label="Lettore musicale"
      className="qg-player fixed inset-x-0 bottom-[calc(3.5rem+env(safe-area-inset-bottom))] z-20 border-t bg-background/95 backdrop-blur md:bottom-0 md:left-60"
    >
      <Progress />
      <div className="mx-auto flex max-w-5xl items-center gap-3 px-3 py-2 md:px-6">
        <Cover coverArt={current.coverArt} size={96} className="size-11" />
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-medium">{current.title}</p>
          <p className="truncate text-xs text-muted-foreground">
            {current.albumId === null ? (
              current.artist
            ) : (
              <Link
                to={`/musica/album/${encodeURIComponent(current.albumId)}`}
                className="hover:underline focus-visible:underline focus-visible:outline-none"
              >
                {current.artist} · {current.album}
              </Link>
            )}
          </p>
        </div>
        <div className="flex items-center">
          <Button
            variant="ghost"
            size="icon"
            className="hidden sm:inline-flex"
            aria-label="Brano precedente"
            onClick={player.previous}
          >
            <SkipBack aria-hidden />
          </Button>
          <Button
            size="icon"
            aria-label={player.isPlaying ? 'Pausa' : 'Riproduci'}
            onClick={player.toggle}
          >
            <IconSwap swapKey={player.isPlaying ? 'pause' : 'play'}>
              {player.isPlaying ? <Pause aria-hidden /> : <Play aria-hidden />}
            </IconSwap>
          </Button>
          <Button
            variant="ghost"
            size="icon"
            aria-label="Brano successivo"
            disabled={player.index >= player.queue.length - 1}
            onClick={player.next}
          >
            <SkipForward aria-hidden />
          </Button>
          <VolumeControl />
          <Button
            variant="ghost"
            size="icon"
            aria-label="Coda e qualità"
            onClick={() => setQueueOpen(true)}
          >
            <ListMusic aria-hidden />
          </Button>
        </div>
      </div>
      <QueueDialog open={queueOpen} onOpenChange={setQueueOpen} />
    </section>
  );
}

function Progress() {
  const player = usePlayer();
  const position = usePlayerPosition();
  const duration = player.durationS;
  const shown = Math.min(position, duration);
  return (
    <div className="flex items-center gap-2 px-3 pt-1 text-xs text-muted-foreground qg-num md:px-6">
      <span className="w-10 text-right">{formatClock(shown)}</span>
      <input
        type="range"
        min={0}
        max={Math.max(duration, 1)}
        step={1}
        value={Math.floor(shown)}
        onChange={(event) => player.seek(Number(event.target.value))}
        aria-label="Posizione nel brano"
        aria-valuetext={`${formatClock(shown)} di ${formatClock(duration)}`}
        className="h-1 flex-1 cursor-pointer accent-primary"
      />
      <span className="w-10">{formatClock(duration)}</span>
    </div>
  );
}

function VolumeControl() {
  const player = usePlayer();
  const muted = player.volume === 0;
  return (
    <div className="hidden items-center gap-1 md:flex">
      <Button
        variant="ghost"
        size="icon"
        aria-label={muted ? 'Riattiva l’audio' : 'Disattiva l’audio'}
        onClick={() => player.setVolume(muted ? 1 : 0)}
      >
        <IconSwap swapKey={muted ? 'muted' : 'on'}>
          {muted ? <VolumeX aria-hidden /> : <Volume2 aria-hidden />}
        </IconSwap>
      </Button>
      <input
        type="range"
        min={0}
        max={100}
        value={Math.round(player.volume * 100)}
        onChange={(event) => player.setVolume(Number(event.target.value) / 100)}
        aria-label="Volume"
        className="h-1 w-20 cursor-pointer accent-primary"
      />
    </div>
  );
}

/** Rows with a key of their own: the same song can be in the queue more than once. */
function queueEntries(queue: readonly Song[]) {
  const seen = new Map<string, number>();
  return queue.map((song, index) => {
    const copy = seen.get(song.id) ?? 0;
    seen.set(song.id, copy + 1);
    return { song, index, key: `${song.id}-${String(copy)}` };
  });
}

function QueueDialog({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const player = usePlayer();
  const id = useId();
  const { current } = player;
  const fellBack =
    player.quality === 'original' &&
    player.streamingQuality !== null &&
    player.streamingQuality !== 'original';
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Coda</DialogTitle>
          <DialogDescription>
            {current ? `${current.title} · ${formatAudio(current)}` : 'Niente in riproduzione.'}
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-2">
          <Label htmlFor={`${id}-quality`}>Qualità su questo dispositivo</Label>
          <Select
            value={player.quality}
            onValueChange={(value) => player.setQuality(value as MusicQuality)}
          >
            <SelectTrigger id={`${id}-quality`} className="w-full">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {MUSIC_QUALITIES.map((quality) => (
                <SelectItem key={quality} value={quality}>
                  {MUSIC_QUALITY_LABELS[quality]}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <p className="text-xs text-muted-foreground">
            {fellBack
              ? 'Questo browser non sa riprodurre il file originale di questo brano: lo ricevi in MP3 320 kbps.'
              : 'Originale: il file così com’è (FLAC/ALAC restano lossless). Su rete mobile scegli Risparmio.'}
          </p>
        </div>
        <SortableList
          items={queueEntries(player.queue)}
          getId={(entry) => entry.key}
          onReorder={(_, from, to) => {
            player.move(from, to);
            return undefined;
          }}
          className="divide-y rounded-lg border"
          aria-label="Brani in coda"
          ordered
          hint
        >
          {({ song }, index) => (
            <QGDeleteRow
              label="Togli"
              flat
              className={cn(
                'flex items-center gap-2 pr-1',
                index === player.index && 'bg-[color-mix(in_oklab,var(--accent)_40%,var(--card))]',
              )}
              onDelete={() => {
                player.removeAt(index);
                return Promise.resolve();
              }}
            >
              <button
                type="button"
                className="flex min-w-0 flex-1 items-center gap-3 px-3 py-2 text-left focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none focus-visible:ring-inset"
                onClick={() => player.jumpTo(index)}
                aria-current={index === player.index ? 'true' : undefined}
              >
                <span className="min-w-0 flex-1">
                  <span
                    className={cn(
                      'block truncate text-sm',
                      index === player.index && 'font-medium',
                    )}
                  >
                    {song.title}
                  </span>
                  <span className="block truncate text-xs text-muted-foreground">
                    {song.artist}
                  </span>
                </span>
                <span className="text-xs text-muted-foreground qg-num">
                  {formatClock(song.durationS)}
                </span>
              </button>
              <Button
                variant="ghost"
                size="icon"
                aria-label={`Togli ${song.title} dalla coda`}
                onClick={() => player.removeAt(index)}
              >
                <X aria-hidden />
              </Button>
            </QGDeleteRow>
          )}
        </SortableList>
        <Button
          variant="outline"
          onClick={() => {
            player.clear();
            onOpenChange(false);
          }}
        >
          <Trash2 aria-hidden />
          Svuota la coda e ferma
        </Button>
      </DialogContent>
    </Dialog>
  );
}
