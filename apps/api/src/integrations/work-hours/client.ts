import { z } from 'zod';

/**
 * Reads the «Work hours» Google sheet through its Apps Script web app (infra/n8n/apps-script):
 * `azione: 'riepilogo'` with the read-only secret, which can never write. The web app answers
 * 200 with `{ ok: false, errore }` on every failure, so both HTTP and script errors end up as a
 * WorkHoursError. Google redirects the POST to script.googleusercontent.com: fetch follows it.
 */

export interface WorkHoursConfig {
  url: string;
  secret: string;
  documents: Record<number, string>;
}

export class WorkHoursError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'WorkHoursError';
  }
}

export const MONTH_SHEETS = [
  'Gennaio',
  'Febbraio',
  'Marzo',
  'Aprile',
  'Maggio',
  'Giugno',
  'Luglio',
  'Agosto',
  'Settembre',
  'Ottobre',
  'Novembre',
  'Dicembre',
] as const;

const TIMEOUT_MS = 20_000;

const answerSchema = z.union([
  z.object({
    ok: z.literal(true),
    esiste: z.boolean(),
    oreMese: z.string().optional(),
    giorni: z.array(
      z.object({ data: z.string(), inizio: z.string(), fine: z.string(), ore: z.string() }),
    ),
    totali: z.array(z.object({ cella: z.string(), etichetta: z.string(), valore: z.string() })),
  }),
  z.object({ ok: z.literal(false), errore: z.string() }),
]);

export interface SheetDay {
  date: string;
  start: string | null;
  end: string | null;
  minutes: number | null;
}

export interface SheetMonth {
  exists: boolean;
  /** The sheet's month total in minutes, null when it cannot be read. */
  monthMinutes: number | null;
  days: SheetDay[];
  totals: { cell: string; label: string; value: string }[];
}

/** "8:00", "7:59:59", "120:30" → minutes (seconds rounded). Null when it is not a duration. */
export function parseDuration(text: string): number | null {
  const match = /^(\d{1,4})[:.](\d{2})(?:[:.](\d{2}))?$/.exec(text.trim());
  if (!match) return null;
  const seconds = Number(match[1]) * 3600 + Number(match[2]) * 60 + Number(match[3] ?? 0);
  return Math.round(seconds / 60);
}

/** "6.00.00", "14.00", "6:30" → "6:00", "14:00", "6:30"; anything else → null. */
export function normalizeClock(text: string): string | null {
  const match = /^(\d{1,2})[:.](\d{2})(?:[:.]\d{2})?$/.exec(text.trim());
  if (!match) return null;
  return `${String(Number(match[1]))}:${match[2] ?? '00'}`;
}

/** "04/12/2026" → "2026-12-04". */
function isoDate(text: string): string | null {
  const match = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(text.trim());
  return match ? `${match[3] ?? ''}-${match[2] ?? ''}-${match[1] ?? ''}` : null;
}

export class WorkHoursClient {
  constructor(
    private readonly config: WorkHoursConfig,
    private readonly fetchFn: typeof fetch,
  ) {}

  years(): number[] {
    return Object.keys(this.config.documents)
      .map(Number)
      .sort((a, b) => a - b);
  }

  documentId(year: number): string | null {
    return this.config.documents[year] ?? null;
  }

  sheetUrl(year: number): string | null {
    const id = this.documentId(year);
    return id ? `https://docs.google.com/spreadsheets/d/${id}/edit` : null;
  }

  /** One month of the sheet; `month` is 1-12. */
  async month(year: number, month: number): Promise<SheetMonth> {
    const documentId = this.documentId(year);
    if (!documentId) {
      throw new WorkHoursError(
        `Manca il documento del ${String(year)} in WORK_HOURS_DOCUMENTS (nel .env di QG).`,
      );
    }
    let response: Response;
    try {
      response = await this.fetchFn(this.config.url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          azione: 'riepilogo',
          segreto: this.config.secret,
          documentId,
          foglio: MONTH_SHEETS[month - 1],
        }),
        redirect: 'follow',
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
    } catch {
      throw new WorkHoursError('Il foglio «Work hours» non risponde.');
    }
    if (!response.ok) {
      throw new WorkHoursError(
        `Il foglio «Work hours» non risponde (errore ${String(response.status)}).`,
      );
    }
    let body: unknown;
    try {
      body = await response.json();
    } catch {
      // Google answers with an HTML page when the deployment is wrong or access is restricted.
      throw new WorkHoursError(
        'Lo script di «Work hours» non risponde come previsto: controlla che sia pubblicato come app web con accesso «Chiunque».',
      );
    }
    const answer = answerSchema.safeParse(body);
    if (!answer.success) {
      throw new WorkHoursError('Risposta del foglio «Work hours» non riconosciuta.');
    }
    if (!answer.data.ok) {
      const reason = answer.data.errore;
      throw new WorkHoursError(
        reason === 'Codice segreto non valido.'
          ? 'Lo script di «Work hours» rifiuta WORK_HOURS_SECRET: controlla che sia uguale a SEGRETO_LETTURA nello script e che lo script sia stato ripubblicato.'
          : `Il foglio «Work hours» risponde: ${reason}`,
      );
    }
    const data = answer.data;
    return {
      exists: data.esiste,
      monthMinutes: data.oreMese === undefined ? null : parseDuration(data.oreMese),
      days: data.giorni.flatMap((day) => {
        const date = isoDate(day.data);
        if (!date) return [];
        const start = normalizeClock(day.inizio);
        const end = normalizeClock(day.fine);
        const minutes = parseDuration(day.ore);
        return [
          {
            date,
            start,
            end,
            minutes: minutes === null || (minutes === 0 && start === null) ? null : minutes,
          },
        ];
      }),
      totals: data.totali.map((total) => ({
        cell: total.cella,
        label: total.etichetta,
        value: total.valore,
      })),
    };
  }
}
