import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { isTyping } from '@/lib/is-typing';
import { toggleSidebar } from '@/lib/sidebar';
import { NAV_ITEMS } from './nav-items';

const SEQUENCE_TIMEOUT_MS = 1200;

/**
 * Global keyboard shortcuts: `g` then a letter to jump to a section, `?` for the list.
 * Mounted once inside the app shell.
 */
export function KeyboardShortcuts() {
  const navigate = useNavigate();
  const [helpOpen, setHelpOpen] = useState(false);

  useEffect(() => {
    let pendingG = 0;
    function onKeyDown(event: KeyboardEvent) {
      if (event.ctrlKey || event.metaKey || event.altKey || isTyping(event.target)) return;
      if (event.key === '?') {
        event.preventDefault();
        setHelpOpen(true);
        return;
      }
      if (event.key === '[') {
        event.preventDefault();
        toggleSidebar();
        return;
      }
      const key = event.key.toLowerCase();
      if (key === 'n' && pendingG === 0) {
        event.preventDefault();
        void navigate('/diario/nuova');
        return;
      }
      if (pendingG > 0 && Date.now() - pendingG < SEQUENCE_TIMEOUT_MS) {
        pendingG = 0;
        const item = NAV_ITEMS.find((entry) => entry.shortcut === key);
        if (item) {
          event.preventDefault();
          void navigate(item.to);
        }
        return;
      }
      pendingG = key === 'g' ? Date.now() : 0;
    }
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [navigate]);

  return (
    <Dialog open={helpOpen} onOpenChange={setHelpOpen}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Scorciatoie da tastiera</DialogTitle>
          <DialogDescription>
            Funzionano ovunque, tranne mentre scrivi in un campo.
          </DialogDescription>
        </DialogHeader>
        <dl className="divide-y text-sm">
          {NAV_ITEMS.map((item) => (
            <ShortcutRow key={item.to} keys={['g', item.shortcut]} label={`Vai a ${item.label}`} />
          ))}
          <ShortcutRow keys={['Ctrl', 'K']} label="Cerca ovunque e vai a una pagina" />
          <ShortcutRow keys={['n']} label="Nuova voce del diario" />
          <ShortcutRow keys={['[']} label="Riduci o espandi la barra laterale" />
          <ShortcutRow keys={['Ctrl', 'S']} label="Salva la voce che stai scrivendo" />
          <ShortcutRow keys={['?']} label="Mostra questo elenco" />
        </dl>
      </DialogContent>
    </Dialog>
  );
}

function ShortcutRow({ keys, label }: { keys: string[]; label: string }) {
  return (
    <div className="flex items-center justify-between py-2">
      <dt>{label}</dt>
      <dd className="flex gap-1">
        {keys.map((key, index) => (
          <kbd
            key={`${key}-${String(index)}`}
            className="min-w-6 rounded border bg-muted px-1.5 py-0.5 text-center font-mono text-xs"
          >
            {key}
          </kbd>
        ))}
      </dd>
    </div>
  );
}
