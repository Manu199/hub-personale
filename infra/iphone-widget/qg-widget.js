// QG · Widget — «Calendario» and «Curiosità» in clear glass for the iPhone's Home and Lock Screen,
// to paste into the Scriptable app. Guide: docs/installazione/widget-iphone.md
//
// Run it once inside Scriptable: it asks for a QG screen link (kept in the iPhone's keychain, never
// in this file) and, if wanted, for a screenshot of an empty Home page: the widget draws the piece
// of wallpaper behind it, so it looks like glass. In the widget's «Parameter», in any order:
// «calendario», «fatto» or «parole» (nothing: fact and words take turns), and where the widget is:
// «centro» or «basso», «destra» (nothing: at the top, on the left).

const KEY = 'qg-curiosita-link';
const WORD_LABELS = ['Inglese', 'Spagnolo', 'Italiano', 'Punjabi'];
const files = FileManager.local();
const WALLPAPER = files.joinPath(files.documentsDirectory(), 'qg-sfondo.png');
const INK = files.joinPath(files.documentsDirectory(), 'qg-sfondo.txt');

// --- Clear Glass (apps/web/src/glass.css) --------------------------------------------------------

const LIGHT = {
  text: ['#10201F', 1],
  muted: ['#2E3F3D', 1],
  accent: ['#0F5259', 1],
  onAccent: ['#FFFFFF', 1],
  film: ['#F4F8F5', 0.5],
  panel: ['#FFFFFF', 0.4],
  edge: ['#FFFFFF', 0.75],
  room: ['#D3E0C6', '#E9EEE9', '#CBDCEA'],
};
const DARK = {
  text: ['#FFFFFF', 1],
  muted: ['#E0E1DC', 1],
  accent: ['#A5E3DC', 1],
  onAccent: ['#10201F', 1],
  film: ['#1C1C19', 0.4],
  panel: ['#FFFFFF', 0.1],
  edge: ['#FFFFFF', 0.24],
  room: ['#35451F', '#2B2A27', '#3C2D21'],
};

/** Over the wallpaper the owner says which ink reads well; without it, the iPhone's theme does. */
function glassColors() {
  const ink = files.fileExists(WALLPAPER) ? files.readString(INK) : null;
  const pick = (name) => {
    const light = new Color(...LIGHT[name]);
    const dark = new Color(...DARK[name]);
    if (ink) return ink === 'scuro' ? light : dark;
    return Color.dynamic(light, dark);
  };
  const names = ['text', 'muted', 'accent', 'onAccent', 'film', 'panel', 'edge'];
  return Object.fromEntries(names.map((name) => [name, pick(name)]));
}

// Where widgets are on the Home Screen, as parts of the screen: one row of icons is ROW high.
const LEFT = 0.065;
const TOP = 0.1035;
const ROW = 0.1146;
const SIZES = { small: [0.41, 0.188], medium: [0.87, 0.188], large: [0.87, 0.416] };

/** The piece of wallpaper behind the widget, under a thin film. */
function wallpaperBehind(family, words, colors) {
  const wallpaper = files.readImage(WALLPAPER);
  const { width, height } = wallpaper.size;
  const [w, h] = SIZES[family];
  const large = family === 'large';
  const row = words.includes('basso')
    ? large
      ? 2
      : 4
    : words.includes('centro')
      ? large
        ? 1
        : 2
      : 0;
  const x = family === 'small' && words.includes('destra') ? LEFT + 0.87 - w : LEFT;
  const canvas = new DrawContext();
  canvas.respectScreenScale = false;
  canvas.opaque = true;
  canvas.size = new Size(Math.round(w * width), Math.round(h * height));
  canvas.drawImageInRect(
    wallpaper,
    new Rect(-x * width, -(TOP + row * ROW) * height, width, height),
  );
  canvas.setFillColor(colors.film);
  canvas.fillRect(new Rect(0, 0, canvas.size.width, canvas.size.height));
  return canvas.getImage();
}

function drawGlass(widget, family, words, colors) {
  if (files.fileExists(WALLPAPER) && SIZES[family]) {
    widget.backgroundImage = wallpaperBehind(family, words, colors);
    return;
  }
  const gradient = new LinearGradient();
  gradient.colors = LIGHT.room.map((light, i) =>
    Color.dynamic(new Color(light), new Color(DARK.room[i])),
  );
  gradient.locations = [0, 0.5, 1];
  gradient.startPoint = new Point(0, 0);
  gradient.endPoint = new Point(1, 1);
  widget.backgroundGradient = gradient;
}

// --- Pieces --------------------------------------------------------------------------------------

function write(parent, text, font, color, lines = 1) {
  const node = parent.addText(text);
  node.font = font;
  node.textColor = color;
  node.lineLimit = lines;
  node.minimumScaleFactor = 0.8;
  return node;
}

function row(parent, spacing = 0) {
  const stack = parent.addStack();
  stack.layoutHorizontally();
  stack.centerAlignContent();
  stack.spacing = spacing;
  return stack;
}

function column(parent, spacing = 0) {
  const stack = parent.addStack();
  stack.layoutVertically();
  stack.spacing = spacing;
  return stack;
}

/** As wide as its lines ask: side by side, panels share the space equally. */
function panel(parent, colors, width = 0) {
  const stack = column(parent);
  if (width > 0) stack.size = new Size(width, 0);
  stack.setPadding(10, 12, 10, 12);
  stack.cornerRadius = 16;
  stack.backgroundColor = colors.panel;
  stack.borderColor = colors.edge;
  stack.borderWidth = 0.7;
  return stack;
}

/** Text on the left of its stack: the spacer makes the stack as wide as it can be. */
function line(parent, text, font, color, lines = 1) {
  const stack = row(parent);
  write(stack, text, font, color, lines);
  stack.addSpacer();
}

function block(parent, width, height, color, radius) {
  const stack = parent.addStack();
  stack.size = new Size(width, height);
  stack.backgroundColor = color;
  stack.cornerRadius = radius;
  return stack;
}

const PADDING = 14;
const GAP = 8;

// --- What QG says --------------------------------------------------------------------------------

/** `https://…/schermo#secret` → address and secret; null for anything else. */
function parseLink(link) {
  const match = /^(https:\/\/[^/\s#]+)\/schermo#(\S+)$/.exec((link ?? '').trim());
  return match ? { origin: match[1], secret: match[2] } : null;
}

/** What `pick` finds in the answer, or the last one read when QG does not answer. */
async function read({ origin, secret }, path, copyName, pick, missing) {
  const copy = files.joinPath(files.cacheDirectory(), copyName);
  const request = new Request(`${origin}${path}`);
  request.headers = { Authorization: `Bearer ${secret}` };
  request.timeoutInterval = 15;
  try {
    const answer = await request.loadJSON();
    const { statusCode } = request.response;
    if (statusCode === 404) return { problem: 'Il link non vale più.' };
    if (statusCode !== 200) throw new Error(String(statusCode));
    const found = pick(answer);
    if (!found) return { problem: missing };
    files.writeString(copy, JSON.stringify(found));
    return { found };
  } catch {
    if (files.fileExists(copy)) return { found: JSON.parse(files.readString(copy)) };
    return { problem: 'QG non risponde.' };
  }
}

const readCuriosities = (link) =>
  read(
    link,
    '/api/screen',
    'qg-curiosita.json',
    (screen) => screen.cards.find(({ id }) => id === 'curiosities')?.lines,
    'Accendi «Curiosità» nel profilo del widget.',
  );
const readCalendar = (link) =>
  read(
    link,
    '/api/screen/calendar',
    'qg-calendario.json',
    (calendar) => calendar.days,
    'Accendi «Impegni» nel profilo del widget.',
  );

// --- Curiosità -----------------------------------------------------------------------------------

/** A word's line reads «word: meaning»; a fact's line is only its title. */
function toItem({ label, text, detail }) {
  const at = text.indexOf(': ');
  if (!WORD_LABELS.includes(label) || at < 0) {
    return { word: false, label, title: text, detail };
  }
  return { word: true, label, title: text.slice(0, at), meaning: text.slice(at + 2), detail };
}

function choose(items, words) {
  if (words.includes('fatto')) return items.filter((item) => !item.word);
  if (words.includes('parole')) return items.filter((item) => item.word);
  return items;
}

function addItem(parent, item, family, colors) {
  const small = family === 'small';
  line(parent, item.label, Font.semiboldSystemFont(12), colors.accent);
  parent.addSpacer(4);
  line(parent, item.title, Font.boldRoundedSystemFont(small ? 18 : 17), colors.text, small ? 4 : 2);
  if (item.word) {
    parent.addSpacer(2);
    line(parent, item.meaning, Font.mediumSystemFont(14), colors.text, small ? 3 : 2);
  }
  if (!small && item.detail) {
    parent.addSpacer(4);
    line(parent, item.detail, Font.systemFont(13), colors.muted, item.word ? 2 : 4);
  }
}

/** The fact on top, the words in tiles two by two: together they fill the whole widget. */
function addEverything(widget, items, colors) {
  const facts = items.filter((item) => !item.word);
  const words = items.filter((item) => item.word);
  for (const fact of facts) {
    const card = panel(widget, colors);
    card.addSpacer();
    addItem(card, fact, 'large', colors);
    card.addSpacer();
  }
  for (let i = 0; i < words.length; i += 2) {
    if (i > 0 || facts.length > 0) widget.addSpacer(GAP);
    const tiles = row(widget, GAP);
    for (const { label, title, meaning } of words.slice(i, i + 2)) {
      const tile = panel(tiles, colors);
      tile.addSpacer();
      line(tile, label, Font.semiboldSystemFont(11), colors.accent);
      tile.addSpacer(2);
      line(tile, title, Font.boldRoundedSystemFont(16), colors.text, 2);
      tile.addSpacer(1);
      line(tile, meaning, Font.systemFont(13), colors.text, 2);
      tile.addSpacer();
    }
  }
}

function buildCuriosities(widget, lines, { family, words, now, colors }) {
  const nextHour = new Date(now);
  nextHour.setHours(now.getHours() + 1, 0, 0, 0);
  widget.refreshAfterDate = nextHour;

  const items = choose(lines.map(toItem), words);
  // One at a time, a different one every hour.
  const item = items[now.getHours() % items.length];
  if (!item) return 'Niente da mostrare: scegli fatto e lingue in QG.';

  if (family === 'accessoryInline') {
    widget.addText(item.word ? `${item.title}: ${item.meaning}` : item.title);
  } else if (family.startsWith('accessory')) {
    write(widget, item.title, Font.semiboldSystemFont(13), Color.white(), 2);
    write(widget, item.meaning ?? item.label, Font.systemFont(12), Color.white(), 2);
  } else if (SIZES[family] && family !== 'large') {
    widget.addSpacer();
    addItem(widget, item, family, colors);
    widget.addSpacer();
  } else {
    addEverything(widget, items, colors);
  }
  return null;
}

// --- Calendario ----------------------------------------------------------------------------------

const WEEKDAYS = ['Domenica', 'Lunedì', 'Martedì', 'Mercoledì', 'Giovedì', 'Venerdì', 'Sabato'];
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
/** The school register has no colour of its own. */
const SCHOOL = '#E0A030';

const two = (number) => String(number).padStart(2, '0');
const keyOf = (date) => `${date.getFullYear()}-${two(date.getMonth() + 1)}-${two(date.getDate())}`;
const dayAfter = (date, days) =>
  new Date(date.getFullYear(), date.getMonth(), date.getDate() + days);

/** What is still to come, the nearest first; an event of several days only once. */
function upcoming(days, now) {
  const today = keyOf(now);
  const tomorrow = keyOf(dayAfter(now, 1));
  const seen = new Set();
  const list = [];
  for (const { date, events } of days) {
    if (date < today) continue;
    const day = new Date(`${date}T12:00:00`);
    const name =
      date === today
        ? 'Oggi'
        : date === tomorrow
          ? 'Domani'
          : `${WEEKDAYS[day.getDay()].slice(0, 3)} ${day.getDate()}`;
    for (const event of events) {
      const id = `${event.title}|${event.end}`;
      if (Date.parse(event.end) <= now.getTime() || seen.has(id)) continue;
      seen.add(id);
      list.push({ ...event, date, when: event.time ? `${name} ${event.time}` : name });
    }
  }
  return list;
}

function addEvent(parent, event, origin, colors) {
  const item = row(parent, 8);
  item.url = `${origin}/calendario?data=${event.date}`;
  block(item, 4, 26, new Color(event.color ?? SCHOOL), 2);
  const texts = column(item);
  line(texts, event.title, Font.semiboldSystemFont(13), colors.text);
  line(texts, event.when, Font.systemFont(11), colors.muted);
}

/** How many events of 35 points fit in this height, the empty space around them included. */
const thatFit = (height) => Math.max(1, Math.floor((height - 10) / 35));

function addEvents(parent, events, max, origin, colors) {
  if (events.length === 0) {
    line(parent, 'Nessun impegno in vista.', Font.systemFont(13), colors.muted, 2);
    return;
  }
  events.slice(0, max).forEach((event, index) => {
    if (index > 0) parent.addSpacer(6);
    addEvent(parent, event, origin, colors);
  });
}

function addDay(week, date, { days, now, colors }) {
  const today = keyOf(date) === keyOf(now);
  const inMonth = date.getMonth() === now.getMonth();
  const cell = column(week);
  cell.size = new Size(30, 29);
  const number = row(cell);
  number.size = new Size(30, 23);
  const circle = row(number);
  circle.size = new Size(23, 23);
  circle.cornerRadius = 11.5;
  if (today) circle.backgroundColor = colors.accent;
  const text = write(
    circle,
    String(date.getDate()),
    today ? Font.boldRoundedSystemFont(14) : Font.mediumRoundedSystemFont(14),
    today ? colors.onAccent : colors.text,
  );
  if (!inMonth) text.textOpacity = 0.45;

  const events = days.find((day) => day.date === keyOf(date))?.events ?? [];
  const dots = row(cell, 2);
  dots.size = new Size(30, 6);
  for (const color of [...new Set(events.map((event) => event.color ?? SCHOOL))].slice(0, 3)) {
    block(dots, 5, 5, new Color(color, inMonth ? 1 : 0.45), 2.5);
  }
}

/** Returns how many weeks it drew. */
function addMonth(parent, context) {
  const { now, colors } = context;
  const first = new Date(now.getFullYear(), now.getMonth(), 1);
  const monday = dayAfter(first, -((first.getDay() + 6) % 7));
  const names = row(parent);
  ['L', 'M', 'M', 'G', 'V', 'S', 'D'].forEach((name, index) => {
    if (index > 0) names.addSpacer();
    const cell = row(names);
    cell.size = new Size(30, 16);
    write(cell, name, Font.semiboldSystemFont(11), colors.muted);
  });
  let weeks = 0;
  for (let start = monday; start <= now || start.getMonth() === now.getMonth();) {
    parent.addSpacer(2);
    const week = row(parent);
    for (let index = 0; index < 7; index += 1) {
      if (index > 0) week.addSpacer();
      addDay(week, dayAfter(start, index), context);
    }
    start = dayAfter(start, 7);
    weeks += 1;
  }
  return weeks;
}

function addToday(parent, now, colors) {
  line(parent, WEEKDAYS[now.getDay()], Font.semiboldSystemFont(13), colors.accent);
  line(parent, String(now.getDate()), Font.boldRoundedSystemFont(40), colors.text);
}

function buildCalendar(widget, days, context) {
  const { family, now, colors, origin } = context;
  const events = upcoming(days, now);
  const [next] = events;
  const screenWidth = Device.screenSize().width;
  // At the latest in half an hour, or as soon as something ends or the day changes.
  widget.refreshAfterDate = new Date(
    Math.min(
      now.getTime() + 30 * 60_000,
      dayAfter(now, 1).getTime(),
      ...events.map(({ end }) => Date.parse(end)),
    ),
  );

  if (family.startsWith('accessory')) {
    if (!next) return 'Nessun impegno in vista.';
    if (family === 'accessoryInline') {
      widget.addText(`${next.when} ${next.title}`);
      return null;
    }
    write(widget, next.when, Font.systemFont(12), Color.white());
    write(widget, next.title, Font.semiboldSystemFont(13), Color.white(), 2);
    return null;
  }
  if (family === 'small') {
    addToday(widget, now, colors);
    widget.addSpacer();
    addEvents(widget, events, thatFit(screenWidth * 0.4 - PADDING * 2 - 64), origin, colors);
    return null;
  }
  if (family === 'medium') {
    const halves = row(widget, 12);
    const day = panel(halves, colors, 104);
    day.addSpacer();
    addToday(day, now, colors);
    line(day, MONTHS[now.getMonth()], Font.mediumSystemFont(13), colors.muted);
    day.addSpacer();
    const list = column(halves);
    list.addSpacer();
    addEvents(list, events, thatFit(screenWidth * 0.4 - PADDING * 2), origin, colors);
    list.addSpacer();
    return null;
  }

  const title = row(widget);
  title.setPadding(0, 6, 0, 6);
  write(title, MONTHS[now.getMonth()], Font.boldRoundedSystemFont(20), colors.text);
  title.addSpacer();
  write(title, String(now.getFullYear()), Font.mediumRoundedSystemFont(15), colors.muted);
  widget.addSpacer(6);
  const month = panel(widget, colors);
  month.setPadding(7, 8, 5, 8);
  const weeks = addMonth(month, { ...context, days });
  widget.addSpacer(GAP);
  const list = panel(widget, colors);
  list.addSpacer();
  const room = screenWidth * 0.885 - PADDING * 2 - 66 - weeks * 31;
  addEvents(list, events, thatFit(room - 20), origin, colors);
  list.addSpacer();
  return null;
}

// --- Widget --------------------------------------------------------------------------------------

async function createWidget(family, parameter, now) {
  const words = (parameter ?? '').toLowerCase().split(/[\s,]+/);
  const calendar = words.includes('calendario');
  const link = parseLink(Keychain.contains(KEY) ? Keychain.get(KEY) : null);
  const { found, problem } = link
    ? await (calendar ? readCalendar : readCuriosities)(link)
    : { problem: 'Apri Scriptable e avvia questo script per dargli il link.' };

  const widget = new ListWidget();
  const colors = glassColors();
  const onLockScreen = family.startsWith('accessory');
  if (!onLockScreen) {
    drawGlass(widget, family, words, colors);
    widget.setPadding(PADDING, PADDING, PADDING, PADDING);
  }
  if (link) widget.url = `${link.origin}${calendar ? '/calendario' : '/curiosita'}`;

  const context = { family, words, now, colors, origin: link?.origin };
  const message = found
    ? (calendar ? buildCalendar : buildCuriosities)(widget, found, context)
    : problem;
  if (message) {
    write(widget, message, Font.systemFont(14), onLockScreen ? Color.white() : colors.text, 5);
  }
  return widget;
}

// --- Inside the app ------------------------------------------------------------------------------

/** Returns the position of the choice, -1 when cancelled. */
function ask(title, message, actions) {
  const alert = new Alert();
  alert.title = title;
  alert.message = message;
  for (const action of actions) alert.addAction(action);
  alert.addCancelAction('Annulla');
  return alert.presentAlert();
}

async function askForLink() {
  const alert = new Alert();
  alert.title = 'Link di QG';
  alert.message = 'In QG: Impostazioni → Home → il profilo del widget → Crea il link.';
  alert.addSecureTextField('https://…/schermo#…');
  alert.addAction('Salva');
  alert.addCancelAction('Annulla');
  if ((await alert.presentAlert()) !== 0) return false;
  const link = alert.textFieldValue(0).trim();
  if (parseLink(link)) {
    Keychain.set(KEY, link);
    return true;
  }
  const again = await ask(
    'Link non valido',
    'Copialo per intero: comincia con https:// e contiene /schermo#',
    ['Riprova'],
  );
  return again === 0 && askForLink();
}

/** A widget has little memory: the screenshot is kept small, which also puts it out of focus. */
function shrink(image) {
  return [60, 120, 330].reduce((from, width) => {
    const canvas = new DrawContext();
    canvas.respectScreenScale = false;
    canvas.opaque = true;
    canvas.size = new Size(width, Math.round((width * image.size.height) / image.size.width));
    canvas.drawImageInRect(from, new Rect(0, 0, canvas.size.width, canvas.size.height));
    return canvas.getImage();
  }, image);
}

async function askForWallpaper() {
  const ready = await ask(
    'Sfondo di vetro',
    'Tieni premuto sulla schermata Home, scorri fino all’ultima pagina, quella vuota, e fai uno screenshot. Poi torna qui e sceglilo.',
    ['Scegli lo screenshot'],
  );
  if (ready !== 0) return;
  const image = await Photos.fromLibrary().catch(() => null);
  if (!image) return;
  const ink = await ask('Colore del testo', 'Quale si legge meglio sul tuo sfondo?', [
    'Bianco (sfondo scuro)',
    'Nero (sfondo chiaro)',
  ]);
  if (ink < 0) return;
  files.writeImage(WALLPAPER, shrink(image));
  files.writeString(INK, ink === 0 ? 'chiaro' : 'scuro');
}

async function runInApp() {
  if (!Keychain.contains(KEY) && !(await askForLink())) return;
  const hasWallpaper = files.fileExists(WALLPAPER);
  const choice = await ask('Widget di QG', 'Che cosa vuoi fare?', [
    'Vedi il calendario',
    'Vedi le curiosità',
    hasWallpaper ? 'Cambia lo sfondo' : 'Sfondo di vetro',
    'Cambia il link',
    ...(hasWallpaper ? ['Togli lo sfondo'] : []),
  ]);
  if (choice < 0) return;
  if (choice === 2) await askForWallpaper();
  if (choice === 3 && !(await askForLink())) return;
  if (choice === 4) files.remove(WALLPAPER);
  const parameter = choice === 1 ? 'curiosita' : 'calendario';
  await (await createWidget('large', parameter, new Date())).presentLarge();
}

if (config.runsInWidget) {
  Script.setWidget(
    await createWidget(config.widgetFamily ?? 'medium', args.widgetParameter, new Date()),
  );
} else {
  await runInApp();
}
Script.complete();
