import { readFileSync } from 'node:fs';
import { beforeEach, describe, expect, it } from 'vitest';

const SECRET = 'a'.repeat(64);
const READ_SECRET = 'b'.repeat(64);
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

interface Cell {
  value?: string;
  formula?: string;
  display?: string;
}

const column = (letters: string) => letters.charCodeAt(0) - 64;
function parseA1(a1: string): [number, number, number, number] {
  const [from, to = from] = a1.split(':') as [string, string?];
  const cell = (ref: string) => {
    const match = /^([A-Z])(\d+)$/.exec(ref);
    if (!match) throw new Error(`A1 non gestito: ${ref}`);
    return [Number(match[2]), column(match[1]!)] as const;
  };
  const [r1, c1] = cell(from);
  const [r2, c2] = cell(to);
  return [r1, c1, r2 - r1 + 1, c2 - c1 + 1];
}

/** Minimal in-memory sheet: column A shows the dates the real formulas compute from D1 + A2. */
class FakeSheet {
  cells = new Map<string, Cell>();
  constructor(
    public doc: FakeDoc,
    public name: string,
  ) {}
  getName() {
    return this.name;
  }
  getIndex() {
    return this.doc.sheets.indexOf(this) + 1;
  }
  cell(row: number, col: number): Cell {
    const key = `${String(row)},${String(col)}`;
    let cell = this.cells.get(key);
    if (!cell) {
      cell = {};
      this.cells.set(key, cell);
    }
    return cell;
  }
  display(row: number, col: number): string {
    if (col === 1 && row >= 4 && row <= 34) {
      const year = Number(this.cell(1, 4).value);
      const month = MONTHS.indexOf(this.cell(2, 1).value ?? '') + 1;
      const day = row - 3;
      if (month === 0 || day > new Date(Date.UTC(year, month, 0)).getUTCDate()) return '';
      const two = (n: number) => String(n).padStart(2, '0');
      return `${two(day)}/${two(month)}/${String(year)}`;
    }
    const cell = this.cell(row, col);
    return cell.display ?? cell.value ?? '';
  }
  getRange(a1OrRow: string | number, col?: number, rows = 1, cols = 1) {
    const [r, c, nr, nc] =
      typeof a1OrRow === 'string' ? parseA1(a1OrRow) : [a1OrRow, col!, rows, cols];
    const each = <T>(fn: (row: number, col: number, i: number, j: number) => T) =>
      Array.from({ length: nr }, (_, i) =>
        Array.from({ length: nc }, (_, j) => fn(r + i, c + j, i, j)),
      );
    return {
      getDisplayValues: () => each((row, cl) => this.display(row, cl)),
      getDisplayValue: () => this.display(r, c),
      setValues: (values: string[][]) => {
        each((row, cl, i, j) =>
          this.cells.set(`${String(row)},${String(cl)}`, { value: values[i]![j]! }),
        );
      },
      setValue: (value: string) => {
        this.cells.set(`${String(r)},${String(c)}`, { value });
      },
      setFormula: (formula: string) => {
        this.cells.set(`${String(r)},${String(c)}`, { formula });
      },
      clearContent: () => {
        each((row, cl) => this.cells.delete(`${String(row)},${String(cl)}`));
      },
    };
  }
}

class FakeDoc {
  sheets: FakeSheet[] = [];
  getSheets() {
    return [...this.sheets];
  }
  getSheetByName(name: string) {
    return this.sheets.find((sheet) => sheet.name === name) ?? null;
  }
  addMonth(name: string, year = 2026) {
    const sheet = new FakeSheet(this, name);
    sheet.cell(1, 4).value = String(year);
    sheet.cell(2, 1).value = name;
    sheet.cell(16, 7).value = '10,154'; // hourly pay: kept when copied
    sheet.cell(24, 7).value = '1044'; // net pay: emptied when copied
    sheet.cell(18, 7).display = '120:00';
    sheet.cell(16, 6).value = 'Paga oraria';
    sheet.cell(18, 6).value = 'Ore mese:';
    sheet.cell(24, 5).value = 'Netto';
    for (let row = 4; row <= 10; row++) {
      sheet.cell(row, 3).value = '6.00.00';
      sheet.cell(row, 4).value = '14.00.00';
      sheet.cell(row, 5).display = '8:00';
    }
    this.sheets.push(sheet);
    return sheet;
  }
  insertSheet(name: string, index: number, options: { template: FakeSheet }) {
    const sheet = new FakeSheet(this, name);
    for (const [key, cell] of options.template.cells) sheet.cells.set(key, { ...cell });
    this.sheets.splice(index, 0, sheet);
    return sheet;
  }
}

const DOCUMENT_ID = 'documento-2026';
let doc: FakeDoc;
let flushed = 0;

function load(secret = SECRET, readSecret = READ_SECRET) {
  const code = readFileSync(new URL('../apps-script/bot-ore.gs', import.meta.url), 'utf8')
    .replace("'__SEGRETO__'", `'${secret}'`)
    .replace("'__SEGRETO_LETTURA__'", `'${readSecret}'`);
  const SpreadsheetApp = {
    openById: (id: string) => {
      if (id !== DOCUMENT_ID) throw new Error('Documento non trovato');
      return doc;
    },
    flush: () => {
      flushed++;
    },
  };
  const LockService = {
    getScriptLock: () => ({ waitLock: () => undefined, releaseLock: () => undefined }),
  };
  const ContentService = {
    MimeType: { JSON: 'json' },
    createTextOutput: (text: string) => ({ setMimeType: () => ({ text }) }),
  };
  // eslint-disable-next-line @typescript-eslint/no-implied-eval
  const script = new Function(
    'SpreadsheetApp',
    'LockService',
    'ContentService',
    `${code}\nreturn { doPost };`,
  ) as (...globals: unknown[]) => { doPost: (e: unknown) => { text: string } };
  const { doPost } = script(SpreadsheetApp, LockService, ContentService);
  return (body: Record<string, unknown>) =>
    JSON.parse(doPost({ postData: { contents: JSON.stringify(body) } }).text) as Record<
      string,
      unknown
    >;
}

const request = (extra: Record<string, unknown> = {}) => ({
  segreto: SECRET,
  documentId: DOCUMENT_ID,
  foglio: 'Novembre',
  dataFoglio: '04/11/2026',
  inizio: '6.00.00',
  fine: '10.00.00',
  ...extra,
});

beforeEach(() => {
  doc = new FakeDoc();
  flushed = 0;
});

describe('Apps Script web app', () => {
  it('refuses a wrong secret and a file whose secret was never filled in', () => {
    doc.addMonth('Novembre');
    expect(load()(request({ segreto: 'sbagliato' }))).toEqual({
      ok: false,
      errore: 'Codice segreto non valido.',
    });
    expect(load('__SEGRETO__')(request({ segreto: '__SEGRETO__' }))).toMatchObject({ ok: false });
    expect(doc.getSheetByName('Novembre')!.display(7, 4)).toBe('14.00.00');
  });

  it('writes start and end on the row of the day and answers with the sheet hours', () => {
    const november = doc.addMonth('Novembre');
    november.cell(7, 5).display = '4:00';
    const answer = load()(request());
    expect(answer).toEqual({
      ok: true,
      riga: 7,
      oreGiorno: '4:00',
      oreMese: '120:00',
      copiatoDa: null,
    });
    expect(november.cell(7, 3).value).toBe('6.00.00');
    expect(november.cell(7, 4).value).toBe('10.00.00');
    expect(november.cell(7, 5).display).toBe('4:00'); // formulas untouched
    expect(flushed).toBe(1);
  });

  it('creates a missing month from the previous one', () => {
    doc.addMonth('Febbraio');
    doc.addMonth('Ottobre');
    doc.addMonth('Novembre');
    const answer = load()(request({ foglio: 'Dicembre', dataFoglio: '04/12/2026' }));
    expect(answer).toMatchObject({ ok: true, riga: 7, copiatoDa: 'Novembre' });

    expect(doc.getSheets().map((sheet) => sheet.getName())).toEqual([
      'Febbraio',
      'Ottobre',
      'Novembre',
      'Dicembre',
    ]);
    const december = doc.getSheetByName('Dicembre')!;
    expect(december.cell(2, 1).value).toBe('Dicembre');
    expect(december.cell(7, 3).value).toBe('6.00.00');
    expect(december.cell(7, 4).value).toBe('10.00.00');
    expect(december.cells.has('4,3')).toBe(false); // other days emptied
    expect(december.cells.has('24,7')).toBe(false); // net pay emptied
    expect(december.cell(16, 7).value).toBe('10,154'); // hourly pay kept
    const months = 'Febbraio!X,Ottobre!X,Novembre!X,Dicembre!X';
    expect(december.cell(28, 7).formula).toBe(
      `=IF(COUNT(${months.replaceAll('X', 'G24')})=0,"",SUM(${months.replaceAll('X', 'G24')}))`,
    );
    expect(december.cell(33, 7).formula).toBe(
      `=IF(G30="","",ROUND(SUM(${months.replaceAll('X', 'G30')}),3))`,
    );
    expect(december.cell(34, 7).formula).toBe(
      `=IF(G30="","",ROUND(SUM(${months.replaceAll('X', 'G31')}),3))`,
    );
    // The source month is untouched.
    expect(doc.getSheetByName('Novembre')!.cell(4, 3).value).toBe('6.00.00');
  });

  it('puts an early month before the first existing one', () => {
    doc.addMonth('Febbraio');
    doc.addMonth('Marzo');
    expect(load()(request({ foglio: 'Gennaio', dataFoglio: '05/01/2026' }))).toMatchObject({
      ok: true,
      riga: 8,
      copiatoDa: 'Febbraio',
    });
    expect(doc.getSheets().map((sheet) => sheet.getName())).toEqual([
      'Gennaio',
      'Febbraio',
      'Marzo',
    ]);
    expect(doc.getSheetByName('Gennaio')!.cell(28, 7).formula).toContain('SUM(Gennaio!G24)');
  });

  it('explains what is wrong instead of writing', () => {
    doc.addMonth('Novembre');
    const post = load();
    expect(post(request({ inizio: '=1+1' }))).toEqual({
      ok: false,
      errore: 'Richiesta non valida.',
    });
    expect(post(request({ dataFoglio: '04/11/2025' }))).toMatchObject({
      ok: false,
      errore: expect.stringContaining('non trovo la riga del 04/11/2025') as unknown,
    });
    expect(post(request({ documentId: 'altro' }))).toEqual({
      ok: false,
      errore: 'Documento non trovato',
    });
    expect(new FakeDoc().getSheets()).toEqual([]);
    doc = new FakeDoc();
    expect(post(request({ foglio: 'Dicembre', dataFoglio: '04/12/2026' }))).toMatchObject({
      ok: false,
      errore: expect.stringContaining('nessun foglio mensile') as unknown,
    });
  });

  it('reads a month with the read-only secret and never writes with it', () => {
    const november = doc.addMonth('Novembre');
    const post = load();
    const answer = post({
      azione: 'riepilogo',
      segreto: READ_SECRET,
      documentId: DOCUMENT_ID,
      foglio: 'Novembre',
    });
    expect(answer).toMatchObject({ ok: true, esiste: true, oreMese: '120:00' });
    const giorni = answer.giorni as { data: string; inizio: string; fine: string; ore: string }[];
    expect(giorni).toHaveLength(30);
    expect(giorni[0]).toEqual({
      data: '01/11/2026',
      inizio: '6.00.00',
      fine: '14.00.00',
      ore: '8:00',
    });
    expect(giorni[10]).toEqual({ data: '11/11/2026', inizio: '', fine: '', ore: '' });
    expect(answer.totali).toEqual([
      { cella: 'G16', etichetta: 'Paga oraria', valore: '10,154' },
      { cella: 'G18', etichetta: 'Ore mese', valore: '120:00' },
      { cella: 'G24', etichetta: 'Netto', valore: '1044' },
    ]);

    expect(
      post({
        azione: 'riepilogo',
        segreto: READ_SECRET,
        documentId: DOCUMENT_ID,
        foglio: 'Maggio',
      }),
    ).toEqual({ ok: true, esiste: false, giorni: [], totali: [] });
    // The write secret does not read, the read secret does not write.
    expect(
      post({ azione: 'riepilogo', segreto: SECRET, documentId: DOCUMENT_ID, foglio: 'Novembre' }),
    ).toEqual({ ok: false, errore: 'Codice segreto non valido.' });
    expect(post(request({ segreto: READ_SECRET }))).toEqual({
      ok: false,
      errore: 'Codice segreto non valido.',
    });
    expect(november.cell(7, 4).value).toBe('14.00.00');
    // A read secret never filled in refuses everything.
    expect(
      load(
        SECRET,
        '__SEGRETO_LETTURA__',
      )({
        azione: 'riepilogo',
        segreto: '__SEGRETO_LETTURA__',
        documentId: DOCUMENT_ID,
        foglio: 'Novembre',
      }),
    ).toMatchObject({ ok: false });
  });
});
