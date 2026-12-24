import { Check, Copy } from 'lucide-react';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { IconSwap } from '@/lib/motion';

/** The kit's «Copiato» stays in sight this long. */
const SHOWN_MS = 1600;

/**
 * 28. Copies a text and shows «Copiato» above the button for a moment (kit, third series).
 * Without `children` it is a square button with only the icon, named by `label`.
 */
export function QGCopyButton({
  text,
  label,
  onCopied,
  children,
}: {
  text: string;
  label: string;
  onCopied?: () => void;
  children?: ReactNode;
}) {
  const [copied, setCopied] = useState(0);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(
    () => () => {
      clearTimeout(timer.current);
    },
    [],
  );
  const copy = () => {
    navigator.clipboard.writeText(text).then(
      () => {
        onCopied?.();
        setCopied((times) => times + 1);
        clearTimeout(timer.current);
        timer.current = setTimeout(setCopied, SHOWN_MS, 0);
      },
      () => toast.error('Copia non riuscita: seleziona il testo e copialo a mano.'),
    );
  };
  return (
    <span className="qg-copy-wrap">
      <Button
        type="button"
        variant="outline"
        size={children ? 'default' : 'icon'}
        aria-label={children ? undefined : label}
        onClick={copy}
      >
        <IconSwap swapKey={copied > 0 ? 'done' : 'copy'}>
          {copied > 0 ? <Check aria-hidden /> : <Copy aria-hidden />}
        </IconSwap>
        {children}
      </Button>
      <span role="status">
        {copied > 0 && (
          // The key plays it again when copied twice in a row.
          <span key={copied} className="qg-copied is-shown">
            <svg viewBox="0 0 16 16" aria-hidden>
              <path d="M3 8.5l3 3 7-7" />
            </svg>
            Copiato
          </span>
        )}
      </span>
    </span>
  );
}
