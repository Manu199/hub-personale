// QG · Curiosità — widget for the iPhone's Home and Lock Screen, to paste into the Scriptable app.
// Guide: docs/installazione/widget-iphone.md
//
// Run it once inside Scriptable and paste a QG screen link: it is kept in the iPhone's keychain,
// never in this file. In the widget's «Parameter»: nothing (fact and words take turns), «fatto» or
// «parole».

const KEY = 'qg-curiosita-link';
const WORD_LABELS = ['Inglese', 'Spagnolo', 'Italiano', 'Punjabi'];

// QG's own colours (brand/code/qg-theme.css): light, dark.
const color = (light, dark) => Color.dynamic(new Color(light), new Color(dark));
const SURFACE = color('#FFFFFF', '#101212');
const TEXT = color('#0E2A2E', '#EDF1F0');
const MUTED = color('#4A6266', '#A3ACAA');
const ACCENT = color('#1F6F78', '#7FC6C0');

/** `https://…/schermo#secret` → address and secret; null for anything else. */
function parseLink(link) {
  const match = /^(https:\/\/[^/\s#]+)\/schermo#(\S+)$/.exec((link ?? '').trim());
  return match ? { origin: match[1], secret: match[2] } : null;
}

async function askForLink() {
  const saved = Keychain.contains(KEY);
  const alert = new Alert();
  alert.title = 'Link di QG';
  alert.message = 'In QG: Impostazioni → Home → il profilo del widget → Crea il link.';
  alert.addSecureTextField('https://…/schermo#…');
  alert.addAction('Salva');
  if (saved) alert.addAction('Tieni quello di prima');
  alert.addCancelAction('Annulla');
  const choice = await alert.presentAlert();
  if (choice === 1) return true;
  if (choice !== 0) return false;
  const link = alert.textFieldValue(0).trim();
  if (parseLink(link)) {
    Keychain.set(KEY, link);
    return true;
  }
  const wrong = new Alert();
  wrong.title = 'Link non valido';
  wrong.message = 'Copialo per intero: comincia con https:// e contiene /schermo#';
  wrong.addAction('Riprova');
  await wrong.presentAlert();
  return askForLink();
}

const files = FileManager.local();
const COPY = files.joinPath(files.cacheDirectory(), 'qg-curiosita.json');

/** Today's lines, or the last ones read when QG does not answer. */
async function readLines({ origin, secret }) {
  const request = new Request(`${origin}/api/screen`);
  request.headers = { Authorization: `Bearer ${secret}` };
  request.timeoutInterval = 15;
  try {
    const screen = await request.loadJSON();
    if (request.response.statusCode === 404) return { problem: 'Il link non vale più.' };
    const card = screen.cards.find(({ id }) => id === 'curiosities');
    if (!card) return { problem: 'Accendi «Curiosità» nel profilo del widget.' };
    files.writeString(COPY, JSON.stringify(card.lines));
    return { lines: card.lines };
  } catch {
    if (files.fileExists(COPY)) return { lines: JSON.parse(files.readString(COPY)) };
    return { problem: 'QG non risponde.' };
  }
}

/** A word's line reads «word: meaning»; a fact's line is only its title. */
function toItem({ label, text, detail }) {
  const at = text.indexOf(': ');
  if (!WORD_LABELS.includes(label) || at < 0) {
    return { word: false, label, title: text, detail };
  }
  return { word: true, label, title: text.slice(0, at), meaning: text.slice(at + 2), detail };
}

function choose(items, parameter) {
  const wanted = (parameter ?? '').trim().toLowerCase();
  if (wanted === 'fatto') return items.filter((item) => !item.word);
  if (wanted === 'parole') return items.filter((item) => item.word);
  return items;
}

function write(widget, text, font, textColor, lines) {
  const node = widget.addText(text);
  node.font = font;
  node.textColor = textColor;
  node.lineLimit = lines;
  node.minimumScaleFactor = 0.8;
}

function addItem(widget, item, family) {
  const small = family === 'small';
  write(widget, item.label, Font.semiboldSystemFont(12), ACCENT, 1);
  widget.addSpacer(4);
  write(widget, item.title, Font.semiboldSystemFont(small ? 17 : 16), TEXT, small ? 4 : 2);
  if (item.word) {
    widget.addSpacer(3);
    write(widget, item.meaning, Font.systemFont(14), TEXT, small ? 3 : 2);
  }
  if (!small && item.detail) {
    widget.addSpacer(4);
    write(widget, item.detail, Font.systemFont(13), MUTED, item.word ? 2 : 5);
  }
}

function addList(widget, items) {
  items.forEach((item, index) => {
    if (index > 0) widget.addSpacer(6);
    if (!item.word) {
      addItem(widget, item, 'large');
      return;
    }
    write(widget, item.label, Font.semiboldSystemFont(11), ACCENT, 1);
    write(widget, `${item.title}: ${item.meaning}`, Font.systemFont(13), TEXT, 2);
  });
}

function buildWidget({ lines, problem }, family, parameter, now) {
  const widget = new ListWidget();
  const nextHour = new Date(now);
  nextHour.setHours(now.getHours() + 1, 0, 0, 0);
  widget.refreshAfterDate = nextHour;

  const items = problem ? [] : choose(lines.map(toItem), parameter);
  // One at a time, a different one every hour.
  const item = items[now.getHours() % items.length];
  const message = problem ?? 'Niente da mostrare: scegli fatto e lingue in QG.';

  if (family === 'accessoryInline') {
    const short = item && (item.word ? `${item.title}: ${item.meaning}` : item.title);
    widget.addText(short ?? message);
    return widget;
  }
  if (family.startsWith('accessory')) {
    write(widget, item?.title ?? message, Font.semiboldSystemFont(13), Color.white(), 2);
    if (item) {
      write(widget, item.meaning ?? item.label, Font.systemFont(12), Color.white(), 2);
    }
    return widget;
  }

  widget.backgroundColor = SURFACE;
  widget.setPadding(14, 16, 14, 16);
  if (!item) write(widget, message, Font.systemFont(14), MUTED, 5);
  else if (family === 'large' || family === 'extraLarge') addList(widget, items);
  else addItem(widget, item, family);
  widget.addSpacer();
  return widget;
}

async function main() {
  if (!config.runsInWidget && !(await askForLink())) return;
  const link = parseLink(Keychain.contains(KEY) ? Keychain.get(KEY) : null);
  const content = link
    ? await readLines(link)
    : { problem: 'Apri Scriptable e avvia questo script per dargli il link.' };
  const family = config.widgetFamily ?? 'medium';
  const widget = buildWidget(content, family, args.widgetParameter, new Date());
  if (link) widget.url = `${link.origin}/curiosita`;
  if (config.runsInWidget) Script.setWidget(widget);
  else await widget.presentMedium();
}

await main();
Script.complete();
