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
