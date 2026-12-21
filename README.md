# QG · Quartier Generale

Centro di comando personale, mono-utente, per l'homelab: diario, calendario e to-do, drive su
Nextcloud, azioni in tempo reale, abitudini e ripasso. Una sola immagine Docker (Fastify + React
PWA + SQLite).

> **Stato:** Fasi 0–5 completate: login con 2FA, diario (con allegati), calendario con
> ricorrenze, to-do, notifiche (Web Push e ntfy), feed `.ics`, Drive su Nextcloud e mercati
> (watchlist, portafoglio, avvisi). Home, abitudini, ripasso e backup arrivano nella Fase 6 —
> vedi [`docs/PIANO.md`](docs/PIANO.md).

> **Sicurezza:** il modo consigliato per raggiungere il sito da fuori casa è la VPN WireGuard;
> se lo esponi su internet, attiva la verifica in due passaggi.

## Requisiti

- **Sviluppo:** Node.js 24 o superiore (consigliato 26 LTS), pnpm 12 (`npm i -g pnpm@12`), Git.
- **Produzione:** Docker con Docker Compose v2 (su Windows: Docker Desktop con WSL2).

## Sviluppo locale

```powershell
pnpm install
Copy-Item .env.example .env
pnpm generate-secret
pnpm dev
```

`pnpm generate-secret` stampa la riga `QG_SECRET_KEY=…` da copiare nel `.env` prima di avviare. Al
primo avvio il codice per creare l'account compare nel terminale di `pnpm dev`.

- Web app: <http://localhost:5173> (Vite, con ricaricamento automatico)
- API: <http://localhost:3000> (Vite le inoltra le chiamate a `/api`)

Altri comandi utili: `pnpm test`, `pnpm lint`, `pnpm typecheck`, `pnpm build`, `pnpm preview`
(la build di produzione su <http://localhost:4173>), `pnpm e2e`, e `pnpm check` per eseguirli tutti.

## Avvio con Docker

1. Crea la configurazione e controlla i valori (sono commentati riga per riga):

   ```powershell
   Copy-Item .env.example .env
   ```

   Per una prova sul PC lascia `PUBLIC_URL=http://localhost:3000`. L'unico valore da riempire è
   `QG_SECRET_KEY`: questo comando lo genera, poi copia la riga nel `.env`.

   ```powershell
   docker compose run --rm qg node dist/cli.js generate-secret
   ```

2. Costruisci e avvia:

   ```powershell
   docker compose up -d --build
   ```

3. Apri <http://localhost:3000>: al primo avvio compare **Crea il tuo account**. Scegli la
   password e inserisci il codice di configurazione, che il server scrive nei suoi log (così
   nessun altro può creare l'account al posto tuo):

   ```powershell
   docker compose logs qg
   ```

   Il codice cambia a ogni riavvio e non serve più dopo aver creato l'account. Lo stato del
   container:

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

## Installare QG sui dispositivi

Una guida per ciascuno (iPhone, Android, Windows, Mac, Fire TV Stick, altre TV) in
[docs/installazione](docs/installazione/README.md).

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

## Mercati

- **Fonti:** Yahoo Finance per tutte le borse (Milano `.MI`, Xetra `.DE`, USA…), con prezzi
  ritardati di circa 15 minuti, storico e ricerca. Con `FINNHUB_API_KEY` nel `.env` (piano
  gratuito di finnhub.io) i titoli USA arrivano **in tempo reale** da un unico WebSocket
  condiviso. Lo storico arriva sempre da Yahoo: le candele di Finnhub sono a pagamento.
- **Badge:** «Tempo reale», «Ritardato» oppure «Non aggiornato» (il provider non risponde e
  vedi l'ultimo prezzo noto, che sopravvive anche ai riavvii).
- **Stato delle borse:** dal provider e, come riserva, da un calendario locale con orari e
  festività di Wall Street, Borsa Italiana e Xetra (orari mostrati in ora italiana).
- **Portafoglio:** quantità e prezzo medio, valori in euro con i cambi di riferimento BCE
  (Frankfurter, senza chiave); calcoli in decimale, al centesimo.
- **Avvisi di prezzo:** sopra/sotto una soglia o variazione giornaliera in %, con notifica
  (stessi canali dei promemoria). «Ripeti» li riattiva dopo che la condizione torna falsa.
- **Prezzi in diretta:** una sola connessione SSE per scheda (`/api/stream`). Dietro Nginx
  Proxy Manager funziona senza impostazioni extra (QG invia `X-Accel-Buffering: no`).
- Dati solo informativi, non consulenza finanziaria.

## Home, abitudini e ripasso

- **Oggi** (pagina iniziale): cattura rapida, meteo (Open-Meteo, senza chiave; località in
  `WEATHER_LOCATION`/`WEATHER_LATITUDE`/`WEATHER_LONGITUDE`), impegni di oggi e domani, to-do in
  scadenza, abitudini da spuntare, schede da ripassare, mercati in diretta e «Un anno fa oggi».
  Quali riquadri vedere e in che ordine: Impostazioni → Home.
- **Cattura rapida:** senza prefisso diventa una voce di diario (categoria «Appunti»);
  `t: domani 18:00 chiama Marco` crea un to-do, `e: ven 9-11 verifica` un evento. Capisce oggi,
  domani, dopodomani, i giorni della settimana, `12/12` e `24 dicembre`.
- **Abitudini:** giornaliere (su alcuni giorni, anche più volte al giorno) o settimanali (N volte
  a settimana, da lunedì a domenica). Serie, record, costanza degli ultimi 30 giorni / 12
  settimane e storico dell'anno; un giorno dimenticato si segna dalla striscia degli ultimi 7.
- **Ripasso:** schede «domanda e risposta» o «testo con lacune» (`{{c1::parola}}`, una scheda per
  lacuna) create dalle voci delle categorie con il ripasso attivo (mai dalle voci 🔒). Algoritmo
  FSRS (ts-fsrs): nuove schede al giorno e ritenzione desiderata in Impostazioni → Ripasso.
  Durante il ripasso: spazio mostra la risposta, 1–4 valuta, Z annulla l'ultima.

## Backup e ripristino

Ogni notte alle 03:30 QG copia il database (`VACUUM INTO`, a caldo), lo verifica, lo comprime e
lo carica su Nextcloud in `/QG/Backup`: 7 copie giornaliere, 4 settimanali (domenica) e le ultime
5 manuali. Se il server era spento, il backup recupera da solo entro qualche ora; se fallisce
arriva una notifica. L'ultima copia resta anche nel volume dei dati (`/data/backups`). Elenco,
download e «Esegui un backup ora» sono in Impostazioni → Backup. I file del Drive sono già su
Nextcloud e non fanno parte del backup.

Per ripristinare (sul server, nella cartella di QG):

```powershell
docker compose stop qg
docker compose run --rm qg node dist/cli.js restore --elenco
docker compose run --rm qg node dist/cli.js restore --nextcloud --conferma
docker compose start qg
```

`--nextcloud nome-del-file` sceglie un backup preciso, `--locale` usa la copia nel volume (se
Nextcloud non risponde), oppure si passa il percorso di un file `.sqlite.gz`. Senza `--conferma`
il comando dice solo cosa farebbe. Il database sostituito resta accanto come
`qg.db.before-restore-<data>`; le migrazioni mancanti si applicano al riavvio.

## Segnalibri, spese, homelab e ricerca

- **Segnalibri** (`/segnalibri`): incolla un link (anche nella cattura veloce della Home, con
  `#tag`); QG legge titolo, descrizione e immagine della pagina. Per sicurezza non apre mai
  indirizzi della rete di casa (192.168.x, localhost…), nemmeno dopo un reindirizzamento.
- **Spese** (`/spese`): importi in euro scritti all'italiana (`12,50`), categorie libere,
  riepilogo del mese e confronto con il precedente. Dalla Home: `s: 4,50 cibo caffè`,
  `s: ieri 32 benzina`.
- **Homelab** (`/homelab`): aggiungi i servizi da controllare ogni minuto (`https://…` oppure
  `tcp://host:porta`); dopo due controlli falliti di fila arriva una notifica, e un'altra quando
  il servizio torna. Con le variabili `PROXMOX_*` del `.env` (token di sola lettura, istruzioni
  in `.env.example`) la pagina mostra anche CPU, memoria, disco e container del nodo.
- **Cattura esterna** (Impostazioni → Cattura esterna): crea un token per dispositivo e usalo
  da un Comando rapido dell'iPhone o da uno script:

  ```sh
  curl -X POST https://qg.example/api/capture     -H "Authorization: Bearer qgc_…" -H "Content-Type: application/json"     -d '{"text": "t: domani comprare il latte"}'
  ```

  Il token può solo aggiungere (stessa sintassi della cattura veloce) e si revoca da lì.

- **Ricerca globale**: `Ctrl+K` (`⌘K` sul Mac) o il pulsante «Cerca…» cerca in diario,
  calendario, to-do, file di Nextcloud e segnalibri, e porta alle pagine.

## Struttura

```
apps/api         Fastify, SQLite (Drizzle), job, CLI di manutenzione
apps/web         React + Vite (PWA)
packages/shared  schemi zod e tipi condivisi tra API e web
e2e              test Playwright
docs             specifica originale e piano di progetto
```
