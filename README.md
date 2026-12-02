# Quartier Generale (QG)

Centro di comando personale, mono-utente, per l'homelab: diario, calendario e to-do, drive su
Nextcloud, azioni in tempo reale, abitudini e ripasso. Una sola immagine Docker (Fastify + React
PWA + SQLite).

> **Stato:** Fasi 0–4 completate: login con 2FA, diario (con allegati), calendario con
> ricorrenze, to-do, notifiche (Web Push e ntfy), feed `.ics` e Drive su Nextcloud. Azioni,
> abitudini e ripasso arrivano nelle fasi successive — vedi [`docs/PIANO.md`](docs/PIANO.md).

> **Sicurezza:** il modo consigliato per raggiungere il sito da fuori casa è la VPN WireGuard;
> se lo esponi su internet, attiva la verifica in due passaggi.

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

## Calendario, notifiche e feed `.ics`

- **Notifiche push del browser:** Impostazioni → Notifiche → «Attiva le notifiche», su ogni
  dispositivo. Funzionano solo su HTTPS (o su `localhost`): da un indirizzo `http://192.168…`
  il browser non le permette. Su iPhone e iPad servono iOS 16.4+ e l'app aggiunta alla
  schermata Home (Condividi → «Aggiungi alla schermata Home»).
- **ntfy:** alternativa o aggiunta alle notifiche del browser. Indica server, argomento e (se
  l'argomento è protetto) un token, che viene salvato cifrato.
- **Promemoria:** vengono pianificati due giorni in anticipo e inviati entro 15 secondi
  dall'orario. Se il server è stato spento, quelli in ritardo di più di un'ora non vengono più
  mandati (sarebbero inutili).
- **Avvisi di sicurezza:** una notifica a ogni accesso da un browser mai visto e quando molti
  accessi falliti rallentano il login.
- **Feed `.ics`:** Impostazioni → Feed calendario. L'indirizzo viene mostrato una volta sola:
  copialo nel calendario del telefono. L'iPhone lo scarica dal telefono stesso (basta la VPN o
  la rete di casa); Google Calendar lo scarica dai suoi server, quindi funziona solo se il sito
  è raggiungibile da internet. `PUBLIC_URL` deve essere l'indirizzo con cui il telefono vede
  il sito.
- **`VAPID_SUBJECT`** (facoltativo nel `.env`): il contatto inviato ai servizi push. Se manca
  si usa `PUBLIC_URL` quando è un indirizzo HTTPS pubblico.

## Drive (Nextcloud)

1. In Nextcloud: Impostazioni personali → Sicurezza → «Crea nuova password per l'applicazione»
   (nome: QG). Copiala.
2. Nel `.env` di QG (non in chat): `NEXTCLOUD_URL` (l'indirizzo con cui il **server** di QG
   raggiunge Nextcloud, anche interno), `NEXTCLOUD_USER` e `NEXTCLOUD_APP_PASSWORD`. Poi
   `docker compose up -d`.
3. Apri **Drive**: vedi i tuoi file, carichi trascinandoli o con «Carica», crei cartelle,
   rinomini, sposti, elimini (finiscono nel cestino di Nextcloud), condividi con un link
   pubblico (scadenza e password facoltative).

- **File grandi:** il browser invia pezzi da 10 MiB che QG inoltra a Nextcloud senza tenerli in
  memoria (chunked upload v2). Se la connessione cade, il caricamento riprende da solo; se
  ricarichi la pagina, ricarica lo stesso file e riparte dai pezzi mancanti (entro 23 ore).
  Durante il caricamento lo schermo del telefono resta acceso.
- **Nginx Proxy Manager:** ogni pezzo è di 10 MiB. Se i caricamenti falliscono con «413», nella
  scheda _Advanced_ del proxy host aggiungi `client_max_body_size 20m;`.
- **Nextcloud spento:** il Drive lo dice subito e il resto del sito funziona; torna da solo appena
  Nextcloud risponde (controllo ogni 30 secondi).
- **Allegati del diario:** stanno in `/QG/Diario/Allegati/<voce>/` su Nextcloud. Quelli delle voci
  private sono cifrati (contenuto e nome) e si aprono solo con le voci private sbloccate.
  L'esportazione ZIP del diario contiene i testi, non gli allegati (che restano su Nextcloud).
- **Prova senza Nextcloud:** `pnpm preview` avvia anche un Nextcloud finto in memoria.

## Struttura

```
apps/api         Fastify, SQLite (Drizzle), job, CLI di manutenzione
apps/web         React + Vite (PWA)
packages/shared  schemi zod e tipi condivisi tra API e web
e2e              test Playwright
docs             specifica originale e piano di progetto
```
