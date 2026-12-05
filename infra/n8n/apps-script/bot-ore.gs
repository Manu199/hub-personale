// Web app (Apps Script) of the work-hours bot: n8n sends the parsed message here and this script,
// running as the sheet's owner, writes the start/end times in «Work hours».
// Lives in the sheet: Estensioni → Apps Script, deployed as «App web» (see infra/n8n/README.md).
// QG reads the month summary with a second secret that can only read (azione «riepilogo»).
// The placeholders are replaced by the real secrets (SEGRETO also in /opt/n8n/.env,
// SEGRETO_LETTURA also in /opt/qg/.env) when the file is prepared for the owner; the copy in
// the repository never holds them.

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
        risultato = scriviOrari(richiesta);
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
    .filter((riga) => /^\d{2}\/\d{2}\/\d{4}$/.test(String(riga[0]).trim()))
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

function scriviOrari(r) {
  if (
    typeof r.documentId !== 'string' ||
    MESI.indexOf(r.foglio) < 0 ||
    !/^\d{2}\/\d{2}\/\d{4}$/.test(r.dataFoglio) ||
    !/^\d{1,2}\.\d{2}\.00$/.test(r.inizio) ||
    !/^\d{1,2}\.\d{2}\.00$/.test(r.fine)
  ) {
    throw new Error('Richiesta non valida.');
  }
  const documento = SpreadsheetApp.openById(r.documentId);
  let foglio = documento.getSheetByName(r.foglio);
  let copiatoDa = null;
  if (!foglio) {
    const nuovo = creaMese(documento, r.foglio);
    foglio = nuovo.foglio;
    copiatoDa = nuovo.copiatoDa;
  }

  // Column A holds dates computed from D1 (year) and A2 (month), shown as dd/mm/yyyy.
  const date = foglio.getRange('A4:A34').getDisplayValues();
  const indice = date.findIndex((riga) => String(riga[0]).trim() === r.dataFoglio);
  if (indice < 0) {
    throw new Error(
      `Nel foglio ${r.foglio} non trovo la riga del ${r.dataFoglio}: controlla l'anno in D1 e il mese in A2.`,
    );
  }
  const riga = 4 + indice;
  // Written like typed by hand: «6.00.00» becomes a time for the formulas.
  foglio.getRange(riga, 3, 1, 2).setValues([[r.inizio, r.fine]]);
  SpreadsheetApp.flush();
  return {
    ok: true,
    riga,
    oreGiorno: foglio.getRange(riga, 5).getDisplayValue(),
    oreMese: foglio.getRange('G18').getDisplayValue(),
    copiatoDa,
  };
}

/**
 * Missing month: copy the nearest earlier month (or the first one), write the month in A2 (the
 * dates follow), empty times and monthly inputs, and rewrite the year-to-date formulas so they
 * include every month up to the new one.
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
  foglio.getRange('C4:D34').clearContent();
  ['G24', 'G26', 'G30', 'G31'].forEach((cella) => foglio.getRange(cella).clearContent());
  const elenco = precedenti.map((f) => f.getName()).concat([nome]);
  const somma = (cella) => elenco.map((mese) => `${mese}!${cella}`).join(',');
  foglio.getRange('G28').setFormula(`=IF(COUNT(${somma('G24')})=0,"",SUM(${somma('G24')}))`);
  foglio.getRange('G33').setFormula(`=IF(G30="","",ROUND(SUM(${somma('G30')}),3))`);
  foglio.getRange('G34').setFormula(`=IF(G30="","",ROUND(SUM(${somma('G31')}),3))`);
  return { foglio, copiatoDa: sorgente.getName() };
}
