import { ExternalLink } from 'lucide-react';
import { QueryState } from '@/components/query-state';
import { Skeleton } from '@/components/ui/skeleton';
import { formatDateTime, formatRelative } from '@/lib/format';
import { useNews } from './api';

/** Latest headlines about a symbol; the articles open on the publisher's site. */
export function NewsSection({ symbol }: { symbol: string }) {
  const news = useNews(symbol);
  return (
    <section aria-labelledby="news-heading" className="space-y-3">
      <h2 id="news-heading" className="text-lg font-semibold">
        Ultime notizie
      </h2>
      <QueryState query={news} label="le notizie" skeleton={<Skeleton className="h-64 w-full" />}>
        {(items) =>
          items.length === 0 ? (
            <p className="rounded-xl border bg-card p-4 text-sm text-muted-foreground">
              Nessuna notizia recente per {symbol}.
            </p>
          ) : (
            <ul className="divide-y overflow-hidden rounded-xl border bg-card">
              {items.map((item) => (
                <li key={item.url}>
                  <a
                    href={item.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="block space-y-1 p-4 transition-colors hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none focus-visible:ring-inset"
                  >
                    <span
                      lang={item.language}
                      className="block leading-snug font-medium wrap-anywhere"
                    >
                      {item.title}
                      <ExternalLink
                        className="ml-1 inline size-3.5 text-muted-foreground"
                        aria-label="(si apre in una nuova scheda)"
                      />
                    </span>
                    {item.summary && (
                      <span className="line-clamp-2 text-sm text-muted-foreground">
                        {item.summary}
                      </span>
                    )}
                    <span className="block text-xs text-muted-foreground">
                      {item.source} ·{' '}
                      <time dateTime={item.publishedAt} title={formatDateTime(item.publishedAt)}>
                        {formatRelative(item.publishedAt)}
                      </time>
                      {item.language === 'en' && ' · in inglese'}
                    </span>
                  </a>
                </li>
              ))}
            </ul>
          )
        }
      </QueryState>
    </section>
  );
}
