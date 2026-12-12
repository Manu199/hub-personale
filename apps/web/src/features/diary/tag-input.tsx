import { X } from 'lucide-react';
import { useId, useState } from 'react';
import { normalizeTag } from '@qg/shared';
import { Input } from '@/components/ui/input';

/**
 * Manual tags as removable chips. Enter, comma or space adds what was typed; Backspace on an
 * empty field removes the last chip. Suggestions come from tags already in use.
 */
export function TagInput({
  id,
  value,
  onChange,
  suggestions,
}: {
  id: string;
  value: string[];
  onChange: (tags: string[]) => void;
  suggestions: string[];
}) {
  const [draft, setDraft] = useState('');
  const [error, setError] = useState<string | null>(null);
  const listId = useId();

  function commit(raw: string) {
    if (raw.trim() === '') return;
    const tag = normalizeTag(raw);
    if (tag === null) {
      setError(
        `"${raw.trim()}" non è un tag valido: usa lettere, numeri, - e _ (e / per i livelli).`,
      );
      return;
    }
    setError(null);
    if (!value.includes(tag)) onChange([...value, tag]);
    setDraft('');
  }

  return (
    <div className="space-y-1">
      <div className="flex min-h-10 flex-wrap items-center gap-1.5 rounded-lg border border-input bg-card dark:bg-input/30 px-2 py-1.5 focus-within:ring-2 focus-within:ring-ring">
        {value.map((tag) => (
          <span
            key={tag}
            className="flex items-center gap-1 rounded-full bg-muted py-0.5 pr-1 pl-2 text-sm"
          >
            #{tag}
            <button
              type="button"
              onClick={() => onChange(value.filter((item) => item !== tag))}
              aria-label={`Rimuovi il tag ${tag}`}
              className="rounded-full p-0.5 hover:bg-background"
            >
              <X className="size-3" aria-hidden />
            </button>
          </span>
        ))}
        <Input
          id={id}
          value={draft}
          list={listId}
          onChange={(event) => {
            const next = event.target.value;
            if (/[,\s]$/.test(next)) commit(next.slice(0, -1));
            else setDraft(next);
          }}
          onKeyDown={(event) => {
            if (event.key === 'Enter') {
              event.preventDefault();
              commit(draft);
            } else if (event.key === 'Backspace' && draft === '' && value.length > 0) {
              onChange(value.slice(0, -1));
            }
          }}
          onBlur={() => commit(draft)}
          placeholder={value.length === 0 ? 'es. scuola/reti' : ''}
          className="h-7 min-w-32 flex-1 border-0 px-1 shadow-none focus-visible:ring-0"
          aria-describedby={error ? `${id}-error` : undefined}
          autoCapitalize="none"
        />
        <datalist id={listId}>
          {suggestions
            .filter((tag) => !value.includes(tag))
            .map((tag) => (
              <option key={tag} value={tag} />
            ))}
        </datalist>
      </div>
      {error && (
        <p id={`${id}-error`} role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
    </div>
  );
}
