// Web app (Apps Script) of the work-hours bot: n8n sends the parsed message here and this script,
// running as the sheet's owner, writes the start/end times in «Work hours».
// Lives in the sheet: Estensioni → Apps Script, deployed as «App web» (see infra/n8n/README.md).
// The SEGRETO placeholder is replaced by the real secret (also in /opt/n8n/.env) when the file
// is prepared for the owner; the copy in the repository never holds it.

const SEGRETO = '__SEGRETO__';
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
    if (SEGRETO.length < 32 || richiesta.segreto !== SEGRETO) {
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
