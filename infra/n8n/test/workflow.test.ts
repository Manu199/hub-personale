import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { buildErrorWorkflow, buildWorkflow, serialize } from '../build-workflow.mjs';

interface Node {
  name: string;
  type: string;
  parameters: { jsCode?: string };
}
interface Workflow {
  nodes: Node[];
}

type Json = Record<string, unknown>;

/** What install-workflow.sh fills in from /opt/n8n/.env, with test values. */
const CHAT_ID = 123456789;
const DOCUMENTI = { 2025: 'documento-ore-2025', 2026: 'documento-ore-2026' };
function installed(file: string): Workflow {
  return JSON.parse(
    readFileSync(new URL(file, import.meta.url), 'utf8')
      .replaceAll('__TELEGRAM_CHAT_ID__', String(CHAT_ID))
      .replaceAll('__DOCUMENTI_ORE__', '2025=documento-ore-2025,2026=documento-ore-2026'),
  ) as Workflow;
}
const workflow = installed('../workflow.json');
const errorWorkflow = installed('../error-workflow.json');

/** Runs a Code node of the committed workflow the way n8n does (Run Once for Each Item). */
function run(
  source: Workflow,
  name: string,
  input: Json,
  refs: Record<string, Json> = {},
  now = new Date('2026-12-04T09:00:00Z'),
): Json {
  const node = source.nodes.find((n) => n.name === name);
  if (!node?.parameters.jsCode) throw new Error(`Nodo ${name} non trovato`);
  // eslint-disable-next-line @typescript-eslint/no-implied-eval
  const body = new Function('$input', '$', '$now', node.parameters.jsCode) as (
    input: unknown,
    ref: unknown,
    now: unknown,
  ) => { json: Json };
  return body({ item: { json: input } }, (ref: string) => ({ item: { json: refs[ref] } }), {
    toJSDate: () => now,
  }).json;
}

const message = (text: string, chatId = CHAT_ID) => ({ message: { text, chat: { id: chatId } } });
const parse = (text: string, now?: Date) =>
  run(workflow, 'Interpreta messaggio', message(text), {}, now);

describe('committed workflow', () => {
  it('matches the sources in code/ (run node infra/n8n/build-workflow.mjs)', async () => {
    expect(readFileSync(new URL('../workflow.json', import.meta.url), 'utf8')).toBe(
      await serialize(buildWorkflow()),
    );
    expect(readFileSync(new URL('../error-workflow.json', import.meta.url), 'utf8')).toBe(
      await serialize(buildErrorWorkflow()),
    );
  });

  it('never sends the n8n attribution and only listens to the owner', async () => {
    const json = await serialize(buildWorkflow());
    expect(json).toContain('"appendAttribution": false');
    expect(json).toContain('"chatIds": "__TELEGRAM_CHAT_ID__"');
    // No personal data in the repository: chat and documents come from .env at install time.
    expect(json).not.toMatch(/\b\d{7,}\b/);
  });
});

describe('Interpreta messaggio', () => {
  it.each([
    ['ok', '6.00.00', '14.00.00', '04/12/2026'],
    ['OK', '6.00.00', '14.00.00', '04/12/2026'],
    ['9', '6.00.00', '9.00.00', '04/12/2026'],
    ['6,14', '6.00.00', '14.00.00', '04/12/2026'],
    ['6 10', '6.00.00', '10.00.00', '04/12/2026'],
    ['6-10', '6.00.00', '10.00.00', '04/12/2026'],
    ['6:30,14:30', '6.30.00', '14.30.00', '04/12/2026'],
    ['6.30 14', '6.30.00', '14.00.00', '04/12/2026'],
    ['7,15 03/04', '7.00.00', '15.00.00', '03/04/2026'],
    ['7 15 3/4', '7.00.00', '15.00.00', '03/04/2026'],
    ['ieri ok', '6.00.00', '14.00.00', '03/12/2026'],
    ['  Ieri   6,12 ', '6.00.00', '12.00.00', '03/12/2026'],
  ])('«%s» → %s–%s on %s', (text, inizio, fine, dataFoglio) => {
    expect(parse(text)).toMatchObject({
      azione: 'scrivi',
      chatId: CHAT_ID,
      documentId: DOCUMENTI[2026],
      inizio,
      fine,
      dataFoglio,
    });
  });

  it('describes the day and picks the month sheet', () => {
    expect(parse('ok')).toMatchObject({
      foglio: 'Dicembre',
      etichetta: 'Ven 04/12/2026',
      inizioTesto: '6:00',
      fineTesto: '14:00',
    });
    expect(parse('7,15 03/04')).toMatchObject({ foglio: 'Aprile', etichetta: 'Ven 03/04/2026' });
  });

  it('uses the Rome date, not UTC, around midnight', () => {
    // 23:30 UTC on 4 December is already 5 December in Rome.
    expect(parse('ok', new Date('2026-12-04T23:30:00Z'))).toMatchObject({
      dataFoglio: '05/12/2026',
    });
  });

  it('reads a date without a year far ahead as last year', () => {
    const answer = parse('ok 31/12', new Date('2027-01-02T09:00:00Z'));
    expect(answer).toMatchObject({ azione: 'scrivi', dataFoglio: '31/12/2026' });
  });

  it('answers with the help for commands and unknown text', () => {
    expect(parse('/start')).toMatchObject({ azione: 'rispondi', chatId: CHAT_ID });
    expect(String(parse('/start').testo)).toContain('ok → oggi 6:00–14:00');
    expect(String(parse('ciao').testo)).toContain('Non ho capito «ciao»');
    expect(String(parse('25').testo)).toContain('Non ho capito');
    expect(String(parse('6,14,18').testo)).toContain('Non ho capito');
    expect(String(parse('6:75').testo)).toContain('Non ho capito');
  });

  it('refuses impossible dates and equal times', () => {
    expect(parse('ok 31/02')).toMatchObject({
      azione: 'rispondi',
      testo: 'La data «31/02» non esiste.',
    });
    expect(String(parse('6,6').testo)).toContain('uguali');
  });

  it('explains what to do when the year has no document', () => {
    const answer = parse('ok', new Date('2027-01-04T09:00:00Z'));
    expect(answer.azione).toBe('rispondi');
    expect(String(answer.testo)).toContain('Non ho il foglio del 2027');
  });

  it('answers a non-text message', () => {
    const answer = run(workflow, 'Interpreta messaggio', { message: { chat: { id: CHAT_ID } } });
    expect(String(answer.testo)).toContain('Mandami un messaggio di testo');
  });
});

describe('Interpreta messaggio: malattia e ferie', () => {
  it.each([
    ['M', 'M', '04/12/2026', '04/12/2026'],
    ['m', 'M', '04/12/2026', '04/12/2026'],
    ['malattia', 'M', '04/12/2026', '04/12/2026'],
    ['ieri M', 'M', '03/12/2026', '03/12/2026'],
    ['M 7/12', 'M', '07/12/2026', '07/12/2026'],
    ['M 7,12', 'M', '07/12/2026', '07/12/2026'],
    ['M 7,12 11,12', 'M', '07/12/2026', '11/12/2026'],
    ['F 7/12 11/12', 'F', '07/12/2026', '11/12/2026'],
    ['ferie 28.12 31.12', 'F', '28/12/2026', '31/12/2026'],
    ['F 30/11/2026 2/12/26', 'F', '30/11/2026', '02/12/2026'],
  ])('«%s» → %s from %s to %s', (text, tipo, dal, al) => {
    expect(parse(text)).toMatchObject({
      azione: 'assenza',
      chatId: CHAT_ID,
      tipo,
      richiesta: { azione: 'assenza', documentId: DOCUMENTI[2026], tipo, dal, al },
    });
  });

  it('describes the period', () => {
    expect(parse('M 7,12 11,12').etichetta).toBe('Lun 07/12/2026 – Ven 11/12/2026');
    expect(parse('F').etichetta).toBe('Ven 04/12/2026');
  });

  it('refuses what it cannot mark', () => {
    expect(String(parse('M 11,12 7,12').testo)).toContain('viene prima');
    expect(String(parse('F 1/11 15/12').testo)).toContain('Al massimo 31 giorni');
    expect(String(parse('M 31/02').testo)).toBe('La data «31/02» non esiste.');
    expect(String(parse('M 1/12 2/12 3/12').testo)).toContain('Non ho capito');
    expect(String(parse('M 7/12 domani').testo)).toContain('Non ho capito');
    expect(String(parse('M 6,14').testo)).toBe('La data «6,14» non esiste.');
    expect(String(parse('F 28/12/2026 2/1/2027').testo)).toContain('Un anno alla volta');
    expect(String(parse('M', new Date('2027-01-04T09:00:00Z')).testo)).toContain(
      'Non ho il foglio del 2027',
    );
    // Words that are not commands stay as before.
    expect(String(parse('constructor').testo)).toContain('Non ho capito');
  });

  it('explains the new commands in the help', () => {
    expect(String(parse('?').testo)).toContain("M 7,12 11,12 → malattia dal 7 all'11 dicembre");
  });
});

describe('Conferma: malattia e ferie', () => {
  const confirm = (text: string, answer: Json) =>
    run(workflow, 'Conferma', answer, { 'Interpreta messaggio': parse(text) }).testo;

  it('lists the marked days and the skipped ones', () => {
    expect(
      confirm('M 7,12 13,12', {
        ok: true,
        tipo: 'M',
        segnati: ['07/12/2026', '09/12/2026', '10/12/2026', '11/12/2026'],
        saltati: ['08/12/2026', '12/12/2026', '13/12/2026'],
        copiati: [],
        ferieResidue: '56,616',
      }),
    ).toBe(
      '🤒 Malattia: Lun 07/12 – Ven 11/12 (4 giorni)\nNon segnati (sabato, domenica o festivo): Mar 08/12, Sab 12/12, Dom 13/12',
    );
  });

  it('adds the hours and the remaining holidays for «F» and the created sheets', () => {
    expect(
      confirm('F 30/11 2/12', {
        ok: true,
        tipo: 'F',
        segnati: ['30/11/2026', '01/12/2026', '02/12/2026'],
        saltati: [],
        copiati: [{ foglio: 'Dicembre', copiatoDa: 'Novembre' }],
        ferieResidue: '32,616',
      }),
    ).toBe(
      '🏖️ Ferie: Lun 30/11 – Mer 02/12 (3 giorni, 24 h)\nFerie residue: 32,616 h\nHo creato il foglio «Dicembre» copiando «Novembre».',
    );
    expect(
      confirm('F 12/12', {
        ok: true,
        tipo: 'F',
        segnati: [],
        saltati: ['12/12/2026'],
        copiati: [],
        ferieResidue: '32,616',
      }),
    ).toBe(
      'Nessun giorno lavorativo in Sab 12/12/2026: non ho segnato niente.\nNon segnati (sabato, domenica o festivo): Sab 12/12\nFerie residue: 32,616 h',
    );
  });

  it('sends the whole request built by the parser to the Apps Script', () => {
    const node = buildWorkflow().nodes.find((n) => n.name === 'Scrivi nel foglio');
    expect(JSON.stringify(node?.parameters)).toContain('$json.richiesta');
    expect(parse('ok').richiesta).toEqual({
      documentId: DOCUMENTI[2026],
      foglio: 'Dicembre',
      dataFoglio: '04/12/2026',
      inizio: '6.00.00',
      fine: '14.00.00',
    });
  });
});

describe('Conferma', () => {
  const parsed = parse('6,10');

  it('confirms with the hours computed by the sheet', () => {
    const answer = run(
      workflow,
      'Conferma',
      { ok: true, riga: 7, oreGiorno: '4:00', oreMese: '68:00', copiatoDa: 'Novembre' },
      { 'Interpreta messaggio': parsed },
    );
    expect(answer).toEqual({
      chatId: CHAT_ID,
      testo:
        '✅ Ven 04/12/2026: 6:00–10:00 (4:00 h)\nTotale Dicembre: 68:00 h\nHo creato il foglio «Dicembre» copiando «Novembre».',
    });
  });

  it('turns a refusal of the script into an error for the error workflow', () => {
    expect(() =>
      run(
        workflow,
        'Conferma',
        { ok: false, errore: 'Codice segreto non valido.' },
        { 'Interpreta messaggio': parsed },
      ),
    ).toThrow('Codice segreto non valido.');
  });

  it('sends the write to the Apps Script with the secret placeholder', () => {
    const node = buildWorkflow().nodes.find((n) => n.name === 'Scrivi nel foglio');
    expect(node?.parameters).toMatchObject({ method: 'POST', url: '__APPS_SCRIPT_URL__' });
    expect(JSON.stringify(node?.parameters)).toContain("segreto: '__APPS_SCRIPT_SECRET__'");
  });
});

describe('Spiega errore', () => {
  const explain = (message: string) =>
    String(
      run(errorWorkflow, 'Spiega errore', {
        execution: { error: { message }, lastNodeExecuted: 'Scrivi nel foglio' },
      }).testo,
    );

  it('always writes to the owner and translates the usual errors', () => {
    expect(
      run(errorWorkflow, 'Spiega errore', { execution: { error: { message: 'x' } } }).chatId,
    ).toBe(CHAT_ID);
    expect(explain('Codice segreto non valido.')).toContain('codice segreto');
    expect(explain('404 - Not Found')).toContain('APPS_SCRIPT_URL');
    expect(explain('getaddrinfo EAI_AGAIN script.google.com')).toContain('non risponde');
    expect(explain('Nel foglio Dicembre non trovo la riga del 04/12/2026')).toBe(
      '⚠️ Non ho aggiornato il foglio.\nNel foglio Dicembre non trovo la riga del 04/12/2026\n(passo: Scrivi nel foglio)',
    );
  });
});
