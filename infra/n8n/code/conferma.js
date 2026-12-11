// n8n Code node «Conferma» (mode: Run Once for Each Item).
// Input: the Apps Script answer, with the day and month hours (or the marked sick/holiday days)
// computed by the sheet itself.

const p = $('Interpreta messaggio').item.json;
const risposta = $input.item.json;
if (risposta.ok !== true) {
  throw new Error(String(risposta.errore ?? 'Lo script del foglio ha risposto in modo inatteso.'));
}

const GIORNI = ['Dom', 'Lun', 'Mar', 'Mer', 'Gio', 'Ven', 'Sab'];
/** "07/12/2026" → "Lun 07/12". */
function breve(data) {
  const [g, m, a] = data.split('/').map(Number);
  return `${GIORNI[new Date(Date.UTC(a, m - 1, g)).getUTCDay()]} ${data.slice(0, 5)}`;
}

const righe = [];
const creati = [];
if (p.azione === 'assenza') {
  const nome = p.tipo === 'M' ? 'Malattia' : 'Ferie';
  const icona = p.tipo === 'M' ? '🤒' : '🏖️';
  const segnati = Array.isArray(risposta.segnati) ? risposta.segnati : [];
  const saltati = Array.isArray(risposta.saltati) ? risposta.saltati : [];
  if (segnati.length === 0) {
    righe.push(`Nessun giorno lavorativo in ${p.etichetta}: non ho segnato niente.`);
  } else {
    const periodo =
      segnati.length === 1
        ? breve(segnati[0])
        : `${breve(segnati[0])} – ${breve(segnati[segnati.length - 1])}`;
    const giorni = segnati.length === 1 ? '1 giorno' : `${segnati.length} giorni`;
    const ore = p.tipo === 'F' ? `, ${segnati.length * 8} h` : '';
    righe.push(`${icona} ${nome}: ${periodo} (${giorni}${ore})`);
  }
  if (saltati.length > 0) {
    righe.push(`Non segnati (sabato, domenica o festivo): ${saltati.map(breve).join(', ')}`);
  }
  const residue = String(risposta.ferieResidue ?? '').trim();
  if (p.tipo === 'F' && residue) righe.push(`Ferie residue: ${residue} h`);
  for (const c of Array.isArray(risposta.copiati) ? risposta.copiati : []) creati.push(c);
} else {
  const oreGiorno = String(risposta.oreGiorno ?? '').trim();
  const oreMese = String(risposta.oreMese ?? '').trim();
  righe.push(
    `✅ ${p.etichetta}: ${p.inizioTesto}–${p.fineTesto}${oreGiorno ? ` (${oreGiorno} h)` : ''}`,
  );
  if (oreMese) righe.push(`Totale ${p.foglio}: ${oreMese} h`);
  if (risposta.copiatoDa) creati.push({ foglio: p.foglio, copiatoDa: risposta.copiatoDa });
}
for (const c of creati) {
  righe.push(`Ho creato il foglio «${c.foglio}» copiando «${c.copiatoDa}».`);
}

return { json: { chatId: p.chatId, testo: righe.join('\n') } };
