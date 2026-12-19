import {
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Loader2,
  RotateCcw,
  Upload,
  X,
  XCircle,
} from 'lucide-react';
import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { formatBytes } from '@/lib/format';
import { cn } from '@/lib/utils';
import { uploadManager, useUploads, type UploadItem } from './upload-manager';
import { IconSwap } from '@/lib/motion';

/** Floating list of uploads, visible on every page while something uploads. */
export function UploadPanel() {
  const items = useUploads();
  const [collapsed, setCollapsed] = useState(false);
  if (items.length === 0) return null;
  const active = items.filter(
    (item) => item.status === 'uploading' || item.status === 'queued' || item.status === 'waiting',
  );
  const total = items.reduce((sum, item) => sum + item.size, 0);
  const sent = items.reduce((sum, item) => sum + Math.min(item.sent, item.size), 0);
  const percent = total === 0 ? 100 : Math.round((sent / total) * 100);

  return (
    <section
      aria-label="Caricamenti"
      className="fixed right-4 bottom-[calc(4.5rem+env(safe-area-inset-bottom))] z-30 w-[min(24rem,calc(100vw-2rem))] rounded-xl border bg-popover text-popover-foreground shadow-lg md:bottom-4"
    >
      <header className="flex items-center gap-2 border-b px-3 py-2">
        {active.length > 0 ? (
          <Loader2 className="size-4 animate-spin text-muted-foreground" aria-hidden />
        ) : (
          <Upload className="size-4 text-muted-foreground" aria-hidden />
        )}
        <p className="flex-1 text-sm font-medium" aria-live="polite">
          {active.length > 0
            ? `Caricamento di ${String(active.length)} file · ${String(percent)}%`
            : 'Caricamenti completati'}
        </p>
        <Button
          variant="ghost"
          size="icon"
          className="size-7"
          aria-label={collapsed ? 'Mostra i caricamenti' : 'Nascondi i caricamenti'}
          aria-expanded={!collapsed}
          onClick={() => setCollapsed(!collapsed)}
        >
          <IconSwap swapKey={collapsed ? 'up' : 'down'}>
            {collapsed ? <ChevronUp aria-hidden /> : <ChevronDown aria-hidden />}
          </IconSwap>
        </Button>
        {active.length === 0 && (
          <Button
            variant="ghost"
            size="icon"
            className="size-7"
            aria-label="Chiudi l’elenco dei caricamenti"
            onClick={() => uploadManager.clearFinished()}
          >
            <X aria-hidden />
          </Button>
        )}
      </header>
      {!collapsed && (
        <ul className="max-h-72 divide-y overflow-y-auto">
          {items.map((item) => (
            <UploadRow key={item.key} item={item} />
          ))}
        </ul>
      )}
    </section>
  );
}

function UploadRow({ item }: { item: UploadItem }) {
  const percent = item.size === 0 ? 100 : Math.min(100, Math.round((item.sent / item.size) * 100));
  const running =
    item.status === 'uploading' || item.status === 'queued' || item.status === 'waiting';
  return (
    <li className="space-y-1 px-3 py-2">
      <div className="flex items-center gap-2">
        {item.status === 'done' && (
          <CheckCircle2 className="size-4 shrink-0 text-success" aria-hidden />
        )}
        {item.status === 'error' && (
          <XCircle className="size-4 shrink-0 text-destructive" aria-hidden />
        )}
        <p className="min-w-0 flex-1 truncate text-sm" title={item.name}>
          {item.name}
        </p>
        <span className="shrink-0 text-xs text-muted-foreground">
          {item.status === 'done'
            ? formatBytes(item.size)
            : item.status === 'cancelled'
              ? 'Annullato'
              : `${formatBytes(item.sent)} / ${formatBytes(item.size)}`}
        </span>
        {running && (
          <Button
            variant="ghost"
            size="icon"
            className="size-7"
            aria-label={`Annulla il caricamento di ${item.name}`}
            onClick={() => uploadManager.cancel(item.key)}
          >
            <X aria-hidden />
          </Button>
        )}
        {item.status === 'error' && (
          <Button
            variant="ghost"
            size="icon"
            className="size-7"
            aria-label={`Riprova il caricamento di ${item.name}`}
            onClick={() => uploadManager.retry(item.key)}
          >
            <RotateCcw aria-hidden />
          </Button>
        )}
      </div>
      {running && (
        <div
          role="progressbar"
          aria-label={`Avanzamento di ${item.name}`}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={percent}
          className="h-1.5 overflow-hidden rounded-full bg-muted"
        >
          <div
            className={cn(
              'h-full rounded-full transition-[width]',
              item.status === 'waiting' ? 'bg-warning' : 'bg-primary',
            )}
            style={{ width: `${String(percent)}%` }}
          />
        </div>
      )}
      {item.error && (
        <p
          className={cn(
            'text-xs',
            item.status === 'error' ? 'text-destructive' : 'text-muted-foreground',
          )}
        >
          {item.error}
        </p>
      )}
    </li>
  );
}
