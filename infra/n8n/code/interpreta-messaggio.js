// n8n Code node «Interpreta messaggio» (mode: Run Once for Each Item).
// Turns the Telegram text into the row to write, the sick/holiday days to mark, or into a reply
// (help, format errors).
// Plain JS body of a Code node: `$input` and `$now` come from n8n; tests inject them.

// One Google Sheets document per year (cell D1 holds the year), from DOCUMENTI_ORE in .env:
// "2026=<id>,2027=<id>".
const DOCUMENTI = Object.fromEntries(
  '__DOCUMENTI__'.split(',').map((voce) => voce.trim().split('=')),
);
const MESI = [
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
const GIORNI = ['Dom', 'Lun', 'Mar', 'Mer', 'Gio', 'Ven', 'Sab'];
const TURNO = { inizio: { ore: 6, minuti: 0 }, fine: { ore: 14, minuti: 0 } };
const AIUTO = [
  'Scrivimi così:',
  '• ok → oggi 6:00–14:00',
  '• 9 → oggi 6:00–9:00',
  '• 6,14 oppure 6 14 → oggi 6:00–14:00',
  '• 6:30,14:30 → con i minuti',
  '• 7,15 03/04 → il 3 aprile',
  '• ieri ok → ieri 6:00–14:00',
  '• M → oggi malattia; M 7/12 oppure M 7,12 → il 7 dicembre',
  "• M 7,12 11,12 → malattia dal 7 all'11 dicembre",
  '• F … → uguale, ma ferie (8 h al giorno, scalate dalle ferie)',
  'Sabati, domeniche e festivi non vengono segnati.',
  'Se riscrivi lo stesso giorno, gli orari (o M/F) vengono sostituiti.',
].join('\n');

const message = $input.item.json.message ?? {};
const chatId = message.chat?.id;
const testo = String(message.text ?? '')
  .trim()
  .toLowerCase()
  .replace(/\s+/g, ' ');

function rispondi(risposta) {
  return { json: { azione: 'rispondi', chatId, testo: risposta } };
}

/** Today's date in Rome, whatever the server timezone is. */
function oggiARoma() {
  const parti = {};
  for (const parte of new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Europe/Rome',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts($now.toJSDate())) {
    parti[parte.type] = parte.value;
  }
  return { anno: Number(parti.year), mese: Number(parti.month), giorno: Number(parti.day) };
}

function comeUtc(data) {
  return Date.UTC(data.anno, data.mese - 1, data.giorno);
}

function daUtc(ms) {
  const d = new Date(ms);
  return { anno: d.getUTCFullYear(), mese: d.getUTCMonth() + 1, giorno: d.getUTCDate() };
}

/** "3/4", "03/04/26", "03/04/2026" → date, or null when the day does not exist. */
function leggiData(token, oggi) {
  const [g, m, a] = token.split('/').map(Number);
  let anno = a === undefined ? oggi.anno : a < 100 ? 2000 + a : a;
  const valida = (y) => {
    const d = daUtc(Date.UTC(y, m - 1, g));
    return d.giorno === g && d.mese === m && d.anno === y ? d : null;
  };
  let data = valida(anno);
  // Without a year, a date more than a month ahead is last year's (e.g. "31/12" on 2 January).
  if (data && a === undefined && comeUtc(data) - comeUtc(oggi) > 31 * 86_400_000) {
    anno -= 1;
    data = valida(anno);
  }
  return data;
}

/** "6", "6:30", "6.30" → { ore, minuti }, or null. */
function leggiOra(token) {
  const match = /^(\d{1,2})(?:[:.](\d{2}))?$/.exec(token);
  if (!match) return null;
  const ore = Number(match[1]);
  const minuti = Number(match[2] ?? '0');
  return ore <= 23 && minuti <= 59 ? { ore, minuti } : null;
}

const perFoglio = (ora) => `${ora.ore}.${String(ora.minuti).padStart(2, '0')}.00`;
const perTesto = (ora) => `${ora.ore}:${String(ora.minuti).padStart(2, '0')}`;
const dueCifre = (n) => String(n).padStart(2, '0');

if (testo === '') return rispondi(`Mandami un messaggio di testo.\n\n${AIUTO}`);
if (['/start', '/aiuto', '/help', 'aiuto', 'help', '?'].includes(testo)) return rispondi(AIUTO);

const oggi = oggiARoma();

function documentoDellAnno(anno) {
  return DOCUMENTI[anno] ?? null;
}

function senzaDocumento(anno) {
  return rispondi(
    `Non ho il foglio del ${anno}. Crea una copia di «Work hours», scrivi ${anno} in D1, ` +
      'aggiungi il suo ID a DOCUMENTI_ORE nel .env di n8n e rilancia install-workflow.sh.',
  );
}

const formatoFoglio = (d) => `${dueCifre(d.giorno)}/${dueCifre(d.mese)}/${d.anno}`;
const etichettaGiorno = (d) => `${GIORNI[new Date(comeUtc(d)).getUTCDay()]} ${formatoFoglio(d)}`;

// «M …» (sick) or «F …» (holiday): today, one day or a range of days.
const TIPI = { m: 'M', malattia: 'M', f: 'F', ferie: 'F' };
const parole = testo.split(' ');
const posizioneTipo = parole.findIndex((parola) => Object.hasOwn(TIPI, parola));
if (posizioneTipo >= 0) {
  const tipo = TIPI[parole[posizioneTipo]];
  const date = [];
  for (const token of parole.filter((_, i) => i !== posizioneTipo)) {
    if (token === 'oggi') {
      date.push(oggi);
    } else if (token === 'ieri') {
      date.push(daUtc(comeUtc(oggi) - 86_400_000));
    } else if (/^\d{1,2}[/,.]\d{1,2}([/,.](\d{2}|\d{4}))?$/.test(token)) {
      const letta = leggiData(token.replace(/[,.]/g, '/'), oggi);
      if (!letta) return rispondi(`La data «${token}» non esiste.`);
      date.push(letta);
    } else {
      return rispondi(`Non ho capito «${testo}».\n\n${AIUTO}`);
    }
  }
  if (date.length > 2) return rispondi(`Non ho capito «${testo}».\n\n${AIUTO}`);
  const dal = date[0] ?? oggi;
  const al = date[1] ?? dal;
  if (comeUtc(al) < comeUtc(dal)) {
    return rispondi('La seconda data viene prima della prima: scrivi prima il giorno di inizio.');
  }
  if (dal.anno !== al.anno) {
    return rispondi('Un anno alla volta: dividi il periodo al 31 dicembre.');
  }
  if ((comeUtc(al) - comeUtc(dal)) / 86_400_000 >= 31) {
    return rispondi('Al massimo 31 giorni per messaggio: dividi il periodo.');
  }
  const documentId = documentoDellAnno(dal.anno);
  if (!documentId) return senzaDocumento(dal.anno);
  const etichetta =
    comeUtc(al) === comeUtc(dal)
      ? etichettaGiorno(dal)
      : `${etichettaGiorno(dal)} – ${etichettaGiorno(al)}`;
  return {
    json: {
      azione: 'assenza',
      chatId,
      tipo,
      etichetta,
      richiesta: {
        azione: 'assenza',
        documentId,
        tipo,
        dal: formatoFoglio(dal),
        al: formatoFoglio(al),
      },
    },
  };
}

let data = oggi;
const orari = [];
for (const token of testo.split(' ')) {
  if (token === 'oggi') {
    data = oggi;
  } else if (token === 'ieri') {
    data = daUtc(comeUtc(oggi) - 86_400_000);
  } else if (/^\d{1,2}\/\d{1,2}(\/(\d{2}|\d{4}))?$/.test(token)) {
    const letta = leggiData(token, oggi);
    if (!letta) return rispondi(`La data «${token}» non esiste.`);
    data = letta;
  } else {
    orari.push(...token.split(/[,\-–]/).filter((parte) => parte !== ''));
  }
}

let inizio;
let fine;
if (orari.length === 1 && orari[0] === 'ok') {
  ({ inizio, fine } = TURNO);
} else if (orari.length === 1) {
  inizio = TURNO.inizio;
  fine = leggiOra(orari[0]);
} else if (orari.length === 2) {
  inizio = leggiOra(orari[0]);
  fine = leggiOra(orari[1]);
}
if (!inizio || !fine) return rispondi(`Non ho capito «${testo}».\n\n${AIUTO}`);
if (inizio.ore === fine.ore && inizio.minuti === fine.minuti) {
  return rispondi('Inizio e fine sono uguali: controlla gli orari.');
}

const documentId = documentoDellAnno(data.anno);
if (!documentId) return senzaDocumento(data.anno);

const foglio = MESI[data.mese - 1];
const dataFoglio = formatoFoglio(data);
return {
  json: {
    azione: 'scrivi',
    chatId,
    documentId,
    foglio,
    dataFoglio,
    etichetta: etichettaGiorno(data),
    inizio: perFoglio(inizio),
    fine: perFoglio(fine),
    inizioTesto: perTesto(inizio),
    fineTesto: perTesto(fine),
    richiesta: { documentId, foglio, dataFoglio, inizio: perFoglio(inizio), fine: perFoglio(fine) },
  },
};
