// Builds the two n8n workflows (bot + error notifier) from the Code node sources in ./code.
// Run `node infra/n8n/build-workflow.mjs` after changing them; a test fails if the committed
// JSON is out of date. The Telegram credential id, the owner's chat id, the «Work hours»
// documents, the Apps Script URL and its secret are placeholders, filled from the n8n database
// and /opt/n8n/.env by install-workflow.sh: the repository holds no personal data.
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import * as prettier from 'prettier';

/** Owner's Telegram chat (TELEGRAM_CHAT_ID in .env): the only one the bot answers. */
export const CHAT_ID = '__TELEGRAM_CHAT_ID__';
/** One «Work hours» document per year (DOCUMENTI_ORE in .env, "2026=<id>,2027=<id>"). */
export const DOCUMENTI = '__DOCUMENTI_ORE__';

export const WORKFLOW_ID = 'QgOreLavoroBot01';
export const ERROR_WORKFLOW_ID = 'QgOreLavoroErr01';
export const TELEGRAM_CREDENTIAL = { id: '__TELEGRAM_CREDENTIAL_ID__', name: 'Telegram bot ore' };

function code(file) {
  return readFileSync(new URL(`./code/${file}`, import.meta.url), 'utf8')
    .replace('__DOCUMENTI__', DOCUMENTI)
    .replace('__CHAT_ID__', CHAT_ID);
}

function codeNode(name, file, position) {
  return {
    id: `code-${file.replace('.js', '')}`,
    name,
    type: 'n8n-nodes-base.code',
    typeVersion: 2,
    position,
    parameters: { mode: 'runOnceForEachItem', jsCode: code(file) },
  };
}

function ifNode(name, position, leftValue, operator, rightValue) {
  return {
    id: `if-${name.toLowerCase().replaceAll(' ', '-').replace('?', '')}`,
    name,
    type: 'n8n-nodes-base.if',
    typeVersion: 2.2,
    position,
    parameters: {
      conditions: {
        options: { caseSensitive: true, leftValue: '', typeValidation: 'loose', version: 2 },
        conditions: [{ id: `${name}-condition`, leftValue, rightValue, operator }],
        combinator: 'and',
      },
      looseTypeValidation: true,
      options: {},
    },
  };
}

function telegramSend(name, position) {
  return {
    id: `telegram-${name.toLowerCase().replaceAll(' ', '-')}`,
    name,
    type: 'n8n-nodes-base.telegram',
    typeVersion: 1.2,
    position,
    parameters: {
      chatId: '={{ $json.chatId }}',
      text: '={{ $json.testo }}',
      additionalFields: { appendAttribution: false },
    },
    credentials: { telegramApi: TELEGRAM_CREDENTIAL },
  };
}

const link = (...targets) => ({
  main: targets.map((t) => (t ? [{ node: t, type: 'main', index: 0 }] : [])),
});

export function buildWorkflow() {
  return {
    id: WORKFLOW_ID,
    name: 'Bot ore di lavoro',
    active: false,
    nodes: [
      {
        id: 'telegram-trigger',
        name: 'Telegram',
        type: 'n8n-nodes-base.telegramTrigger',
        typeVersion: 1.5,
        position: [0, 0],
        webhookId: '6d2f8c1e-4b7a-4f3e-9a51-2c8d7e0b9f14',
        parameters: { updates: ['message'], additionalFields: { chatIds: CHAT_ID } },
        credentials: { telegramApi: TELEGRAM_CREDENTIAL },
      },
      ifNode(
        'Solo la mia chat',
        [220, 0],
        '={{ String($json.message.chat.id) }}',
        { type: 'string', operation: 'equals' },
        CHAT_ID,
      ),
      codeNode('Interpreta messaggio', 'interpreta-messaggio.js', [440, 0]),
      ifNode(
        'Da scrivere?',
        [660, 0],
        '={{ $json.azione }}',
        { type: 'string', operation: 'equals' },
        'scrivi',
      ),
      {
        id: 'http-scrivi-nel-foglio',
        name: 'Scrivi nel foglio',
        type: 'n8n-nodes-base.httpRequest',
        typeVersion: 4.2,
        position: [880, -100],
        parameters: {
          method: 'POST',
          url: '__APPS_SCRIPT_URL__',
          sendBody: true,
          specifyBody: 'json',
          jsonBody:
            "={{ JSON.stringify({ segreto: '__APPS_SCRIPT_SECRET__', documentId: $json.documentId, foglio: $json.foglio, dataFoglio: $json.dataFoglio, inizio: $json.inizio, fine: $json.fine }) }}",
          // Apps Script answers with a redirect to the result: follow it.
          options: { timeout: 30_000, redirect: { redirect: { followRedirects: true } } },
        },
        // Writing the same times twice is harmless.
        retryOnFail: true,
        maxTries: 2,
        waitBetweenTries: 3000,
      },
      codeNode('Conferma', 'conferma.js', [1100, -100]),
      telegramSend('Invia risposta', [1320, 100]),
    ],
    connections: {
      Telegram: link('Solo la mia chat'),
      'Solo la mia chat': link('Interpreta messaggio', null),
      'Interpreta messaggio': link('Da scrivere?'),
      'Da scrivere?': link('Scrivi nel foglio', 'Invia risposta'),
      'Scrivi nel foglio': link('Conferma'),
      Conferma: link('Invia risposta'),
    },
    settings: {
      executionOrder: 'v1',
      timezone: 'Europe/Rome',
      errorWorkflow: ERROR_WORKFLOW_ID,
      callerPolicy: 'workflowsFromSameOwner',
    },
    pinData: {},
  };
}

export function buildErrorWorkflow() {
  return {
    id: ERROR_WORKFLOW_ID,
    name: 'Bot ore di lavoro – errori',
    active: false,
    nodes: [
      {
        id: 'error-trigger',
        name: 'Errore nel bot',
        type: 'n8n-nodes-base.errorTrigger',
        typeVersion: 1,
        position: [0, 0],
        parameters: {},
      },
      codeNode('Spiega errore', 'errore.js', [220, 0]),
      telegramSend('Avvisami', [440, 0]),
    ],
    connections: {
      'Errore nel bot': link('Spiega errore'),
      'Spiega errore': link('Avvisami'),
    },
    settings: { executionOrder: 'v1', timezone: 'Europe/Rome' },
    pinData: {},
  };
}

/** JSON formatted like the rest of the repo (Prettier), so `pnpm format` leaves it alone. */
export async function serialize(workflow) {
  const file = fileURLToPath(new URL('./workflow.json', import.meta.url));
  const options = await prettier.resolveConfig(file);
  return prettier.format(JSON.stringify(workflow, null, 2), { ...options, filepath: file });
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  writeFileSync(new URL('./workflow.json', import.meta.url), await serialize(buildWorkflow()));
  writeFileSync(
    new URL('./error-workflow.json', import.meta.url),
    await serialize(buildErrorWorkflow()),
  );
  console.log('workflow.json e error-workflow.json aggiornati.');
}
