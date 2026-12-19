import {
  autocompletion,
  type Completion,
  type CompletionContext,
  type CompletionResult,
} from '@codemirror/autocomplete';
import { markdown, markdownLanguage } from '@codemirror/lang-markdown';
import { HighlightStyle, syntaxHighlighting } from '@codemirror/language';
import { EditorView, placeholder as placeholderExtension } from '@codemirror/view';
import { tags as t } from '@lezer/highlight';
import CodeMirror from '@uiw/react-codemirror';
import { useMemo } from 'react';
import { fetchTitleSuggestions } from './api';

/** Colours come from the app's CSS variables, so the editor follows light and dark mode. */
const editorTheme = EditorView.theme({
  '&': {
    backgroundColor: 'transparent',
    color: 'var(--foreground)',
    fontSize: '0.95rem',
  },
  '.cm-content': {
    fontFamily: 'var(--font-sans)',
    lineHeight: '1.65',
    padding: '12px 0',
    caretColor: 'var(--foreground)',
  },
  '.cm-line': { padding: '0 14px' },
  '&.cm-focused': { outline: 'none' },
  '.cm-cursor': { borderLeftColor: 'var(--foreground)' },
  '.cm-selectionBackground, &.cm-focused .cm-selectionBackground, ::selection': {
    backgroundColor: 'color-mix(in oklab, var(--primary) 22%, transparent) !important',
  },
  '.cm-placeholder': { color: 'var(--muted-foreground)' },
  '.cm-tooltip': {
    backgroundColor: 'var(--popover)',
    color: 'var(--popover-foreground)',
    border: '1px solid var(--border)',
    borderRadius: '8px',
    overflow: 'hidden',
  },
  '.cm-tooltip-autocomplete > ul > li[aria-selected]': {
    backgroundColor: 'var(--accent)',
    color: 'var(--accent-foreground)',
  },
});

const highlight = HighlightStyle.define([
  { tag: t.heading1, fontSize: '1.35em', fontWeight: '700' },
  { tag: t.heading2, fontSize: '1.2em', fontWeight: '700' },
  { tag: [t.heading3, t.heading4, t.heading5, t.heading6], fontWeight: '700' },
  { tag: t.strong, fontWeight: '700' },
  { tag: t.emphasis, fontStyle: 'italic' },
  { tag: t.strikethrough, textDecoration: 'line-through' },
  { tag: [t.link, t.url], color: 'var(--primary)', textDecoration: 'underline' },
  { tag: t.monospace, fontFamily: 'ui-monospace, monospace', color: 'var(--muted-foreground)' },
  { tag: t.quote, color: 'var(--muted-foreground)', fontStyle: 'italic' },
  { tag: [t.processingInstruction, t.meta, t.contentSeparator], color: 'var(--muted-foreground)' },
]);

/** `#ta…` → tags already in use. */
function tagSource(knownTags: string[]) {
  return (context: CompletionContext): CompletionResult | null => {
    const word = context.matchBefore(/(?<![\p{L}\p{N}_&/#\]])#[\p{L}\p{N}_/-]*/u);
    if (!word || (word.from === word.to && !context.explicit)) return null;
    const typed = word.text.slice(1).toLowerCase();
    const options: Completion[] = knownTags
      .filter((tag) => tag.startsWith(typed) && tag !== typed)
      .slice(0, 30)
      .map((tag) => ({ label: `#${tag}`, type: 'keyword' }));
    return options.length === 0
      ? null
      : { from: word.from, options, validFor: /^#[\p{L}\p{N}_/-]*$/u };
  };
}

/** `[[Tit…` → titles of existing entries, closing the brackets on accept. */
async function linkSource(context: CompletionContext): Promise<CompletionResult | null> {
  const word = context.matchBefore(/\[\[[^\]\n|]*/);
  if (!word) return null;
  const typed = word.text.slice(2);
  const titles = await fetchTitleSuggestions(typed).catch(() => []);
  if (context.aborted || titles.length === 0) return null;
  const closing = context.state.sliceDoc(context.pos, context.pos + 2) === ']]' ? '' : ']]';
  return {
    from: word.from + 2,
    options: titles.map(({ title }) => ({
      label: title,
      apply: `${title}${closing}`,
      type: 'text',
    })),
    filter: false,
  };
}

/**
 * Ctrl/Cmd+S is handled by the surrounding form (it bubbles up from the editor), so it works the
 * same in the title and tag fields.
 */
export function MarkdownEditor({
  value,
  onChange,
  tags,
  placeholder,
  ariaLabel,
}: {
  value: string;
  onChange: (value: string) => void;
  tags: string[];
  placeholder: string;
  ariaLabel: string;
}) {
  // Rebuilt only when the set of known tags changes (rarely), not on every keystroke.
  const tagsKey = tags.join('\n');
  const extensions = useMemo(
    () => [
      markdown({ base: markdownLanguage }),
      syntaxHighlighting(highlight),
      editorTheme,
      EditorView.lineWrapping,
      EditorView.contentAttributes.of({ 'aria-label': ariaLabel, spellcheck: 'true', lang: 'it' }),
      placeholderExtension(placeholder),
      autocompletion({
        override: [tagSource(tagsKey === '' ? [] : tagsKey.split('\n')), linkSource],
        icons: false,
      }),
    ],
    [ariaLabel, placeholder, tagsKey],
  );

  return (
    <CodeMirror
      data-no-swipe
      value={value}
      onChange={onChange}
      extensions={extensions}
      theme="none"
      basicSetup={{
        lineNumbers: false,
        foldGutter: false,
        highlightActiveLine: false,
        highlightActiveLineGutter: false,
        autocompletion: false,
        searchKeymap: true,
      }}
      className="min-h-[320px] rounded-lg border bg-background focus-within:ring-2 focus-within:ring-ring"
      minHeight="320px"
    />
  );
}
