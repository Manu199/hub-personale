import { Check, Copy, Download } from 'lucide-react';
import { useState } from 'react';
import { toast } from 'sonner';
import { APP_NAME } from '@qg/shared';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Label } from '@/components/ui/label';

/**
 * Shows freshly generated recovery codes. They are never shown again, so closing requires the
 * user to confirm they saved them.
 */
export function RecoveryCodesView({ codes, onDone }: { codes: string[]; onDone: () => void }) {
  const [saved, setSaved] = useState(false);
  const text = codes.join('\n');

  async function copy() {
    try {
      await navigator.clipboard.writeText(text);
      toast.success('Codici copiati negli appunti.');
    } catch {
      toast.error('Copia non riuscita: selezionali e copiali a mano.');
    }
  }

  function download() {
    const content = `${APP_NAME} — codici di recupero\n\n${text}\n\nOgni codice vale una volta sola.\n`;
    const url = URL.createObjectURL(new Blob([content], { type: 'text/plain;charset=utf-8' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = 'qg-codici-di-recupero.txt';
    link.click();
    URL.revokeObjectURL(url);
  }

  return (
    <div className="space-y-4">
      <p className="text-sm text-muted-foreground">
        Se perdi il telefono, ognuno di questi codici ti fa entrare una volta al posto del codice
        dell&apos;app. Salvali nel password manager o stampali: non li vedrai più.
      </p>
      <ul
        aria-label="Codici di recupero"
        className="grid grid-cols-2 gap-2 rounded-lg border bg-muted/40 p-4 font-mono text-sm"
      >
        {codes.map((code) => (
          <li key={code} className="tracking-wider">
            {code}
          </li>
        ))}
      </ul>
      <div className="flex flex-wrap gap-2">
        <Button type="button" variant="outline" onClick={() => void copy()}>
          <Copy aria-hidden />
          Copia
        </Button>
        <Button type="button" variant="outline" onClick={download}>
          <Download aria-hidden />
          Scarica .txt
        </Button>
      </div>
      <div className="flex items-center gap-2">
        <Checkbox
          id="codes-saved"
          checked={saved}
          onCheckedChange={(checked) => setSaved(checked === true)}
        />
        <Label htmlFor="codes-saved" className="font-normal">
          Ho salvato i codici in un posto sicuro
        </Label>
      </div>
      <Button type="button" className="w-full" disabled={!saved} onClick={onDone}>
        <Check aria-hidden />
        Fatto
      </Button>
    </div>
  );
}
