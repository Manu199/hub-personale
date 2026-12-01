import { Download, Loader2, Upload } from 'lucide-react';
import { useId, useRef, useState } from 'react';
import { toast } from 'sonner';
import type { ImportReport } from '@qg/shared';
import { FormError } from '@/components/form-error';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { errorMessage } from '@/lib/api';
import { downloadExport, useImportDiary, useVaultStatus } from './api';

type PrivateMode = 'encrypted' | 'plain' | 'skip';

const PRIVATE_OPTIONS: { value: PrivateMode; label: string; description: string }[] = [
  {
    value: 'encrypted',
    label: 'Cifrate',
    description: 'Restano illeggibili nel file; si reimportano con la stessa passphrase.',
  },
  {
    value: 'plain',
    label: 'In chiaro',
    description: 'Leggibili da chiunque abbia il file. Servono le voci sbloccate.',
  },
  { value: 'skip', label: 'Escludi', description: 'Il file non contiene le voci private.' },
];

export function TransferDialog({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const vault = useVaultStatus();
  const importDiary = useImportDiary();
  const [privateMode, setPrivateMode] = useState<PrivateMode>('encrypted');
  const [exporting, setExporting] = useState(false);
  const [exportError, setExportError] = useState<unknown>(null);
  const [report, setReport] = useState<ImportReport | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const fileId = useId();

  async function runExport() {
    setExporting(true);
    setExportError(null);
    try {
      const filename = await downloadExport(privateMode);
      toast.success(`Scaricato ${filename}.`);
    } catch (error) {
      setExportError(error);
    } finally {
      setExporting(false);
    }
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!next) setReport(null);
        onOpenChange(next);
      }}
    >
      <DialogContent className="max-h-[90dvh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Esporta e importa</DialogTitle>
          <DialogDescription>
            Un archivio ZIP con una nota Markdown per voce, compatibile con Obsidian. Reimportarlo
            ripristina il diario esattamente com&apos;era.
          </DialogDescription>
        </DialogHeader>

        <section className="space-y-3">
          <h3 className="font-medium">Esporta</h3>
          {vault.data?.configured && (
            <fieldset className="space-y-2">
              <legend className="mb-1 text-sm">Voci private</legend>
              {PRIVATE_OPTIONS.map((option) => (
                <label
                  key={option.value}
                  className="grid cursor-pointer grid-cols-[auto_1fr] gap-x-2 rounded-lg border p-2 text-sm has-checked:border-primary"
                >
                  <input
                    type="radio"
                    name="private-mode"
                    value={option.value}
                    checked={privateMode === option.value}
                    onChange={() => setPrivateMode(option.value)}
                    className="mt-1"
                  />
                  <span className="font-medium">{option.label}</span>
                  <span className="col-start-2 text-xs text-muted-foreground">
                    {option.description}
                  </span>
                </label>
              ))}
            </fieldset>
          )}
          <FormError error={exportError} />
          <Button onClick={() => void runExport()} disabled={exporting}>
            {exporting ? (
              <Loader2 className="animate-spin" aria-hidden />
            ) : (
              <Download aria-hidden />
            )}
            Scarica lo ZIP
          </Button>
        </section>

        <section className="space-y-3 border-t pt-4">
          <h3 className="font-medium">Importa</h3>
          <p className="text-sm text-muted-foreground">
            Le voci già presenti vengono aggiornate, le nuove aggiunte: non viene cancellato nulla.
            Puoi importare anche note di Obsidian.
          </p>
          <input
            id={fileId}
            aria-label="Archivio ZIP da importare"
            ref={fileInput}
            type="file"
            accept=".zip,application/zip"
            className="sr-only"
            onChange={(event) => {
              const file = event.target.files?.[0];
              event.target.value = '';
              if (!file) return;
              setReport(null);
              importDiary.mutate(file, {
                onSuccess: (result) => {
                  setReport(result);
                  toast.success('Importazione completata.');
                },
                onError: (error) => toast.error(errorMessage(error)),
              });
            }}
          />
          <Button
            variant="outline"
            onClick={() => fileInput.current?.click()}
            disabled={importDiary.isPending}
          >
            {importDiary.isPending ? (
              <Loader2 className="animate-spin" aria-hidden />
            ) : (
              <Upload aria-hidden />
            )}
            Scegli un file ZIP
          </Button>
          <FormError error={importDiary.error} />
          {report && <ImportSummary report={report} />}
        </section>
      </DialogContent>
    </Dialog>
  );
}

function ImportSummary({ report }: { report: ImportReport }) {
  return (
    <div role="status" className="space-y-2 rounded-lg border bg-muted/30 p-3 text-sm">
      <p>
        Nuove: <strong>{report.created}</strong> · Aggiornate: <strong>{report.updated}</strong> ·
        Già uguali: <strong>{report.unchanged}</strong>
        {report.categoriesCreated > 0 && (
          <>
            {' '}
            · Categorie create: <strong>{report.categoriesCreated}</strong>
          </>
        )}
      </p>
      {report.errors.length > 0 && (
        <details>
          <summary className="cursor-pointer text-destructive">
            {report.errors.length === 1
              ? '1 file non importato'
              : `${String(report.errors.length)} file non importati`}
          </summary>
          <ul className="mt-2 space-y-1 text-xs">
            {report.errors.map((error) => (
              <li key={error.file}>
                <span className="font-mono">{error.file}</span>: {error.message}
              </li>
            ))}
          </ul>
        </details>
      )}
    </div>
  );
}
