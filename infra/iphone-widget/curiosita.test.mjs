import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const code = readFileSync(new URL('curiosita.js', import.meta.url), 'utf8');
const nothing = () => undefined;
const LINK = 'https://qg.test/schermo#segreto';
const FACT = { label: 'Storia', text: 'Un fatto: breve', detail: 'La spiegazione del fatto.' };
const WORD = { label: 'Inglese', text: 'inchoate: appena abbozzato', detail: 'Still inchoate.' };
const screen = (lines) => ({ weather: null, cards: [{ id: 'curiosities', lines }] });

/** Runs the script with stand-ins for Scriptable's globals; `answer` is what QG replies. */
async function run({
  family = 'medium',
  parameter = null,
  hour = 8,
  keychain = { 'qg-curiosita-link': LINK },
  disk = {},
  status = 200,
  answer = screen([FACT, WORD]),
  typed = null,
} = {}) {
  const result = { widget: null, requests: [], keychain, disk, alerts: [], done: false };
  class FakeWidget {
    texts = [];
    addText(text) {
      const node = { text };
      this.texts.push(node);
      return node;
    }
    addSpacer = nothing;
    setPadding = nothing;
    async presentMedium() {
      result.widget = this;
    }
  }
  class FakeRequest {
    constructor(url) {
      this.url = url;
      result.requests.push(this);
    }
    async loadJSON() {
      if (answer === null) throw new Error('offline');
      this.response = { statusCode: status };
      return answer;
    }
  }
  class FakeAlert {
    constructor() {
      result.alerts.push(this);
    }
    addSecureTextField = nothing;
    addAction = nothing;
    addCancelAction = nothing;
    textFieldValue() {
      return typed.shift();
    }
    async presentAlert() {
      return typed.length > 0 ? 0 : -1;
    }
  }
  class FakeDate extends Date {
    constructor(...values) {
      if (values.length > 0) super(...values);
      else super(2026, 11, 25, hour, 20);
    }
  }
  const FakeColor = Object.assign(
    function FakeColor() {
      return undefined;
    },
    { dynamic: nothing, white: nothing },
  );
  const globals = {
    Date: FakeDate,
    Color: FakeColor,
    Font: { systemFont: (size) => size, semiboldSystemFont: (size) => size },
    ListWidget: FakeWidget,
    Request: FakeRequest,
    Alert: FakeAlert,
    Keychain: {
      contains: (key) => key in keychain,
      get: (key) => keychain[key],
      set: (key, value) => {
        keychain[key] = value;
      },
    },
    FileManager: {
      local: () => ({
        cacheDirectory: () => '/cache',
        joinPath: (folder, name) => `${folder}/${name}`,
        fileExists: (path) => path in disk,
        readString: (path) => disk[path],
        writeString: (path, text) => {
          disk[path] = text;
        },
      }),
    },
    Script: {
      setWidget: (widget) => {
        result.widget = widget;
      },
      complete: () => {
        result.done = true;
      },
    },
    config: { runsInWidget: typed === null, widgetFamily: typed === null ? family : undefined },
    args: { widgetParameter: parameter },
  };
  const AsyncFunction = (async () => undefined).constructor;
  await new AsyncFunction(...Object.keys(globals), code)(...Object.values(globals));
  expect(result.done).toBe(true);
  return { ...result, texts: result.widget?.texts.map(({ text }) => text) };
}

describe('Curiosità widget', () => {
  it('asks QG with the secret in the header and shows the fact with its explanation', async () => {
    const { requests, texts, widget } = await run();
    expect(requests[0].url).toBe('https://qg.test/api/screen');
    expect(requests[0].headers).toEqual({ Authorization: 'Bearer segreto' });
    expect(texts).toEqual(['Storia', 'Un fatto: breve', 'La spiegazione del fatto.']);
    expect(widget.url).toBe('https://qg.test/curiosita');
    expect(widget.refreshAfterDate.getHours()).toBe(9);
  });

  it('changes every hour, or stays on what the parameter asks', async () => {
    const word = ['Inglese', 'inchoate', 'appena abbozzato', 'Still inchoate.'];
    expect((await run({ hour: 9 })).texts).toEqual(word);
    expect((await run({ hour: 8, parameter: ' Parole ' })).texts).toEqual(word);
    expect((await run({ hour: 9, parameter: 'fatto' })).texts[0]).toBe('Storia');
    expect((await run({ parameter: 'parole', answer: screen([FACT]) })).texts[0]).toMatch(/Niente/);
  });

  it('fits every size', async () => {
    expect((await run({ family: 'small' })).texts).toEqual(['Storia', 'Un fatto: breve']);
    expect((await run({ family: 'large' })).texts).toEqual([
      'Storia',
      'Un fatto: breve',
      'La spiegazione del fatto.',
      'Inglese',
      'inchoate: appena abbozzato',
    ]);
    expect((await run({ family: 'accessoryRectangular', hour: 9 })).texts).toEqual([
      'inchoate',
      'appena abbozzato',
    ]);
    expect((await run({ family: 'accessoryInline' })).texts).toEqual(['Un fatto: breve']);
  });

  it('keeps the last content when QG does not answer, and explains the other problems', async () => {
    const { disk } = await run();
    expect((await run({ disk, answer: null })).texts[0]).toBe('Storia');
    expect((await run({ answer: null })).texts).toEqual(['QG non risponde.']);
    const revoked = await run({ disk, status: 404, answer: { error: {} } });
    expect(revoked.texts).toEqual(['Il link non vale più.']);
    expect((await run({ answer: { cards: [] } })).texts[0]).toMatch(/Accendi/);
    expect((await run({ keychain: {} })).texts[0]).toMatch(/Apri Scriptable/);
  });

  it('saves only a whole https link, then shows a preview', async () => {
    const typed = ['http://qg.test/schermo#segreto', LINK];
    const { keychain, alerts, texts } = await run({ keychain: {}, typed });
    expect(alerts.map(({ title }) => title)).toEqual([
      'Link di QG',
      'Link non valido',
      'Link di QG',
    ]);
    expect(keychain['qg-curiosita-link']).toBe(LINK);
    expect(texts[0]).toBe('Storia');

    const cancelled = await run({ keychain: {}, typed: [] });
    expect(cancelled.widget).toBeNull();
    expect(cancelled.requests).toEqual([]);
  });
});
