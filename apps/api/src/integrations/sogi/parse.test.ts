import { describe, expect, it } from 'vitest';
import {
  assignKeys,
  classifyKind,
  extractSubject,
  htmlToLines,
  normalizeForKey,
  normalizeSogiDateTime,
  parseSogiDateTime,
  parseLenientJson,
  parseSogiItem,
  type ParsedSchoolEvent,
} from './parse';
import { sogiRangeBound } from './http-source';

const SAMPLE = {
  start: '2026-12-11T21:00',
  title: 'Verifica scritta',
  description:
    "<p>Data e ora dell'evento: Il 11/12/2026 alle 21:00</p><div>Verifica scritta di Storia</div>",
  end: '2026-12-1122:00',
  color: '#F2DEDE',
  textColor: '#000000',
};

function parsed(raw: unknown): ParsedSchoolEvent {
  const outcome = parseSogiItem(raw, 1);
  if (!outcome.ok) throw new Error(outcome.problem);
  return outcome.event;
}

describe('register dates', () => {
  it('normalizes the spellings seen in the register', () => {
    expect(normalizeSogiDateTime('2026-12-1122:00')).toBe('2026-12-11T22:00');
    expect(normalizeSogiDateTime('2026-12-11T21:00')).toBe('2026-12-11T21:00');
    expect(normalizeSogiDateTime('2026-12-11 21:00:00')).toBe('2026-12-11T21:00');
    expect(normalizeSogiDateTime('2026-12-11T9:05')).toBe('2026-12-11T09:05');
    expect(normalizeSogiDateTime('2026-12-11')).toBe('2026-12-11');
    expect(normalizeSogiDateTime('11/12/2026 21:00')).toBe('2026-12-11T21:00');
    expect(normalizeSogiDateTime('1/2/2027')).toBe('2027-02-01');
    expect(normalizeSogiDateTime(' 2026-12-11T21:00 ')).toBe('2026-12-11T21:00');
  });

  it('refuses impossible or unreadable values', () => {
    expect(normalizeSogiDateTime('2026-02-30T10:00')).toBeNull();
    expect(normalizeSogiDateTime('2026-12-11T24:00')).toBeNull();
    expect(normalizeSogiDateTime('2026-12-11T21:60')).toBeNull();
    expect(normalizeSogiDateTime('2026-12-11Z')).toBeNull();
    expect(normalizeSogiDateTime('domani')).toBeNull();
    expect(normalizeSogiDateTime('')).toBeNull();
  });

  it('reads times as Italian wall clock, summer time included', () => {
    // Winter: UTC+1.
    expect(parseSogiDateTime('2026-12-11T21:00')?.instant).toBe(Date.UTC(2026, 11, 11, 20, 0));
    // Summer: UTC+2.
    expect(parseSogiDateTime('2027-06-10T21:00')?.instant).toBe(Date.UTC(2027, 5, 10, 19, 0));
    // The day clocks go forward (28/03/2027) and the day they go back (25/10/2026).
    expect(parseSogiDateTime('2027-03-28T12:00')?.instant).toBe(Date.UTC(2027, 2, 28, 10, 0));
    expect(parseSogiDateTime('2026-10-25T12:00')?.instant).toBe(Date.UTC(2026, 9, 25, 11, 0));
  });

  it('takes explicit offsets as they are and shows them in Italian time', () => {
    const value = parseSogiDateTime('2026-12-11T23:30:00Z');
    expect(value?.instant).toBe(Date.UTC(2026, 11, 11, 23, 30));
    expect(value?.date).toBe('2026-12-12');
    expect(value?.time).toBe('00:30');
    expect(parseSogiDateTime('2026-12-11T21:00+01:00')?.instant).toBe(
      Date.UTC(2026, 11, 11, 20, 0),
    );
  });
});

describe('register descriptions', () => {
  it('turns HTML into plain lines without the repeated date', () => {
    expect(htmlToLines(SAMPLE.description)).toEqual(['Verifica scritta di Storia']);
    expect(
      htmlToLines(
        'Prima riga<br/>l&rsquo;attivit&agrave; &egrave; &#39;ok&#39; &amp; &#x2014; fine<script>alert(1)</script><p> </p>',
      ),
    ).toEqual(['Prima riga', "l’attività è 'ok' & — fine"]);
    expect(htmlToLines('<b>&lt;img src=x&gt;</b>')).toEqual(['<img src=x>']);
  });

  it('finds the subject in the usual phrasings', () => {
    const subject = (title: string, description: string) =>
      extractSubject(title, htmlToLines(description));
    expect(subject('Verifica scritta', SAMPLE.description)).toBe('Storia');
    expect(subject('Verifica', '<div>Materia: Sistemi e reti</div><div>VLAN</div>')).toBe(
      'Sistemi e reti',
    );
    expect(subject('Compiti', 'Compiti di Matematica: esercizi da pag. 112')).toBe('Matematica');
    expect(subject('Compiti', 'Compiti di matematica pag. 45')).toBe('Matematica');
    expect(
      subject('Interrogazione', 'Interrogazione orale di Lingua e letteratura italiana: Leopardi'),
    ).toBe('Lingua e letteratura italiana');
    expect(subject('Verifica di recupero di Storia', '')).toBe('Storia');
    expect(subject('Consegna', 'Consegna della relazione di Informatica sul progetto')).toBe(
      'Informatica',
    );
    expect(subject('Verifica scritta', 'Verifica scritta di Inglese – unit 5')).toBe('Inglese');
    expect(subject('Colloqui con i docenti', 'Ricevimento generale in aula magna')).toBeNull();
    expect(subject('Assemblea', '')).toBeNull();
  });

  it('tells tests, homework and appointments apart', () => {
    expect(classifyKind('Verifica scritta', '')).toBe('verifica');
    expect(classifyKind('Interrogazione', '')).toBe('verifica');
    expect(classifyKind('Compito in classe', '')).toBe('verifica');
    expect(classifyKind('Compiti', 'esercizi da pag. 112')).toBe('compito');
    expect(classifyKind('Consegna', 'relazione di Informatica')).toBe('compito');
    expect(classifyKind('Colloqui con i docenti', 'Ricevimento generale')).toBe('appuntamento');
  });
});

describe('register items', () => {
  it('reads the item shown by the register', () => {
    const event = parsed(SAMPLE);
    expect(event).toMatchObject({
      title: 'Verifica scritta',
      subject: 'Storia',
      kind: 'verifica',
      description: 'Verifica scritta di Storia',
      allDay: false,
      startAt: Date.UTC(2026, 11, 11, 20, 0),
      endAt: Date.UTC(2026, 11, 11, 21, 0),
      startDate: null,
      endDate: null,
      sourceColor: '#F2DEDE',
      sourceId: null,
    });
  });

  it('copes with missing, broken or odd fields', () => {
    const noEnd = parsed({ start: '2026-12-11T21:00', title: 'Prova' });
    expect(noEnd.endAt! - noEnd.startAt!).toBe(60 * 60_000);
    const endBefore = parsed({ start: '2026-12-11T21:00', end: '2026-12-11T20:00' });
    expect(endBefore.endAt! - endBefore.startAt!).toBe(60 * 60_000);
    const brokenEnd = parsed({ start: '2026-12-11T21:00', end: 42, title: null, color: 'red' });
    expect(brokenEnd.endAt! - brokenEnd.startAt!).toBe(60 * 60_000);
    expect(brokenEnd.title).toBe('Evento del registro');
    expect(brokenEnd.sourceColor).toBeNull();
    const titleFromText = parsed({ start: '2026-12-11', description: '<p>Uscita didattica</p>' });
    expect(titleFromText.title).toBe('Uscita didattica');
    // Unknown fields are kept in the raw item.
    expect(parsed({ ...SAMPLE, aula: 'B12' }).raw).toMatchObject({ aula: 'B12' });
  });

  it('reads all-day items with exclusive ends', () => {
    expect(parsed({ start: '2026-12-18', title: 'Assemblea' })).toMatchObject({
      allDay: true,
      startDate: '2026-12-18',
      endDate: '2026-12-19',
      startAt: null,
    });
    expect(
      parsed({ start: '2026-12-23', end: '2027-01-07', allDay: true, title: 'Vacanze' }),
    ).toMatchObject({ startDate: '2026-12-23', endDate: '2027-01-07' });
    // allDay wins over a time; an end with a time includes its day.
    expect(
      parsed({ start: '2026-12-23T08:00', end: '2026-12-24T12:00', allDay: true }),
    ).toMatchObject({ allDay: true, startDate: '2026-12-23', endDate: '2026-12-25' });
  });

  it('reports what cannot be read, in Italian', () => {
    expect(parseSogiItem({ start: 'data da definire' }, 3)).toEqual({
      ok: false,
      problem: 'Evento n. 3: data di inizio non valida «data da definire».',
    });
    expect(parseSogiItem({ title: 'Senza data' }, 4)).toEqual({
      ok: false,
      problem: 'Evento n. 4: data di inizio mancante.',
    });
    expect(parseSogiItem('testo', 5)).toMatchObject({ ok: false });
    expect(parseSogiItem(null, 6)).toMatchObject({ ok: false });
  });
});

describe('register identities', () => {
  it('ignores case, accents, spacing and the time of day', () => {
    expect(normalizeForKey('  Verifica  SCRITTA!  ')).toBe('verifica scritta');
    expect(normalizeForKey('Attività')).toBe('attivita');
    const moved = parsed({ ...SAMPLE, start: '2026-12-11T20:30', title: ' verifica  Scritta ' });
    expect(moved.baseKey).toBe(parsed(SAMPLE).baseKey);
    expect(moved.contentHash).not.toBe(parsed(SAMPLE).contentHash);
    expect(parsed({ ...SAMPLE, start: '2026-12-12T21:00' }).baseKey).not.toBe(
      parsed(SAMPLE).baseKey,
    );
  });

  it('uses the register id when an item has one', () => {
    const a = parsed({ ...SAMPLE, id: 77 });
    const b = parsed({ ...SAMPLE, id: '77', start: '2026-12-20T18:00', title: 'Altro' });
    expect(a.sourceId).toBe('77');
    expect(a.baseKey).toBe(b.baseKey);
    expect(parsed({ ...SAMPLE, id: '' }).sourceId).toBeNull();
  });

  it('counts exact repeats once and numbers similar events of the same day', () => {
    const late = parsed({ ...SAMPLE, start: '2026-12-11T21:30', end: '2026-12-11T22:30' });
    const early = parsed({ ...SAMPLE, start: '2026-12-11T18:00', end: '2026-12-11T19:00' });
    const { events, duplicates } = assignKeys([late, parsed(SAMPLE), early, parsed(SAMPLE)]);
    expect(duplicates).toBe(1);
    expect(events.map((event) => event.key)).toEqual([
      early.baseKey,
      `${early.baseKey}#2`,
      `${early.baseKey}#3`,
    ]);
    expect(events.map((event) => event.startAt)).toEqual([
      Date.UTC(2026, 11, 11, 17, 0),
      Date.UTC(2026, 11, 11, 20, 0),
      Date.UTC(2026, 11, 11, 20, 30),
    ]);
  });

  it('keeps the first of two items with the same register id', () => {
    const { events, duplicates } = assignKeys([
      parsed({ ...SAMPLE, id: 5 }),
      parsed({ ...SAMPLE, id: 5, title: 'Cambiato' }),
    ]);
    expect(duplicates).toBe(1);
    expect(events).toHaveLength(1);
    expect(events[0]?.title).toBe('Verifica scritta');
  });
});

describe('register answers', () => {
  it('reads JSON with raw line breaks and tabs inside strings', () => {
    const text = '\uFEFF[{"title":"Verifica","description":"\n<p>riga 1\n\triga \\"2\\"</p>\r\n"}]';
    expect(() => JSON.parse(text.slice(1)) as unknown).toThrow();
    expect(parseLenientJson(text)).toEqual([
      { title: 'Verifica', description: '\n<p>riga 1\n\triga "2"</p>\r\n' },
    ]);
    expect(parseLenientJson('{"login" : true, "id" : 4242 }')).toEqual({ login: true, id: 4242 });
  });

  it('still refuses what is not JSON', () => {
    expect(() => parseLenientJson('<!DOCTYPE html><html></html>')).toThrow(SyntaxError);
    expect(() => parseLenientJson('')).toThrow(SyntaxError);
  });

  it('asks the register for Italian midnights with their offset', () => {
    expect(sogiRangeBound('2026-11-30')).toBe('2026-11-30T00:00:00+01:00');
    expect(sogiRangeBound('2027-05-30')).toBe('2027-05-30T00:00:00+02:00');
  });
});
