/**
 * The «Work hours» Apps Script web app for tests: answers `azione: 'riepilogo'` like
 * infra/n8n/apps-script/bot-ore.gs does (dates dd/mm/yyyy, hours "8:00", totals from F/G), checks
 * the read-only secret and the document id. `offline = true` makes it unreachable.
 */

export const FAKE_WORK_HOURS = {
  url: 'http://script.test/macros/s/qg/exec',
  secret: 'r'.repeat(40),
  documentId: 'documento-2026-abcdef',
} as const;

const MONTHS = [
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
];

export interface FakeWorkDay {
  /** Day of the month. */
  day: number;
  start: string;
  end: string;
  hours: string;
}

export class FakeWorkHours {
  offline = false;
  /** The year of the document (the end-to-end server uses the current one). */
  constructor(readonly year = 2026) {}
  /** Every request body received, for assertions. */
  readonly requests: Record<string, unknown>[] = [];
  /** "2026-11" → worked days; a month missing here has no sheet. */
  readonly months = new Map<string, FakeWorkDay[]>();
  /** "2026-11" → the sheet's month total (G18), when it differs from the plain sum. */
  readonly monthTotals = new Map<string, string>();

  /** Fills a month with 6:00–14:00 on the given days. */
  worked(month: string, days: number[]): void {
    this.months.set(
      month,
      days.map((day) => ({ day, start: '6:00', end: '14:00', hours: '8:00' })),
    );
  }

  fetch = (async (_input: string | URL | Request, init?: RequestInit): Promise<Response> => {
    if (this.offline) throw new TypeError('fetch failed');
    const raw = init?.body;
    const text =
      typeof raw === 'string'
        ? raw
        : raw instanceof Uint8Array
          ? new TextDecoder().decode(raw)
          : '{}';
    const body = JSON.parse(text) as Record<string, unknown>;
    this.requests.push(body);
    const answer = (value: unknown) => Promise.resolve(Response.json(value));
    if (body.azione !== 'riepilogo' || body.segreto !== FAKE_WORK_HOURS.secret) {
      return answer({ ok: false, errore: 'Codice segreto non valido.' });
    }
    if (body.documentId !== FAKE_WORK_HOURS.documentId) {
      return answer({ ok: false, errore: 'Documento non trovato' });
    }
    const index = MONTHS.indexOf(String(body.foglio));
    const month = `${String(this.year)}-${String(index + 1).padStart(2, '0')}`;
    const worked = this.months.get(month);
    if (!worked) return answer({ ok: true, esiste: false, giorni: [], totali: [] });
    const length = new Date(Date.UTC(this.year, index + 1, 0)).getUTCDate();
    const two = (n: number) => String(n).padStart(2, '0');
    const giorni = Array.from({ length }, (_, i) => {
      const day = worked.find((item) => item.day === i + 1);
      return {
        data: `${two(i + 1)}/${two(index + 1)}/${String(this.year)}`,
        inizio: day?.start ?? '',
        fine: day?.end ?? '',
        ore: day?.hours ?? '',
      };
    });
    const total = this.monthTotals.get(month) ?? `${String(worked.length * 8)}:00`;
    return answer({
      ok: true,
      esiste: true,
      oreMese: total,
      giorni,
      totali: [
        { cella: 'G16', etichetta: 'Paga oraria', valore: '10,154' },
        { cella: 'G18', etichetta: 'Ore mese', valore: total },
        { cella: 'G19', etichetta: 'Ore straordinarie', valore: '0,00' },
        { cella: 'G20', etichetta: 'Lordo del mese (€)', valore: '€ 1.305,00' },
        { cella: 'G21', etichetta: 'Straordinari e maggiorazioni (€)', valore: '€ 0,00' },
        { cella: 'G23', etichetta: 'Netto stimato (€)', valore: '€ 1.044,00' },
      ],
    });
  }) as typeof fetch;
}
