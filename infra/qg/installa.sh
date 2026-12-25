#!/usr/bin/env bash
# Builds QG on this computer and installs it in its container on Proxmox: the server only puts the
# files in the image, in seconds instead of minutes.
#   infra/qg/installa.sh [name-of-the-backup-image]
# Reads infra/qg/.env (not in git): QG_SSH=root@<IP-PROXMOX>, QG_KEY=<ssh key>, QG_CT=<container id>.
set -euo pipefail
cd "$(dirname "$0")/../.."
# shellcheck source=/dev/null
source infra/qg/.env
BACKUP=${1:-precedente}
[[ "$BACKUP" =~ ^[a-z0-9-]+$ ]] || { echo "Nome del backup non valido"; exit 1; }
[ -z "$(git status --porcelain)" ] || { echo "Ci sono modifiche non salvate in git"; exit 1; }

on_host() { ssh -i "$QG_KEY" -o BatchMode=yes -o ConnectTimeout=20 "$QG_SSH" "$1"; }
in_ct() { on_host "pct exec $QG_CT -- bash -c '$1'"; }

pnpm build
in_ct "rm -rf /opt/qg-new && mkdir /opt/qg-new"
git archive --format=tar HEAD | in_ct "tar -x --no-same-owner -C /opt/qg-new"
tar -c --owner=0 --group=0 --exclude='*.map' apps/api/dist apps/web/dist | in_ct "tar -x --no-same-owner -C /opt/qg-new"
in_ct "docker tag quartier-generale:latest quartier-generale:$BACKUP"
in_ct "cd /opt/qg-new && nice -n 10 docker build -q -f infra/qg/Dockerfile -t quartier-generale:latest ."
in_ct "cd /opt/qg && docker compose up -d --no-build" 2>&1 | tail -1

state=
for _ in $(seq 1 30); do
  state=$(in_ct "docker inspect -f {{.State.Health.Status}} qg")
  [ "$state" = healthy ] && break
  sleep 3
done
echo "Stato: $state"
[ "$state" = healthy ] || { echo "Per tornare indietro: docker tag quartier-generale:$BACKUP quartier-generale:latest"; exit 1; }

# The image has everything: the files sent here are no longer needed.
in_ct "rm -rf /opt/qg-new"
rm -rf apps/api/dist apps/web/dist
