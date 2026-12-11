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

/** Public holidays the fake L column knows (month × 100 + day). */
const HOLIDAYS = [101, 1208, 1225, 1226];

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
// Locale of the fake document: Italian sheets want «;» between arguments and «,» for decimals.
let semicolonLocale = false;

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
  date(row: number): Date | null {
    const year = Number(this.cell(1, 4).value);
    const month = MONTHS.indexOf(this.cell(2, 1).value ?? '') + 1;
    const day = row - 3;
    if (row < 4 || row > 34 || month === 0) return null;
    if (day > new Date(Date.UTC(year, month, 0)).getUTCDate()) return null;
    return new Date(Date.UTC(year, month - 1, day));
  }
  display(row: number, col: number): string {
    const date = this.date(row);
    const two = (n: number) => String(n).padStart(2, '0');
    if (col === 1 && row >= 4 && row <= 34) {
      if (!date) return '';
      return `${two(date.getUTCDate())}/${two(date.getUTCMonth() + 1)}/${String(date.getUTCFullYear())}`;
    }
    if (col === 12 && row >= 4 && row <= 34) {
      // What the sheet formula in L computes: public holiday, Sunday, Saturday or nothing.
      if (!date) return '';
      const code = (date.getUTCMonth() + 1) * 100 + date.getUTCDate();
      if (HOLIDAYS.includes(code)) return 'FEST';
      return ['DOM', '', '', '', '', '', 'SAB'][date.getUTCDay()]!;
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
    const key = (row: number, cl: number) => `${String(row)},${String(cl)}`;
    const range = {
      getDisplayValues: () => each((row, cl) => this.display(row, cl)),
      getDisplayValue: () => this.display(r, c),
      getValues: () => each((row, cl) => this.cells.get(key(row, cl))?.value ?? ''),
      getValue: () => {
        const cell = this.cells.get(key(r, c));
        // The locale probe: =SUM(1,2) is 3 with commas, 1.2 (one decimal number) with «;».
        if (cell?.formula === '=SUM(1,2)') return semicolonLocale ? 1.2 : 3;
        return cell?.value ?? '';
      },
      getFormula: () => this.cells.get(key(r, c))?.formula ?? '',
      setValues: (values: (string | number)[][]) => {
        each((row, cl, i, j) => this.cells.set(key(row, cl), { value: String(values[i]![j]!) }));
        return range;
      },
      setValue: (value: string | number) => {
        this.cells.set(key(r, c), { value: String(value) });
        return range;
      },
      setFormula: (formula: string) => {
        this.cells.set(key(r, c), { formula });
        return range;
      },
      setFormulas: (formulas: string[][]) => {
        each((row, cl, i, j) => this.cells.set(key(row, cl), { formula: formulas[i]![j]! }));
        return range;
      },
      setNumberFormat: () => range,
      clearContent: () => {
        each((row, cl) => this.cells.delete(key(row, cl)));
        return range;
      },
    };
    return range;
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
  insertSheet(name: string, index: number, options?: { template: FakeSheet }) {
    const sheet = new FakeSheet(this, name);
    for (const [key, cell] of options?.template.cells ?? []) sheet.cells.set(key, { ...cell });
    this.sheets.splice(index, 0, sheet);
    return sheet;
  }
}

const DOCUMENT_ID = 'documento-2026';
let doc: FakeDoc;
let flushed = 0;
let fixSheet: () => string = () => '';

function load(secret = SECRET, readSecret = READ_SECRET) {
  const code = readFileSync(new URL('../apps-script/bot-ore.gs', import.meta.url), 'utf8')
    .replace("'__SEGRETO__'", `'${secret}'`)
    .replace("'__SEGRETO_LETTURA__'", `'${readSecret}'`);
  const SpreadsheetApp = {
    getActiveSpreadsheet: () => doc,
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
    `${code}\nreturn { doPost, sistemaFoglio };`,
  ) as (...globals: unknown[]) => {
    doPost: (e: unknown) => { text: string };
    sistemaFoglio: () => string;
  };
  const { doPost, sistemaFoglio } = script(SpreadsheetApp, LockService, ContentService);
  fixSheet = sistemaFoglio;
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
    expect(december.cell(16, 7).formula).toBe('=Parametri!$B$5'); // hourly pay from «Parametri»
    // The formulas are written again: same year-to-date sums in every month, no list to update.
    expect(december.cell(28, 7).formula).toContain(
      `(T$6>=12)*IFERROR(N(INDIRECT("'Dicembre'!T16")),0)`,
    );
    expect(december.cell(28, 7).formula).toContain(
      `(T$6>=1)*IFERROR(N(INDIRECT("'Gennaio'!T16")),0)`,
    );
    expect(december.cell(30, 7).formula).toBe('=IF(T6>=T17,ROUND(Parametri!$B$21/12,3),0)');
    expect(december.cell(31, 7).formula).toBe('=SUMIFS(M4:M34,I4:I34,"F")');
    expect(december.cell(18, 7).formula).toBe('=SUM(E4:E34)');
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
    expect(doc.getSheetByName('Gennaio')!.cell(20, 7).formula).toContain('Parametri!$B$2');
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

  it('writes worked hours and clears a sick or holiday mark of that day', () => {
    const november = doc.addMonth('Novembre');
    november.cell(7, 9).value = 'M';
    expect(load()(request())).toMatchObject({ ok: true, riga: 7 });
    expect(november.cells.has('7,9')).toBe(false);
  });
});

describe('sick and holiday days (azione «assenza»)', () => {
  const absence = (extra: Record<string, unknown> = {}) => ({
    segreto: SECRET,
    azione: 'assenza',
    documentId: DOCUMENT_ID,
    tipo: 'M',
    dal: '07/12/2026',
    al: '13/12/2026',
    ...extra,
  });

  it('marks the working days, empties their times and skips weekends and holidays', () => {
    const december = doc.addMonth('Dicembre');
    december.cell(35, 7).display = '56,616';
    december.cell(10, 9).value = '';
    for (let row = 4; row <= 34; row++) {
      december.cell(row, 3).value = '6.00.00';
      december.cell(row, 4).value = '14.00.00';
    }
    const answer = load()(absence());
    expect(answer).toEqual({
      ok: true,
      tipo: 'M',
      segnati: ['07/12/2026', '09/12/2026', '10/12/2026', '11/12/2026'],
      saltati: ['08/12/2026', '12/12/2026', '13/12/2026'],
      copiati: [],
      ferieResidue: '56,616',
    });
    // 7 December is row 10: marked, times emptied; 8 December (holiday) untouched.
    expect(december.cell(10, 9).value).toBe('M');
    expect(december.cells.has('10,3')).toBe(false);
    expect(december.cells.has('10,4')).toBe(false);
    expect(december.cells.has('11,9')).toBe(false);
    expect(december.cell(11, 3).value).toBe('6.00.00');
    expect(december.cell(15, 3).value).toBe('6.00.00'); // Saturday 12 kept
    expect(flushed).toBe(1);
  });

  it('crosses into a missing month by creating it', () => {
    doc.addMonth('Novembre');
    const answer = load()(absence({ tipo: 'F', dal: '30/11/2026', al: '02/12/2026' }));
    expect(answer).toMatchObject({
      ok: true,
      tipo: 'F',
      segnati: ['30/11/2026', '01/12/2026', '02/12/2026'],
      saltati: [],
      copiati: [{ foglio: 'Dicembre', copiatoDa: 'Novembre' }],
    });
    expect(doc.getSheetByName('Novembre')!.cell(33, 9).value).toBe('F');
    expect(doc.getSheetByName('Dicembre')!.cell(4, 9).value).toBe('F');
    expect(doc.getSheetByName('Dicembre')!.cell(5, 9).value).toBe('F');
  });

  it('refuses unknown types, reversed or too long periods and wrong dates', () => {
    doc.addMonth('Dicembre');
    const post = load();
    for (const extra of [
      { tipo: 'X' },
      { dal: '11/12/2026', al: '07/12/2026' },
      { dal: '01/11/2026', al: '02/12/2026' },
      { dal: '31/11/2026' },
      { al: '=1+1' },
    ]) {
      expect(post(absence(extra))).toEqual({ ok: false, errore: 'Richiesta non valida.' });
    }
    expect(post(absence({ segreto: READ_SECRET }))).toEqual({
      ok: false,
      errore: 'Codice segreto non valido.',
    });
    expect(doc.getSheetByName('Dicembre')!.cells.has('10,9')).toBe(false);
  });
});

describe('sistemaFoglio (run once from the Apps Script editor)', () => {
  it('creates «Parametri» without amounts and writes the formulas in every month', () => {
    const february = doc.addMonth('Febbraio');
    const march = doc.addMonth('Marzo');
    february.cell(20, 9).formula = '=SUM(Febbraio!G20, Marzo!G20)';
    february.cell(30, 7).value = '9,154'; // typed from the payslip: kept
    february.cell(31, 7).value = '0';
    march.cell(12, 9).value = 'F';
    load();
    expect(fixSheet()).toBe('Formule scritte in 2 mesi.');

    const params = doc.getSheetByName('Parametri')!;
    expect(doc.getSheets().map((sheet) => sheet.getName())).toEqual([
      'Febbraio',
      'Marzo',
      'Parametri',
    ]);
    expect(params.cell(2, 1).value).toBe('Retribuzione mensile lorda (€)');
    expect(params.cell(2, 2).value).toBe(''); // amounts are typed by the owner
    expect(params.cell(3, 2).value).toBe('');
    expect(params.cell(5, 2).formula).toBe('=IF(B2="","",B2/B4)');
    expect(params.cell(4, 2).value).toBe('173');
    expect(params.cell(26, 1).value).toBe('Data di assunzione (vuoto = 1° gennaio)');
    expect(params.cell(26, 2).value).toBe(''); // personal data: typed by the owner
    expect(params.cell(2, 6).value).toBe('1104');
    expect(params.cell(13, 1).value).toBe('Straordinario festivo');
    expect(params.cell(13, 2).value).toBe('0.61');

    // The old sum in column I (now the marks) is gone.
    expect(february.cell(20, 9)).toEqual({ value: '' });
    expect(march.cell(12, 9).value).toBe('F');
    expect(february.cell(30, 7).value).toBe('9,154');
    expect(february.cell(31, 7).value).toBe('0');
    expect(march.cell(30, 7).formula).toBe('=IF(T6>=T17,ROUND(Parametri!$B$21/12,3),0)');
    expect(march.cell(4, 18).formula).toContain('Parametri!$F$2:$F$5');
    expect(march.cell(20, 6).value).toBe('Lordo del mese (€)');
    expect(march.cell(20, 7).formula).toContain('T18+SUM(P4:P34)+T19+N(Parametri!$B$27)');
    expect(march.cell(23, 6).value).toBe('Netto stimato (€)');
    expect(march.cell(4, 10).formula).toBe('=IF(E4="",0,ROUND(E4*24,2))');
    expect(march.cell(34, 17).formula).toContain('IF(I34="M"');
    expect(march.cell(1, 20).formula).toBe('=FLOOR(DATE($D$1,5,DAY(MINUTE($D$1/38)/2+56)),7)-33');

    // Running it again changes nothing that was typed.
    params.cell(2, 2).value = '1000';
    expect(fixSheet()).toBe('Formule scritte in 2 mesi.');
    expect(params.cell(2, 2).value).toBe('1000');
    expect(february.cell(30, 7).value).toBe('9,154');
  });

  it('writes the formulas in the syntax of an Italian sheet', () => {
    semicolonLocale = true;
    try {
      const march = doc.addMonth('Marzo');
      load();
      expect(fixSheet()).toBe('Formule scritte in 1 mesi.');
      const params = doc.getSheetByName('Parametri')!;
      expect(params.cell(5, 2).formula).toBe('=IF(B2="";"";B2/B4)');
      expect(march.cell(4, 10).formula).toBe('=IF(E4="";0;ROUND(E4*24;2))');
      // Decimal numbers get a comma, text and function names keep their dots and commas.
      expect(march.cell(10, 20).formula).toContain('0,23*MIN(T9;28000/12)');
      expect(march.cell(18, 20).formula).toContain('NETWORKDAYS.INTL(');
      expect(march.cell(18, 20).formula).toContain('"0000001"');
      expect(march.cell(28, 7).formula).toContain(`IFERROR(N(INDIRECT("'Marzo'!T16"));0)`);
      expect(march.cell(21, 20).formula ?? '').toBe(''); // the probe cell is emptied
    } finally {
      semicolonLocale = false;
    }
  });
});
