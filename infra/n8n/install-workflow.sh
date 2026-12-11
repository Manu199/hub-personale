#!/bin/sh
# Imports (or overwrites) the bot workflow and its error workflow, links them to the credential
# «Telegram bot ore» created in the n8n editor, to the owner's chat (TELEGRAM_CHAT_ID), to the
# year documents (DOCUMENTI_ORE) and to the sheet's Apps Script (APPS_SCRIPT_URL and
# APPS_SCRIPT_SECRET in .env), publishes the bot and starts n8n again, which registers the
# Telegram webhook.
# n8n is stopped meanwhile: the CLI changes the database behind the running instance's back,
# and two n8n processes do not fit in the container's 1 GB.
# Run on the n8n container: sh /opt/n8n/install-workflow.sh
set -eu
cd /opt/n8n
# Last value of a .env key, without carriage returns, spaces, quotes or `export`.
leggi() {
  sed -n "s/^[[:space:]]*\(export[[:space:]]\+\)\?$1[[:space:]]*=//p" .env | tail -n 1 | tr -d "\r\"' "
}
APPS_SCRIPT_URL=$(leggi APPS_SCRIPT_URL)
APPS_SCRIPT_SECRET=$(leggi APPS_SCRIPT_SECRET)
TELEGRAM_CHAT_ID=$(leggi TELEGRAM_CHAT_ID)
DOCUMENTI_ORE=$(leggi DOCUMENTI_ORE)
case "$APPS_SCRIPT_URL" in
  https://script.google.com/macros/s/*/exec) ;;
  *) echo "APPS_SCRIPT_URL in .env manca o non è l'URL di un'app web Apps Script." >&2; exit 1 ;;
esac
if ! printf '%s' "$TELEGRAM_CHAT_ID" | grep -Eq '^-?[0-9]+$'; then
  echo "TELEGRAM_CHAT_ID in .env manca o non è un numero (l'id della tua chat con il bot)." >&2
  exit 1
fi
if ! printf '%s' "$DOCUMENTI_ORE" | grep -Eq '^[0-9]{4}=[A-Za-z0-9_-]{10,}(,[0-9]{4}=[A-Za-z0-9_-]{10,})*$'; then
  echo "DOCUMENTI_ORE in .env manca o non è nel formato 2026=<ID documento>,2027=<ID documento>." >&2
  exit 1
fi
if [ ${#APPS_SCRIPT_SECRET} -lt 32 ]; then
  echo "APPS_SCRIPT_SECRET in .env manca o è troppo corto." >&2
  exit 1
fi
WORK=$(mktemp -d)
chmod 755 "$WORK"
trap 'rm -rf "$WORK"; docker compose start n8n >/dev/null 2>&1 || true' EXIT

docker compose stop n8n >/dev/null

# Telegram credential id: the one named «Telegram bot ore», otherwise the only Telegram credential
# (n8n's default name is «Telegram account»). The export stays inside a throw-away container and
# is encrypted: only the id is printed.
TELEGRAM_ID=$(docker compose run --rm --no-deps -T --entrypoint sh n8n -c '
  n8n export:credentials --all --output=/tmp/credentials.json >/dev/null 2>&1 &&
  node -e "
    const telegram = require(\"/tmp/credentials.json\").filter((c) => c.type === \"telegramApi\");
    const named = telegram.find((c) => c.name === \"Telegram bot ore\");
    console.log(named ? named.id : telegram.length === 1 ? telegram[0].id : \"-\");
  "' | tail -n 1)
if [ "$TELEGRAM_ID" = "-" ] || [ -z "$TELEGRAM_ID" ]; then
  echo "Non trovo la credenziale Telegram: creane una in n8n (o chiamala «Telegram bot ore» se ne hai più di una)." >&2
  exit 1
fi

for file in error-workflow.json workflow.json; do
  sed -e "s|__TELEGRAM_CREDENTIAL_ID__|$TELEGRAM_ID|g" -e "s|__APPS_SCRIPT_URL__|$APPS_SCRIPT_URL|g" \
    -e "s|__APPS_SCRIPT_SECRET__|$APPS_SCRIPT_SECRET|g" -e "s|__TELEGRAM_CHAT_ID__|$TELEGRAM_CHAT_ID|g"     -e "s|__DOCUMENTI_ORE__|$DOCUMENTI_ORE|g" "$file" > "$WORK/$file"
  chmod 644 "$WORK/$file"
done

docker compose run --rm --no-deps -T -v "$WORK:/import:ro" --entrypoint sh n8n -c '
  n8n import:workflow --input=/import/error-workflow.json &&
  n8n import:workflow --input=/import/workflow.json &&
  n8n publish:workflow --id=QgOreLavoroBot01'

docker compose start n8n >/dev/null
echo "Workflow installati e pubblicati. Tra un minuto manda «?» al bot per provarlo."
