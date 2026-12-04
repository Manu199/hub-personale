#!/bin/sh
# Nightly n8n backup (cron 03:45, see README). Stops n8n for about a minute so the SQLite
# database is copied in a consistent state, then keeps the last $KEEP archives.
# Each archive holds the whole n8n volume (credentials stay encrypted with
# N8N_ENCRYPTION_KEY, which is NOT inside: keep it in your password manager) and a readable
# export of the workflows.
set -eu

DIR=/opt/n8n
BACKUPS="$DIR/backups"
KEEP=14
VOLUME=/var/lib/docker/volumes/n8n-data/_data

mkdir -p "$BACKUPS"
chmod 700 "$BACKUPS"
STAMP=$(date +%Y-%m-%d_%H%M)
WORK=$(mktemp -d)
trap 'rm -rf "$WORK"; cd "$DIR" && docker compose start n8n >/dev/null 2>&1 || true' EXIT

cd "$DIR"
docker compose stop n8n >/dev/null
chmod 777 "$WORK"
# Readable copy of the workflows (no credentials), from a one-off container on the same volume.
docker compose run --rm --no-deps -T -v "$WORK:/out" n8n \
  export:workflow --all --pretty --output=/out/workflows.json >/dev/null 2>&1 ||
  echo '[]' > "$WORK/workflows.json"
tar -czf "$WORK/n8n-data.tar.gz" -C "$VOLUME" .
docker compose start n8n >/dev/null

tar -czf "$BACKUPS/n8n-$STAMP.tar.gz" -C "$WORK" n8n-data.tar.gz workflows.json
chmod 600 "$BACKUPS/n8n-$STAMP.tar.gz"

# Keep only the newest $KEEP archives.
ls -1t "$BACKUPS"/n8n-*.tar.gz | tail -n +$((KEEP + 1)) | xargs -r rm -f
echo "$(date '+%F %T') backup ok: $BACKUPS/n8n-$STAMP.tar.gz"
