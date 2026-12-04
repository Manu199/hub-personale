// n8n Code node «Conferma» (mode: Run Once for Each Item).
// Input: the Apps Script answer, with the day and month hours computed by the sheet itself.

const p = $('Interpreta messaggio').item.json;
const risposta = $input.item.json;
if (risposta.ok !== true) {
  throw new Error(String(risposta.errore ?? 'Lo script del foglio ha risposto in modo inatteso.'));
}

const oreGiorno = String(risposta.oreGiorno ?? '').trim();
const oreMese = String(risposta.oreMese ?? '').trim();
const righe = [
  `✅ ${p.etichetta}: ${p.inizioTesto}–${p.fineTesto}${oreGiorno ? ` (${oreGiorno} h)` : ''}`,
];
if (oreMese) righe.push(`Totale ${p.foglio}: ${oreMese} h`);
if (risposta.copiatoDa) {
  righe.push(`Ho creato il foglio «${p.foglio}» copiando «${risposta.copiatoDa}».`);
}

return { json: { chatId: p.chatId, testo: righe.join('\n') } };
