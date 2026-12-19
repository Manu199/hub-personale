import { XMLParser } from 'fast-xml-parser';
import { z } from 'zod';
import type { NewsItem } from '@qg/shared';
import { decodeEntities } from '../web/page-preview';

const DAY = 24 * 60 * 60 * 1000;
const TIMEOUT_MS = 8_000;
const MAX_ITEMS = 10;
/** With fewer recent Italian headlines than this, English ones are added. */
const ENOUGH_ITALIAN = 5;
const RECENT_MS = 30 * DAY;
const MAX_SUMMARY = 280;

const FEED_URL = 'https://feeds.finance.yahoo.com/rss/2.0/headline';
const SEARCH_URL = 'https://query2.finance.yahoo.com/v1/finance/search';
/** Yahoo refuses requests without a browser-like agent. */
const HEADERS = { 'User-Agent': 'Mozilla/5.0' };

const parser = new XMLParser({
  ignoreAttributes: true,
  parseTagValue: false,
  isArray: (name) => name === 'item',
});

const feedSchema = z.object({
  rss: z.object({ channel: z.object({ item: z.array(z.unknown()).default([]) }) }),
});
const feedItemSchema = z.object({
  title: z.string(),
  link: z.string(),
  pubDate: z.string(),
  description: z.string().optional(),
});

const searchSchema = z.object({ news: z.array(z.unknown()).default([]) });
const searchItemSchema = z.object({
  title: z.string(),
  link: z.string(),
  publisher: z.string(),
  /** Unix seconds. */
  providerPublishTime: z.number(),
  relatedTickers: z.array(z.string()).default([]),
});

const clean = (value: string) => decodeEntities(value).replace(/\s+/g, ' ').trim();

function shorten(value: string): string {
  const text = clean(value);
  if (text.length <= MAX_SUMMARY) return text;
  const cut = text.slice(0, MAX_SUMMARY);
  return `${cut.slice(0, Math.max(cut.lastIndexOf(' '), 1))}…`;
}

/** The link as a URL, only if it is a web address (it ends up in an href). */
function webUrl(link: string): URL | null {
  if (!URL.canParse(link)) return null;
  const url = new URL(link);
  if (url.protocol !== 'https:' && url.protocol !== 'http:') return null;
  url.searchParams.delete('.tsrc');
  return url;
}

/** Reads Yahoo's RSS feed. Broken items are skipped; a broken feed throws. */
export function parseNewsFeed(xml: string): NewsItem[] {
  const { item: items } = feedSchema.parse(parser.parse(xml)).rss.channel;
  return items.flatMap((raw) => {
    const item = feedItemSchema.safeParse(raw).data;
    if (!item) return [];
    const url = webUrl(item.link);
    const time = Date.parse(item.pubDate);
    const title = clean(item.title);
    if (!url || Number.isNaN(time) || !title) return [];
    return [
      {
        title,
        url: url.href,
        // The feed does not name the publisher: "it.advfn.com" → "advfn.com".
        source: url.hostname.replace(/^(www|it)\./, ''),
        summary: shorten(item.description ?? ''),
        publishedAt: new Date(time).toISOString(),
        language: 'it' as const,
      },
    ];
  });
}

/** Newest first, without the same article twice. */
export function mergeNews(items: NewsItem[]): NewsItem[] {
  const seen = new Set<string>();
  return items
    .toSorted((a, b) => b.publishedAt.localeCompare(a.publishedAt))
    .filter((item) => {
      const title = item.title.toLowerCase();
      if (seen.has(title) || seen.has(item.url)) return false;
      seen.add(title).add(item.url);
      return true;
    })
    .slice(0, MAX_ITEMS);
}

/**
 * Headlines about one symbol, from Yahoo's public endpoints: the Italian feed first, then the
 * English search when recent Italian articles are few. The search knows US tickers; for the
 * other exchanges it is asked for the company name.
 */
export class NewsClient {
  constructor(
    private readonly fetchImpl: typeof fetch,
    private readonly now: () => number,
  ) {}

  /** Throws only if no source answered. `companyName` is called only when needed. */
  async news(symbol: string, companyName: () => Promise<string | null>): Promise<NewsItem[]> {
    let italian: NewsItem[] = [];
    let failure: unknown = null;
    try {
      italian = await this.italian(symbol);
    } catch (error) {
      failure = error;
    }
    const recent = italian.filter(
      (item) => this.now() - Date.parse(item.publishedAt) < RECENT_MS,
    ).length;
    if (recent >= ENOUGH_ITALIAN) return mergeNews(italian);
    try {
      return mergeNews([...italian, ...(await this.english(symbol, companyName))]);
    } catch (error) {
      if (failure !== null) throw error;
      return mergeNews(italian);
    }
  }

  private async get(url: string, params: Record<string, string>): Promise<Response> {
    const response = await this.fetchImpl(`${url}?${new URLSearchParams(params).toString()}`, {
      headers: HEADERS,
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (!response.ok) throw new Error(`Yahoo news answered ${String(response.status)}`);
    return response;
  }

  private async italian(symbol: string): Promise<NewsItem[]> {
    const response = await this.get(FEED_URL, { s: symbol, region: 'IT', lang: 'it-IT' });
    return parseNewsFeed(await response.text());
  }

  private async english(
    symbol: string,
    companyName: () => Promise<string | null>,
  ): Promise<NewsItem[]> {
    const bySymbol = await this.search(symbol, () => true);
    if (bySymbol.length > 0) return bySymbol;
    const name = await companyName();
    const word = name?.split(/[\s,]+/)[0]?.toLowerCase();
    if (!name || !word) return [];
    // The search by name is loose: keep articles that mention the company or its ticker.
    return this.search(
      name,
      (title, tickers) =>
        tickers.includes(symbol) ||
        title
          .toLowerCase()
          .split(/[^\p{L}\p{N}&]+/u)
          .includes(word),
    );
  }

  private async search(
    query: string,
    keep: (title: string, tickers: string[]) => boolean,
  ): Promise<NewsItem[]> {
    const response = await this.get(SEARCH_URL, { q: query, quotesCount: '0', newsCount: '10' });
    const { news } = searchSchema.parse(await response.json());
    return news.flatMap((raw) => {
      const item = searchItemSchema.safeParse(raw).data;
      if (!item) return [];
      const url = webUrl(item.link);
      const title = clean(item.title);
      if (!url || !title || !keep(title, item.relatedTickers)) return [];
      return [
        {
          title,
          url: url.href,
          source: clean(item.publisher),
          summary: '',
          publishedAt: new Date(item.providerPublishTime * 1000).toISOString(),
          language: 'en' as const,
        },
      ];
    });
  }
}
