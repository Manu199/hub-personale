// n8n Code node «Spiega errore» of the error workflow (mode: Run Once for Each Item).
// Input: the Error Trigger's data about the failed execution of the bot.

const CHAT_ID = Number('__CHAT_ID__');

const execution = $input.item.json.execution ?? {};
const messaggio = String(execution.error?.message ?? 'errore sconosciuto');
const dettaglio = String(execution.error?.description ?? '');
const tutto = `${messaggio} ${dettaglio}`;

let spiegazione = messaggio;
if (/Codice segreto non valido/i.test(tutto)) {
  spiegazione =
    'Lo script del foglio rifiuta il codice segreto: è lo stesso in Apps Script e in /opt/n8n/.env?';
} else if (/\b(401|403|404)\b|not found|unauthorized|forbidden/i.test(tutto)) {
  spiegazione =
    'Non raggiungo lo script del foglio: controlla APPS_SCRIPT_URL e che il deployment sia «Chiunque».';
} else if (/ENOTFOUND|ETIMEDOUT|ECONNRESET|EAI_AGAIN|timeout|\b50[0-9]\b/i.test(tutto)) {
  spiegazione = 'Google non risponde in questo momento: riprova tra qualche minuto.';
}

const passo = execution.lastNodeExecuted ? `\n(passo: ${execution.lastNodeExecuted})` : '';
return {
  json: { chatId: CHAT_ID, testo: `⚠️ Non ho aggiornato il foglio.\n${spiegazione}${passo}` },
};
