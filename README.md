# Quartier Generale (QG)

Centro di comando personale, mono-utente, per l'homelab: diario, calendario e to-do, drive su
Nextcloud, azioni in tempo reale, abitudini e ripasso. Una sola immagine Docker (Fastify + React
PWA + SQLite).

> **Stato:** Fase 0 completata (scaffolding, pagina "Stato del sistema", Docker). Login e moduli
> arrivano nelle fasi successive — vedi [`docs/PIANO.md`](docs/PIANO.md).

> **Sicurezza:** finché non c'è il login (Fase 1) **non esporre il sito su internet**. Anche dopo,
> il modo consigliato per raggiungerlo è la VPN WireGuard; se resta pubblico, attiva la 2FA.

## Requisiti

- **Sviluppo:** Node.js 24 o superiore (consigliato 26 LTS), pnpm 12 (`npm i -g pnpm@12`), Git.
- **Produzione:** Docker con Docker Compose v2 (su Windows: Docker Desktop con WSL2).

## Sviluppo locale

```powershell
pnpm install
Copy-Item .env.example .env
pnpm dev
```

- Web app: <http://localhost:5173> (Vite, con ricaricamento automatico)
- API: <http://localhost:3000> (Vite le inoltra le chiamate a `/api`)

Altri comandi utili: `pnpm test`, `pnpm lint`, `pnpm typecheck`, `pnpm build`, `pnpm preview`
(la build di produzione su <http://localhost:4173>), `pnpm e2e`, e `pnpm check` per eseguirli tutti.

## Avvio con Docker

1. Crea la configurazione e controlla i valori (sono commentati riga per riga):

   ```powershell
   Copy-Item .env.example .env
   ```

   Per una prova sul PC lascia `PUBLIC_URL=http://localhost:3000`.

2. Costruisci e avvia:

   ```powershell
   docker compose up -d --build
   ```

3. Apri <http://localhost:3000>: vedrai la pagina **Stato del sistema**. Lo stato del container:

   ```powershell
   docker compose ps
   ```

   La colonna `STATUS` deve diventare `healthy` entro circa 30 secondi.

I dati (database SQLite) stanno nel volume Docker `qg-data`, montato in `/data`: sopravvivono a
riavvii, ricostruzioni e aggiornamenti dell'immagine.

### Comandi di manutenzione

```powershell
docker compose logs -f qg
docker compose exec qg node dist/cli.js migrate
docker compose down
```

`docker compose down` ferma il container ma **non** cancella il volume dei dati.

## Deploy nell'homelab

Questa sezione si completa fase dopo fase (Nginx Proxy Manager, Nextcloud, backup e restore).
Le scelte già valide:

- **Dove:** sull'host Docker che hai già su Proxmox, oppure su una VM Debian dedicata (1 vCPU,
  1 GB RAM, 8–10 GB disco). Docker dentro un LXC funziona ma è sconsigliato da Proxmox.
- **Build:** la build del frontend può superare 1 GB di RAM. Su un server piccolo, costruisci
  l'immagine sul PC e trasferiscila:

  ```powershell
  docker compose build
  docker save quartier-generale:latest | ssh utente@server docker load
  ```

  Poi sul server, nella cartella con `docker-compose.yml` e `.env`: `docker compose up -d`.

- **Rete:** il container pubblica la porta solo su `127.0.0.1` (`QG_BIND`). Se Nginx Proxy
  Manager gira su un'altra macchina, usa `QG_BIND=0.0.0.0`, limita la porta col firewall e
  imposta `TRUST_PROXY` con l'IP di NPM.
- **Nginx Proxy Manager:** proxy host verso `http://<host>:3000`, certificato Let's Encrypt,
  "Force SSL" attivo, supporto WebSocket attivo; poi imposta `PUBLIC_URL=https://…` nel `.env`.

## Struttura

```
apps/api         Fastify, SQLite (Drizzle), job, CLI di manutenzione
apps/web         React + Vite (PWA)
packages/shared  schemi zod e tipi condivisi tra API e web
e2e              test Playwright
docs             specifica originale e piano di progetto
```
