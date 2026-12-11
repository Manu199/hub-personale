// Web app (Apps Script) of the work-hours bot: n8n sends the parsed message here and this script,
// running as the sheet's owner, writes the start/end times (or a sick/holiday day) in «Work hours».
// Lives in the sheet: Estensioni → Apps Script, deployed as «App web» (see infra/n8n/README.md).
// QG reads the month summary with a second secret that can only read (azione «riepilogo»).
// The placeholders are replaced by the real secrets (SEGRETO also in /opt/n8n/.env,
// SEGRETO_LETTURA also in /opt/qg/.env) when the file is prepared for the owner; the copy in
// the repository never holds them. The pay amounts live only in the sheet («Parametri»).

const SEGRETO = '__SEGRETO__';
const SEGRETO_LETTURA = '__SEGRETO_LETTURA__';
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
const PARAMETRI = 'Parametri';
const DATA = /^\d{2}\/\d{2}\/\d{4}$/;
const MAX_GIORNI_ASSENZA = 31;

/** Entry point: always answers 200 with { ok, … } or { ok: false, errore }. */
function doPost(e) {
  let risultato;
  try {
    const richiesta = JSON.parse(e.postData.contents);
    if (richiesta.azione === 'riepilogo') {
      risultato = segretoValido(SEGRETO_LETTURA, richiesta.segreto)
        ? riepilogo(richiesta)
        : { ok: false, errore: 'Codice segreto non valido.' };
    } else if (
      !segretoValido(SEGRETO, richiesta.segreto) ||
      richiesta.segreto === SEGRETO_LETTURA
    ) {
      risultato = { ok: false, errore: 'Codice segreto non valido.' };
    } else {
      const lock = LockService.getScriptLock();
      lock.waitLock(20000);
      try {
        risultato =
          richiesta.azione === 'assenza' ? segnaAssenza(richiesta) : scriviOrari(richiesta);
      } finally {
        lock.releaseLock();
      }
    }
  } catch (err) {
    risultato = { ok: false, errore: String((err && err.message) || err) };
  }
  return ContentService.createTextOutput(JSON.stringify(risultato)).setMimeType(
    ContentService.MimeType.JSON,
  );
}

/** A secret counts only once it was filled in (long) and matches exactly. */
function segretoValido(atteso, ricevuto) {
  return atteso.length >= 32 && atteso.indexOf('__') !== 0 && ricevuto === atteso;
}

/**
 * Read only: the days of a month as the sheet shows them and the boxes of totals (label in F, or
 * E, and value in G, rows 15-40). A month without its sheet answers { ok: true, esiste: false }.
 */
function riepilogo(r) {
  if (typeof r.documentId !== 'string' || MESI.indexOf(r.foglio) < 0) {
    throw new Error('Richiesta non valida.');
  }
  const foglio = SpreadsheetApp.openById(r.documentId).getSheetByName(r.foglio);
  if (!foglio) return { ok: true, esiste: false, giorni: [], totali: [] };
  const giorni = foglio
    .getRange('A4:E34')
    .getDisplayValues()
    .filter((riga) => DATA.test(String(riga[0]).trim()))
    .map((riga) => ({
      data: String(riga[0]).trim(),
      inizio: String(riga[2]).trim(),
      fine: String(riga[3]).trim(),
      ore: String(riga[4]).trim(),
    }));
  const totali = [];
  foglio
    .getRange('E15:G40')
    .getDisplayValues()
    .forEach((riga, i) => {
      const etichetta = String(riga[1] || riga[0])
        .trim()
        .replace(/:$/, '');
      const valore = String(riga[2]).trim();
      if (etichetta && valore) totali.push({ cella: `G${String(15 + i)}`, etichetta, valore });
    });
  return {
    ok: true,
    esiste: true,
    oreMese: foglio.getRange('G18').getDisplayValue(),
    giorni,
    totali,
  };
}

/** The month sheet of a date (created when missing) and the row of that day. */
function rigaDelGiorno(documento, nomeFoglio, dataFoglio) {
  let foglio = documento.getSheetByName(nomeFoglio);
  let copiatoDa = null;
  if (!foglio) {
    const nuovo = creaMese(documento, nomeFoglio);
    foglio = nuovo.foglio;
    copiatoDa = nuovo.copiatoDa;
  }
  // Column A holds dates computed from D1 (year) and A2 (month), shown as dd/mm/yyyy.
  const date = foglio.getRange('A4:A34').getDisplayValues();
  const indice = date.findIndex((riga) => String(riga[0]).trim() === dataFoglio);
  if (indice < 0) {
    throw new Error(
      `Nel foglio ${nomeFoglio} non trovo la riga del ${dataFoglio}: controlla l'anno in D1 e il mese in A2.`,
    );
  }
  return { foglio, riga: 4 + indice, copiatoDa };
}

function scriviOrari(r) {
  if (
    typeof r.documentId !== 'string' ||
    MESI.indexOf(r.foglio) < 0 ||
    !DATA.test(r.dataFoglio) ||
    !/^\d{1,2}\.\d{2}\.00$/.test(r.inizio) ||
    !/^\d{1,2}\.\d{2}\.00$/.test(r.fine)
  ) {
    throw new Error('Richiesta non valida.');
  }
  const documento = SpreadsheetApp.openById(r.documentId);
  const { foglio, riga, copiatoDa } = rigaDelGiorno(documento, r.foglio, r.dataFoglio);
  // Written like typed by hand: «6.00.00» becomes a time for the formulas. A worked day is no
  // longer a sick or holiday day (column I).
  foglio.getRange(riga, 3, 1, 2).setValues([[r.inizio, r.fine]]);
  foglio.getRange(riga, 9).clearContent();
  SpreadsheetApp.flush();
  return {
    ok: true,
    riga,
    oreGiorno: foglio.getRange(riga, 5).getDisplayValue(),
    oreMese: foglio.getRange('G18').getDisplayValue(),
    copiatoDa,
  };
}

/** "dd/mm/yyyy" → UTC ms, or NaN. */
function comeUtc(data) {
  const [g, m, a] = data.split('/').map(Number);
  const ms = Date.UTC(a, m - 1, g);
  const d = new Date(ms);
  return d.getUTCDate() === g && d.getUTCMonth() === m - 1 ? ms : NaN;
}

function daUtc(ms) {
  const d = new Date(ms);
  const due = (n) => String(n).padStart(2, '0');
  return `${due(d.getUTCDate())}/${due(d.getUTCMonth() + 1)}/${String(d.getUTCFullYear())}`;
}

/**
 * Sick («M») or holiday («F») days from `dal` to `al`: column I of every working day (the sheet
 * says which: column L empty = Monday-Friday and not a public holiday) gets the letter and the
 * times are emptied. Saturdays, Sundays and holidays are skipped.
 */
function segnaAssenza(r) {
  const dal = typeof r.dal === 'string' && DATA.test(r.dal) ? comeUtc(r.dal) : NaN;
  const al = typeof r.al === 'string' && DATA.test(r.al) ? comeUtc(r.al) : NaN;
  if (
    typeof r.documentId !== 'string' ||
    (r.tipo !== 'M' && r.tipo !== 'F') ||
    Number.isNaN(dal) ||
    Number.isNaN(al) ||
    al < dal ||
    (al - dal) / 86400000 >= MAX_GIORNI_ASSENZA
  ) {
    throw new Error('Richiesta non valida.');
  }
  const documento = SpreadsheetApp.openById(r.documentId);
  const segnati = [];
  const saltati = [];
  const copiati = [];
  let ultimo = null;
  for (let ms = dal; ms <= al; ms += 86400000) {
    const dataFoglio = daUtc(ms);
    const nomeFoglio = MESI[new Date(ms).getUTCMonth()];
    const { foglio, riga, copiatoDa } = rigaDelGiorno(documento, nomeFoglio, dataFoglio);
    if (copiatoDa) copiati.push({ foglio: nomeFoglio, copiatoDa });
    ultimo = foglio;
    if (String(foglio.getRange(riga, 12).getDisplayValue()).trim() !== '') {
      saltati.push(dataFoglio);
      continue;
    }
    foglio.getRange(riga, 3, 1, 2).clearContent();
    foglio.getRange(riga, 9).setValue(r.tipo);
    segnati.push(dataFoglio);
  }
  SpreadsheetApp.flush();
  return {
    ok: true,
    tipo: r.tipo,
    segnati,
    saltati,
    copiati,
    ferieResidue: ultimo.getRange('G35').getDisplayValue(),
  };
}

/**
 * Missing month: copy the nearest earlier month (or the first one), write the month in A2 (the
 * dates follow), empty times, sick/holiday marks and the payslip inputs, and write the formulas
 * again (the copy may hold numbers typed from a payslip).
 */
function creaMese(documento, nome) {
  const posizione = (foglio) => MESI.indexOf(foglio.getName());
  const target = MESI.indexOf(nome);
  const mensili = documento
    .getSheets()
    .filter((foglio) => posizione(foglio) >= 0)
    .sort((a, b) => posizione(a) - posizione(b));
  if (mensili.length === 0) {
    throw new Error(`Nel documento non c'è nessun foglio mensile da copiare per creare «${nome}».`);
  }
  const precedenti = mensili.filter((foglio) => posizione(foglio) < target);
  const sorgente = precedenti.length > 0 ? precedenti[precedenti.length - 1] : mensili[0];
  // getIndex() is 1-based, insertSheet() wants a 0-based position.
  const indice = precedenti.length > 0 ? sorgente.getIndex() : sorgente.getIndex() - 1;
  const foglio = documento.insertSheet(nome, indice, { template: sorgente });

  foglio.getRange('A2').setValue(nome);
  ['C4:D34', 'I4:I34', 'G24', 'G26'].forEach((celle) => foglio.getRange(celle).clearContent());
  scriviFormule(foglio, false);
  return { foglio, copiatoDa: sorgente.getName() };
}

// ---------------------------------------------------------------------------------------------
// Pay formulas. Run «sistemaFoglio» once from the Apps Script editor: it creates «Parametri» and
// writes the formulas in every month; creaMese writes them in every new month.

/**
 * Rows 2… of «Parametri» (A = label, B = value). Amounts and personal data (pay, hiring date,
 * payslip tax figures) are typed in the sheet by the owner, never stored here.
 */
const VOCI_PARAMETRI = [
  ['Retribuzione mensile lorda (€)', '', '€ #,##0.00'], // B2
  ['di cui ERN (€)', '', '€ #,##0.00'], // B3
  ['Divisore orario', 173, '0.00'], // B4
  ['Paga oraria (€)', '=IF(B2="","",B2/B4)', '€ 0.00000'], // B5
  ['Divisore giornaliero', 26, '0'], // B6
  ['Quota giornaliera (€)', '=IF(B2="","",B2/B6)', '€ 0.00000'], // B7
  ['Ore settimanali', 40, '0'], // B8
  ['Ore al giorno', 8, '0'], // B9
  ['Straordinario: ore a settimana della prima fascia', 5, '0'], // B10
  ['Straordinario prima fascia', 0.35, '0.00%'], // B11
  ['Straordinario oltre la prima fascia', 0.45, '0.00%'], // B12
  ['Straordinario festivo', 0.61, '0.00%'], // B13
  ['Straordinario notturno', 0.56, '0.00%'], // B14
  ['Straordinario notturno festivo', 0.66, '0.00%'], // B15
  ['Lavoro di domenica (mancato riposo)', 0.4, '0.00%'], // B16
  ['Lavoro notturno (22-6)', 0.455, '0.00%'], // B17
  ['Lavoro notturno festivo', 0.54, '0.00%'], // B18
  ["Malattia: giorni dell'anno pagati al 100%", 180, '0'], // B19
  ['Malattia dopo quei giorni', 0.5, '0.00%'], // B20
  ["Ferie (ore l'anno)", 160, '0.00'], // B21
  ["ROL (ore l'anno)", 56, '0.00'], // B22
  ["Ex festività (ore l'anno)", 32, '0.00'], // B23
  ['Contributi INPS dipendente (IVS 9,19% + 0,30%)', 0.0949, '0.00%'], // B24
  ['Addizionali regionale + comunale (vuoto = 0)', '', '0.00%'], // B25
  ['Data di assunzione (vuoto = 1° gennaio)', '', 'dd"/"mm"/"yyyy'], // B26
  ['Premio presenza del mese (€, vuoto = 0)', '', '€ #,##0.00'], // B27
  ['Detrazione annua lavoro dipendente (€, vuoto = calcolata)', '', '€ #,##0.00'], // B28
  ['Bonus cuneo fiscale (%, vuoto = calcolato)', '', '0.00%'], // B29
];

/** Public holidays as month × 100 + day (D2:D13); D13 = patron saint, typed by the owner. */
const FESTIVITA = [
  [101, 'Capodanno'],
  [106, 'Epifania'],
  [425, 'Liberazione'],
  [501, 'Festa del lavoro'],
  [602, 'Festa della Repubblica'],
  [815, 'Ferragosto'],
  [1101, 'Ognissanti'],
  [1208, 'Immacolata'],
  [1225, 'Natale'],
  [1226, 'Santo Stefano'],
  ['', 'Patrono (scrivi mese×100+giorno, es. 1004)'],
];

/** Abolished holidays still paid as «festività non godute» (F2:F5). */
const FESTIVITA_SOPPRESSE = [[1104, '4 novembre']];

const NOTE_PARAMETRI = [
  'Come sono calcolati i totali dei mesi',
  'Lordo del mese = retribuzione mensile (dal giorno di assunzione: quota giornaliera × giorni lun-sab) + straordinari e maggiorazioni (colonna P) + festività non godute (festivi di domenica e festività soppresse: una quota giornaliera ciascuna) + premio presenza − ore feriali passate senza ore né M/F − malattia oltre i giorni al 100%; a dicembre + tredicesima.',
  'Straordinario: ore lavorate da lunedì a sabato oltre le ore settimanali (dentro il mese); le ore dei festivi sono straordinario festivo, quelle di domenica mancato riposo.',
  'Ore di notte: quelle tra le 22 e le 6. Pasquetta è calcolata in T1 di ogni mese, le altre festività sono qui in D e F.',
  'Netto stimato = lordo − INPS − IRPEF − addizionali + bonus cuneo fiscale, come in busta: IRPEF 2026 sul mese (23% fino a 2.333,33 €, 33% fino a 4.166,67 €, 43% oltre) meno la detrazione annua × giorni del mese / 365.',
  "Detrazione calcolata sul reddito R = imponibile del mese × 12: 1.955 € fino a 15.000 €, poi 1.910 + 1.190 × (28.000 − R) / 13.000, poi 1.910 × (50.000 − R) / 22.000. Cuneo: bonus 7,1% / 5,3% / 4,8% dell'imponibile fino a 8.500 / 15.000 / 20.000 €, oppure ulteriore detrazione 1.000 € da 20.000 a 32.000 € che scende a 0 a 40.000 €. Se scrivi detrazione e bonus della busta (B28, B29), vincono quelli.",
  'Ratei (tredicesima, ferie, ROL, ex festività) dal mese di assunzione, se lavorato almeno 15 giorni. Tredicesima: aliquota marginale, senza detrazioni.',
  'È una stima: quando scrivi il netto della busta (G24) i totali usano quello e G25 mostra lo scarto.',
];

/**
 * Formulas are written in English with commas; a sheet whose locale separates arguments with «;»
 * (Italian and most of Europe) reads them in its own syntax, so they are translated first:
 * outside quoted text, «,» becomes «;» and the decimal point of a number becomes «,».
 */
function localizza(formula, puntoEVirgola) {
  if (!puntoEVirgola) return formula;
  let risultato = '';
  let testo = false;
  for (let i = 0; i < formula.length; i++) {
    const c = formula[i];
    if (c === '"') testo = !testo;
    if (!testo && c === ',') risultato += ';';
    else if (
      !testo &&
      c === '.' &&
      /\d/.test(formula[i - 1] || '') &&
      /\d/.test(formula[i + 1] || '')
    )
      risultato += ',';
    else risultato += c;
  }
  return risultato;
}

/** Whether this document wants «;» between arguments: =SUM(1,2) is 3 only with commas. */
function usaPuntoEVirgola(foglio) {
  const prova = foglio.getRange('T21');
  prova.setFormula('=SUM(1,2)');
  SpreadsheetApp.flush();
  const valore = prova.getValue();
  prova.clearContent();
  return valore !== 3;
}

/** Creates «Parametri» when missing, then writes the formulas in every month sheet. */
function sistemaFoglio() {
  const documento = SpreadsheetApp.getActiveSpreadsheet();
  if (!documento.getSheetByName(PARAMETRI)) creaParametri(documento);
  // The formulas of «Parametri» are written again (an older run may have left them unreadable).
  const parametri = documento.getSheetByName(PARAMETRI);
  const puntoEVirgola = usaPuntoEVirgola(parametri);
  VOCI_PARAMETRI.forEach(([, valore], i) => {
    if (String(valore).indexOf('=') === 0) {
      parametri.getRange(i + 2, 2).setFormula(localizza(valore, puntoEVirgola));
    }
  });
  const mesi = documento.getSheets().filter((foglio) => MESI.indexOf(foglio.getName()) >= 0);
  mesi.forEach((foglio) => {
    // Old sums lived in column I, now the sick/holiday marks: keep only M and F.
    const segni = foglio.getRange('I4:I34').getValues();
    foglio
      .getRange('I4:I34')
      .setValues(segni.map((riga) => [riga[0] === 'M' || riga[0] === 'F' ? riga[0] : '']));
    scriviFormule(foglio, true);
  });
  SpreadsheetApp.flush();
  return `Formule scritte in ${String(mesi.length)} mesi.`;
}

function creaParametri(documento) {
  const foglio = documento.insertSheet(PARAMETRI, documento.getSheets().length);
  const puntoEVirgola = usaPuntoEVirgola(foglio);
  foglio.getRange('A1:B1').setValues([['Parametri dello stipendio (li usano tutti i mesi)', '']]);
  VOCI_PARAMETRI.forEach(([etichetta, valore, formato], i) => {
    foglio.getRange(i + 2, 1).setValue(etichetta);
    const cella = foglio.getRange(i + 2, 2);
    if (String(valore).indexOf('=') === 0) cella.setFormula(localizza(valore, puntoEVirgola));
    else cella.setValue(valore);
    cella.setNumberFormat(formato);
  });
  foglio.getRange('D1:E1').setValues([['Festività (mese×100+giorno)', '']]);
  FESTIVITA.forEach(([codice, nome], i) => {
    foglio.getRange(i + 2, 4, 1, 2).setValues([[codice, nome]]);
  });
  foglio.getRange('F1:G1').setValues([['Festività soppresse pagate', '']]);
  FESTIVITA_SOPPRESSE.forEach(([codice, nome], i) => {
    foglio.getRange(i + 2, 6, 1, 2).setValues([[codice, nome]]);
  });
  NOTE_PARAMETRI.forEach((nota, i) => foglio.getRange(32 + i, 1).setValue(nota));
}

/** "(T$6>=1)*IFERROR(N(INDIRECT("Gennaio!G24")),0)+…": a cell summed over this year's months. */
function sommaMesi(cella, finoA) {
  return MESI.map(
    (mese, i) => `(T$6${finoA}${String(i + 1)})*IFERROR(N(INDIRECT("'${mese}'!${cella}")),0)`,
  ).join('+');
}

const P = (cella) => `Parametri!$${cella.replace(/(\d+)$/, '$$$1')}`;

/** Formulas of one day row (columns J-R; I is the M/F mark). */
function formuleGiorno(r) {
  const R = String(r);
  const paga = '$T$3';
  const ottN = `MIN(O${R},K${R})`; // overtime hours at night
  const ottG = `(O${R}-${ottN})`; // overtime hours by day
  const primaFascia = `MAX(0,MIN(${ottG},${P('B10')}-MAX(0,N${R}-J${R}-${P('B8')})))`;
  const ordN = `(K${R}-${ottN})`; // ordinary hours at night
  const extraFeriale =
    `${primaFascia}*${paga}*(1+${P('B11')})` +
    `+(${ottG}-${primaFascia})*${paga}*(1+${P('B12')})` +
    `+${ottN}*${paga}*(1+${P('B14')})` +
    `+${ordN}*${paga}*${P('B17')}`;
  const extraFestivo = `(J${R}-K${R})*${paga}*(1+${P('B13')})+K${R}*${paga}*(1+${P('B15')})`;
  const extraDomenica = `J${R}*${paga}*(1+${P('B16')})+K${R}*${paga}*${P('B17')}`;
  const malattia = `IF($T$2+COUNTIFS($I$4:I${R},"M",$M$4:M${R},">0")<=${P('B19')},1,${P('B20')})`;
  const festivo = `OR(L${R}="FEST",L${R}="DOM")`;
  return [
    // J: hours worked as a number.
    `=IF(E${R}="",0,ROUND(E${R}*24,2))`,
    // K: hours between 22 and 6 (a shift may end the next day).
    `=IF(J${R}=0,0,ROUND(MAX(0,MIN(C${R}*24+J${R},6)-C${R}*24)+MAX(0,MIN(C${R}*24+J${R},30)-MAX(C${R}*24,22))+MAX(0,C${R}*24+J${R}-46),2))`,
    // L: FEST (public holiday), DOM, SAB or empty (working day).
    `=IF(A${R}="","",IF(OR(COUNTIF(Parametri!$D$2:$D$13,MONTH(A${R})*100+DAY(A${R}))>0,A${R}=$T$1),"FEST",IF(WEEKDAY(A${R},2)=7,"DOM",IF(WEEKDAY(A${R},2)=6,"SAB",""))))`,
    // M: paid hours of a sick or holiday working day.
    `=IF(AND(OR(I${R}="M",I${R}="F"),A${R}<>"",L${R}=""),${P('B9')},0)`,
    // N: hours worked Monday-Saturday of the week (this month) up to this day.
    `=IF(A${R}="",0,SUMPRODUCT((WEEKNUM($A$4:A${R},21)=WEEKNUM(A${R},21))*($L$4:L${R}<>"FEST")*($L$4:L${R}<>"DOM")*$J$4:J${R}))`,
    // O: overtime hours of this day.
    `=IF(OR(A${R}="",${festivo}),0,MAX(0,MIN(J${R},N${R}-${P('B8')})))`,
    // P: overtime and surcharges in € (the monthly pay already covers ordinary hours).
    `=IF(OR(A${R}="",J${R}=0,${paga}=""),0,ROUND(IF(L${R}="FEST",${extraFestivo},IF(L${R}="DOM",${extraDomenica},${extraFeriale})),2))`,
    // Q: what the day is worth in €.
    `=IF(OR(A${R}="",${paga}=""),0,ROUND(IF(I${R}="M",M${R}*${paga}*${malattia},IF(I${R}="F",M${R}*${paga},0))+IF(J${R}=0,0,(J${R}-O${R}-IF(${festivo},J${R},0))*${paga}+P${R}),2))`,
    // R: 1 on a holiday paid apart (public holiday on Sunday, abolished holiday) once hired.
    `=IF(OR(A${R}="",A${R}<$T$20),0,IF(OR(AND(L${R}="FEST",WEEKDAY(A${R},2)=7),COUNTIF(Parametri!$F$2:$F$5,MONTH(A${R})*100+DAY(A${R}))>0),1,0))`,
  ];
}

const R_ANNUO = 'T9*12';
const fineMese = 'EOMONTH(DATE($D$1,T6,1),0)';
const marginale = `IF(${R_ANNUO}<=28000,0.23,IF(${R_ANNUO}<=50000,0.33,0.43))`;

/** Helpers in S (label) / T (value), rows 1-20. */
const AIUTI = [
  ['Pasquetta', '=FLOOR(DATE($D$1,5,DAY(MINUTE($D$1/38)/2+56)),7)-33', 'dd"/"mm"/"yyyy'],
  ['Giorni di malattia nei mesi prima', `=${sommaMesi('G36', '>')}`, '0'],
  ['Paga oraria (€)', `=${P('B5')}`, '€ 0.00000'],
  [
    'Tredicesima lorda (€)',
    `=IF(OR($A$2<>"Dicembre",${P('B2')}=""),0,ROUND(${P('B2')}*T5/12,2))`,
    '€ #,##0.00',
  ],
  ['Mesi maturati fino a questo', '=MAX(0,T6-T17+1)', '0'],
  ['Numero del mese', '=MATCH($A$2,$H$1:$H$12,0)', '0'],
  ['Lordo senza tredicesima (€)', '=IF(G20="","",G20-T4)', '€ #,##0.00'],
  ['Contributi INPS (€)', `=IF(G20="","",ROUND(G20*${P('B24')},2))`, '€ #,##0.00'],
  ['Imponibile IRPEF del mese (€)', `=IF(G20="","",T7*(1-${P('B24')}))`, '€ #,##0.00'],
  [
    'IRPEF lorda del mese (€)',
    '=IF(T9="","",0.23*MIN(T9,28000/12)+0.33*MAX(0,MIN(T9,50000/12)-28000/12)+0.43*MAX(0,T9-50000/12))',
    '€ #,##0.00',
  ],
  [
    'Detrazione lavoro dipendente del mese (€)',
    `=IF(T9="","",IF(${P('B28')}<>"",${P('B28')},IF(${R_ANNUO}<=15000,1955,IF(${R_ANNUO}<=28000,1910+1190*(28000-${R_ANNUO})/13000,IF(${R_ANNUO}<=50000,1910*(50000-${R_ANNUO})/22000,0))))*DAY(${fineMese})/365)`,
    '€ #,##0.00',
  ],
  [
    'Ulteriore detrazione cuneo del mese (€)',
    `=IF(T9="","",IF(${P('B29')}<>"",0,IF(${R_ANNUO}<=20000,0,IF(${R_ANNUO}<=32000,1000,IF(${R_ANNUO}<=40000,1000*(40000-${R_ANNUO})/8000,0)))*DAY(${fineMese})/365))`,
    '€ #,##0.00',
  ],
  [
    'Bonus cuneo del mese (€)',
    `=IF(T9="","",ROUND(T9*IF(${P('B29')}<>"",${P('B29')},IF(${R_ANNUO}<=8500,0.071,IF(${R_ANNUO}<=15000,0.053,IF(${R_ANNUO}<=20000,0.048,0)))),2))`,
    '€ #,##0.00',
  ],
  [
    'IRPEF del mese (€)',
    `=IF(T9="","",ROUND(MAX(0,T10-T11-T12)+T4*(1-${P('B24')})*${marginale},2))`,
    '€ #,##0.00',
  ],
  [
    'Addizionali del mese (€)',
    `=IF(T9="","",ROUND(G20*(1-${P('B24')})*N(${P('B25')}),2))`,
    '€ #,##0.00',
  ],
  ['Netto per i totali (€)', '=IF(G24<>"",G24,G23)', '€ #,##0.00'],
  [
    'Primo mese con i ratei',
    `=IF(${P('B26')}="",1,IF(YEAR(${P('B26')})<$D$1,1,IF(YEAR(${P('B26')})>$D$1,13,IF(DAY(EOMONTH(${P('B26')},0))-DAY(${P('B26')})+1>=15,MONTH(${P('B26')}),MONTH(${P('B26')})+1))))`,
    '0',
  ],
  [
    'Retribuzione base del mese (€)',
    `=IF(${P('B2')}="","",IF($T$20>${fineMese},"",IF($T$20<=DATE($D$1,T6,1),${P('B2')},ROUND(${P('B7')}*NETWORKDAYS.INTL($T$20,${fineMese},"0000001"),2))))`,
    '€ #,##0.00',
  ],
  [
    'Festività non godute (€)',
    `=IF(${P('B2')}="","",ROUND(SUM(R4:R34)*${P('B7')},2))`,
    '€ #,##0.00',
  ],
  ['Inizio del rapporto', `=IF(${P('B26')}="",DATE($D$1,1,1),${P('B26')})`, 'dd"/"mm"/"yyyy'],
];

/** Box of totals: row → [label, formula, number format]; a null formula leaves G as typed. */
const TOTALI = {
  16: ['Paga oraria (€):', `=${P('B5')}`, '€ 0.00000'],
  17: ['Festività non godute (€)', '=T19', '€ #,##0.00'],
  18: ['Totale Ore:', '=SUM(E4:E34)', '[h]:mm'],
  19: ['Ore straordinarie', '=SUM(O4:O34)+SUMIFS(J4:J34,L4:L34,"FEST")', '0.00'],
  20: [
    'Lordo del mese (€)',
    `=IF(OR(${P('B2')}="",T18=""),"",ROUND(T18+SUM(P4:P34)+T19+N(${P('B27')})-G39*$T$3-(SUMIFS(M4:M34,I4:I34,"M")*$T$3-SUMIFS(Q4:Q34,I4:I34,"M"))+T4,2))`,
    '€ #,##0.00',
  ],
  21: ['Straordinari e maggiorazioni (€)', '=SUM(P4:P34)', '€ #,##0.00'],
  22: ['Ore ferie totali annue:', `=${P('B21')}`, '0.00'],
  23: ['Netto stimato (€)', '=IF(G20="","",ROUND(G20-T8-T14-T15+T13,2))', '€ #,##0.00'],
  24: ['Netto in busta paga (€)', null, '€ #,##0.00'],
  25: ['Busta − stima (€)', '=IF(OR(G24="",G23=""),"",ROUND(G24-G23,2))', '€ #,##0.00'],
  26: ['IRPEF netta (€)', null, '€ #,##0.00'],
  27: [
    '=IF($A$2="Dicembre","Tredicesima (€)","Rateo 13ª del mese (€)")',
    `=IF(${P('B2')}="","",IF($A$2="Dicembre",T4,IF(T6>=T17,ROUND(${P('B2')}/12,2),0)))`,
    '€ #,##0.00',
  ],
  28: ['Totale netti fino a questo mese (€)', `=ROUND(${sommaMesi('T16', '>=')},2)`, '€ #,##0.00'],
  29: ['Lordo fino a questo mese (€)', `=ROUND(${sommaMesi('G20', '>=')},2)`, '€ #,##0.00'],
  30: ['Ferie maturate nel mese (ore)', `=IF(T6>=T17,ROUND(${P('B21')}/12,3),0)`, '0.000'],
  31: ['Ferie usate nel mese (ore)', '=SUMIFS(M4:M34,I4:I34,"F")', '0.000'],
  32: ['Saldo del mese (ore)', '=ROUND(G30-G31,3)', '0.000'],
  33: ['Ferie maturate totali (ore)', `=ROUND(${sommaMesi('G30', '>=')},3)`, '0.000'],
  34: ['Ferie usate totali (ore)', `=ROUND(${sommaMesi('G31', '>=')},3)`, '0.000'],
  35: ['Ferie residue totali (ore)', '=ROUND(G33-G34,3)', '0.000'],
  36: ['Giorni di malattia nel mese', '=COUNTIFS(I4:I34,"M",M4:M34,">0")', '0'],
  37: ['ROL maturati (ore)', `=ROUND(${P('B22')}/12*T5,2)`, '0.00'],
  38: ['Ex festività maturate (ore)', `=ROUND(${P('B23')}/12*T5,2)`, '0.00'],
  39: [
    'Ore non giustificate',
    `=${P('B9')}*SUMPRODUCT((A4:A34<>"")*(L4:L34="")*(J4:J34=0)*(I4:I34="")*(A4:A34>=$T$20)*(A4:A34<TODAY()))`,
    '0.00',
  ],
};

/**
 * Writes the pay formulas of a month. With `conserva`, a number typed from a payslip in G30/G31
 * (holidays earned/used) stays: only empty cells and formulas are replaced.
 */
function scriviFormule(foglio, conserva) {
  foglio
    .getRange('I3:R3')
    .setValues([
      [
        'Tipo',
        'Ore',
        'Notte',
        'Giorno',
        'Ore M/F',
        'Sett.',
        'Straord.',
        'Extra €',
        '€ giorno',
        'Fest. n.g.',
      ],
    ]);
  const puntoEVirgola = usaPuntoEVirgola(foglio);
  const L = (formula) => localizza(formula, puntoEVirgola);
  const righe = [];
  for (let r = 4; r <= 34; r++) righe.push(formuleGiorno(r).map(L));
  foglio.getRange('J4:R34').setFormulas(righe);
  foglio.getRange('J4:O34').setNumberFormat('0.00');
  foglio.getRange('P4:Q34').setNumberFormat('€ #,##0.00');
  foglio.getRange('R4:R34').setNumberFormat('0');

  AIUTI.forEach(([etichetta, formula, formato], i) => {
    foglio.getRange(i + 1, 19).setValue(etichetta);
    foglio
      .getRange(i + 1, 20)
      .setFormula(L(formula))
      .setNumberFormat(formato);
  });

  Object.keys(TOTALI).forEach((riga) => {
    const [etichetta, formula, formato] = TOTALI[riga];
    const etichettaCella = foglio.getRange(`F${riga}`);
    if (etichetta.indexOf('=') === 0) etichettaCella.setFormula(L(etichetta));
    else etichettaCella.setValue(etichetta);
    const cella = foglio.getRange(`G${riga}`);
    cella.setNumberFormat(formato);
    if (formula === null) return;
    const digitato = cella.getFormula() === '' && cella.getValue() !== '';
    if (conserva && digitato && (riga === '30' || riga === '31')) return;
    cella.setFormula(L(formula));
  });
}
