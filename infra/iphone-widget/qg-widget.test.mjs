import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const code = readFileSync(new URL('qg-widget.js', import.meta.url), 'utf8');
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
  day = 25,
  keychain = { 'qg-curiosita-link': LINK },
  disk = {},
  status = 200,
  answer = screen([FACT, WORD]),
  typed = null,
  choices = [],
} = {}) {
  const result = { widget: null, requests: [], keychain, disk, alerts: [], done: false };
  class FakeStack {
    constructor(texts, links) {
      this.texts = texts;
      this.links = links;
    }
    addText(text) {
      const node = { text };
      this.texts.push(node);
      return node;
    }
    addStack() {
      return new FakeStack(this.texts, this.links);
    }
    set url(url) {
      this.links.push(url);
    }
    addSpacer = nothing;
    setPadding = nothing;
    layoutHorizontally = nothing;
    layoutVertically = nothing;
    centerAlignContent = nothing;
  }
  class FakeWidget extends FakeStack {
    constructor() {
      super([], []);
    }
    async presentLarge() {
      result.widget = this;
    }
  }
  class FakeCanvas {
    drawn = [];
    drawImageInRect(image, rect) {
      this.drawn.push(rect);
    }
    setFillColor = nothing;
    fillRect = nothing;
    getImage() {
      return { size: this.size, drawn: this.drawn };
    }
  }
  const box = (...names) =>
    function Box(...values) {
      names.forEach((name, index) => {
        this[name] = values[index];
      });
    };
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
      if (this.title === 'Link di QG' || this.title === 'Link non valido') {
        return typed.length > 0 ? 0 : -1;
      }
      return choices.shift() ?? -1;
    }
  }
  class FakeDate extends Date {
    constructor(...values) {
      if (values.length > 0) super(...values);
      else super(2026, 11, day, hour, 20);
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
    Font: new Proxy({}, { get: () => (size) => size }),
    Size: box('width', 'height'),
    Point: box('x', 'y'),
    Rect: box('x', 'y', 'width', 'height'),
    LinearGradient: box(),
    DrawContext: FakeCanvas,
    Device: { screenSize: () => ({ width: 440, height: 956 }) },
    Photos: { fromLibrary: async () => ({ size: { width: 1320, height: 2868 } }) },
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
        documentsDirectory: () => '/documents',
        joinPath: (folder, name) => `${folder}/${name}`,
        fileExists: (path) => path in disk,
        readString: (path) => disk[path],
        writeString: (path, text) => {
          disk[path] = text;
        },
        readImage: (path) => disk[path],
        writeImage: (path, image) => {
          disk[path] = image;
        },
        remove: (path) => Reflect.deleteProperty(disk, path),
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
    expect(widget.links).toEqual(['https://qg.test/curiosita']);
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
      'inchoate',
      'appena abbozzato',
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
    const { keychain, alerts, texts } = await run({ keychain: {}, typed, choices: [1] });
    expect(alerts.map(({ title }) => title)).toEqual([
      'Link di QG',
      'Link non valido',
      'Link di QG',
      'Widget di QG',
    ]);
    expect(keychain['qg-curiosita-link']).toBe(LINK);
    expect(texts[0]).toBe('Storia');

    const cancelled = await run({ keychain: {}, typed: [] });
    expect(cancelled.widget).toBeNull();
    expect(cancelled.requests).toEqual([]);
  });

  it('keeps a small copy of the wallpaper and draws the piece behind the widget', async () => {
    // «Sfondo di vetro», the screenshot, white ink.
    const { disk } = await run({ typed: [], choices: [2, 0, 0], answer: { days: [] } });
    expect(disk['/documents/qg-sfondo.png'].size).toEqual({ width: 330, height: 717 });
    expect(disk['/documents/qg-sfondo.txt']).toBe('chiaro');

    const behind = async (family, parameter) =>
      (await run({ disk, family, parameter })).widget.backgroundImage;
    const top = await behind('large', null);
    expect(top.size).toEqual({ width: 287, height: 298 });
    expect(top.drawn[0].y).toBeCloseTo(-74, 0);
    expect((await behind('large', 'basso')).drawn[0].y).toBeCloseTo(-239, 0);
    expect((await behind('small', 'fatto centro destra')).drawn[0].x).toBeLessThan(-150);

    const removed = await run({ disk, typed: [], choices: [4], answer: { days: [] } });
    expect(removed.widget.backgroundImage).toBeUndefined();
  });
});

describe('Calendario widget', () => {
  const event = (title, time, end, color = '#5B8DEF') => ({ title, time, end, color });
  const answer = {
    days: [
      {
        date: '2026-12-25',
        events: [
          event('Finito', '08:00', new Date(2026, 11, 25, 9).toISOString()),
          event('Palestra', '18:00', new Date(2026, 11, 25, 19).toISOString()),
          event('Viaggio', '22:00', new Date(2026, 11, 26, 9).toISOString()),
        ],
      },
      {
        date: '2026-12-26',
        events: [event('Viaggio', null, new Date(2026, 11, 26, 9).toISOString())],
      },
      {
        date: '2026-12-31',
        events: [event('Verifica', null, new Date(2027, 0, 1).toISOString(), null)],
      },
    ],
  };
  const calendar = (options) => run({ answer, hour: 12, parameter: 'calendario', ...options });

  it('shows today and what is still to come, each event once', async () => {
    const { requests, texts, widget } = await calendar({ family: 'medium' });
    expect(requests[0].url).toBe('https://qg.test/api/screen/calendar');
    expect(texts).toEqual([
      'Venerdì',
      '25',
      'Dicembre',
      'Palestra',
      'Oggi 18:00',
      'Viaggio',
      'Oggi 22:00',
      'Verifica',
      'Gio 31',
    ]);
    expect(widget.links).toContain('https://qg.test/calendario?data=2026-12-31');
    expect(widget.refreshAfterDate).toEqual(new Date(2026, 11, 25, 12, 50));
    // The widget is drawn again as soon as an event ends.
    const early = await calendar({ family: 'small', hour: 8 });
    expect(early.widget.refreshAfterDate).toEqual(new Date(2026, 11, 25, 8, 50));
    expect(early.texts).toContain('Finito');
  });

  it('draws the whole month from Monday', async () => {
    const { texts } = await calendar({ family: 'large' });
    expect(texts.slice(0, 2)).toEqual(['Dicembre', '2026']);
    const numbers = texts.slice(9, 9 + 35).map(Number);
    expect(numbers.slice(0, 3)).toEqual([30, 1, 2]);
    expect(numbers.slice(-4)).toEqual([31, 1, 2, 3]);
    expect(texts[9 + 35]).toBe('Palestra');
  });

  it('fits the Lock Screen and says what is missing', async () => {
    expect((await calendar({ family: 'accessoryInline' })).texts).toEqual(['Oggi 18:00 Palestra']);
    expect((await calendar({ family: 'accessoryRectangular', day: 31 })).texts).toEqual([
      'Oggi',
      'Verifica',
    ]);
    expect((await calendar({ family: 'small', answer: { days: [] } })).texts.at(-1)).toMatch(
      /Nessun impegno/,
    );
    expect((await calendar({ answer: { days: null } })).texts).toEqual([
      'Accendi «Impegni» nel profilo del widget.',
    ]);
  });
});
