import { memo, type ComponentProps } from 'react';
import ReactMarkdown, { defaultUrlTransform, type Components } from 'react-markdown';
import { Link } from 'react-router';
import remarkGfm from 'remark-gfm';
import type { EntryDetail } from '@qg/shared';
import { normalizeTitle } from '@qg/shared';
import { cn } from '@/lib/utils';
import { TAG_LINK_PREFIX, WIKI_LINK_PREFIX, linkifyDiaryMarkdown } from './markdown-links';

/** Our pseudo-protocols pass through; everything else gets react-markdown's safe filtering. */
function urlTransform(url: string): string {
  if (url.startsWith(WIKI_LINK_PREFIX) || url.startsWith(TAG_LINK_PREFIX)) return url;
  return defaultUrlTransform(url);
}

type Links = EntryDetail['links'];

function WikiLink({
  target,
  links,
  children,
}: {
  target: string;
  links: Links;
  children: React.ReactNode;
}) {
  const resolved = links.find((link) => normalizeTitle(link.title) === normalizeTitle(target));
  const targets = resolved?.targets ?? [];
  if (targets.length === 1 && targets[0]) {
    return (
      <Link
        to={`/diario/${targets[0].id}`}
        className="font-medium text-primary underline decoration-dotted underline-offset-4"
      >
        {children}
      </Link>
    );
  }
  if (targets.length > 1) {
    return (
      <Link
        to={`/diario?q=${encodeURIComponent(`"${target}"`)}`}
        className="font-medium text-primary underline decoration-dotted underline-offset-4"
        title={`${String(targets.length)} voci hanno questo titolo`}
      >
        {children}
      </Link>
    );
  }
  return (
    <span
      className="text-muted-foreground underline decoration-dashed underline-offset-4"
      title="Nessuna voce con questo titolo"
    >
      {children}
    </span>
  );
}

/**
 * Renders an entry's Markdown (GFM: tables, task lists, strikethrough) with in-app links for
 * [[titles]] and #tags. Raw HTML is never rendered, so entries cannot inject markup.
 */
export const MarkdownView = memo(function MarkdownView({
  markdown,
  links = [],
  className,
}: {
  markdown: string;
  links?: Links;
  className?: string;
}) {
  const components: Components = {
    a: ({
      href = '',
      children,
      node: _node,
      ...props
    }: ComponentProps<'a'> & { node?: unknown }) => {
      if (href.startsWith(WIKI_LINK_PREFIX)) {
        return (
          <WikiLink target={decodeURIComponent(href.slice(WIKI_LINK_PREFIX.length))} links={links}>
            {children}
          </WikiLink>
        );
      }
      if (href.startsWith(TAG_LINK_PREFIX)) {
        const tag = decodeURIComponent(href.slice(TAG_LINK_PREFIX.length));
        return (
          <Link
            to={`/diario?tag=${encodeURIComponent(tag)}`}
            className="rounded bg-muted px-1 font-medium text-primary no-underline"
          >
            {children}
          </Link>
        );
      }
      return (
        <a {...props} href={href} target="_blank" rel="noreferrer noopener">
          {children}
        </a>
      );
    },
    input: ({ node: _node, ...props }: ComponentProps<'input'> & { node?: unknown }) => (
      // GFM task list checkboxes: shown, not editable from the reading view.
      <input {...props} disabled aria-label={props.checked ? 'Completato' : 'Da fare'} />
    ),
  };

  return (
    <div className={cn('diary-prose', className)}>
      <ReactMarkdown
        remarkPlugins={[remarkGfm]}
        urlTransform={urlTransform}
        components={components}
      >
        {linkifyDiaryMarkdown(markdown)}
      </ReactMarkdown>
    </div>
  );
});
