# Specifica — Hub personale

> **Come usarlo:** crea una cartella vuota per il progetto, salva questo file dentro come `PROMPT.md`, apri l'assistente in quella cartella (meglio in plan mode) e scrivi:
> `Leggi PROMPT.md e parti dalla Fase 0.`
> Prima compila i campi `{{...}}` qui sotto, oppure lascia che sia l'assistente a chiederteli.

---

## Ruolo e obiettivo

Sei un senior full-stack engineer. Devi costruire **{{NOME_APP}}**: un'applicazione web personale, **mono-utente e protetta da password**, che uso ogni giorno come centro di comando. Contiene un calendario, un diario categorizzato, il caricamento file sul mio Nextcloud di casa, il monitoraggio delle azioni in tempo reale e alcuni moduli di supporto alla giornata. Gira nel mio homelab.

## Livello di impegno: il massimo

**Metti in questo progetto il massimo impegno possibile. Non mi importa quanto tempo ci metti: conta solo che il risultato sia eccellente.** Il tempo non è un vincolo, la qualità sì. In pratica:

- **Niente scorciatoie.** Nessun `TODO`, segnaposto, dato finto, funzione a metà o "lo sistemiamo dopo". Ogni funzionalità che consegni deve essere completa e funzionante davvero, casi limite compresi.
- **Pensa prima di scrivere.** Per ogni modulo ragiona su architettura, modello dei dati, casi limite, errori e sicurezza *prima* di toccare il codice. Se esistono più strade, valutale e scegli la migliore, non la più veloce.
- **Verifica tutto.** Dopo ogni parte importante esegui test, typecheck e lint. Avvia l'app e prova i flussi come farei io, da desktop e da mobile. Se qualcosa non va, correggilo prima di andare avanti.
- **Rileggi il tuo lavoro.** Alla fine di ogni fase fai una code review critica del codice scritto (leggibilità, duplicazioni, sicurezza, prestazioni, accessibilità) e rifattorizza dove serve.
- **Cura i dettagli dell'interfaccia.** Stati di caricamento, stati vuoti, messaggi d'errore, animazioni sobrie, responsive perfetto, dark mode coerente: deve sembrare un prodotto finito, non un prototipo.
- **Test seri.** Copri con test la logica importante (autenticazione, ricorrenze, ricerca, upload a chunk, calcoli del portafoglio, scheduling FSRS), non solo il caso felice.
- **Se trovi un modo migliore** di fare qualcosa rispetto a quanto scritto qui, proponimelo e spiegami il perché.

## Contesto su di me

- Sviluppatore full-stack junior (React/TypeScript/Vite, Node.js, Laravel/PHP).
- **Interfaccia in italiano**, codice, nomi e commenti in inglese.
- Homelab: Proxmox + Docker; reverse proxy **Nginx Proxy Manager** con DuckDNS e Let's Encrypt; VPN **WireGuard** (PiVPN); **Nextcloud già self-hosted**: è lui il mio "drive".
- Fuso orario `Europe/Rome`, località configurabile: usala per meteo e orari di borsa.

## Dati da compilare (chiedimeli se mancano)

| Campo | Valore |
|---|---|
| Nome app | `{{NOME_APP}}` |
| Dominio pubblico | `{{es. hub.miodominio.duckdns.org}}` |
| URL interno Nextcloud | `{{es. http://192.168.1.50:8080}}` |
| Utente Nextcloud | `{{utente}}` |
| Watchlist iniziale | `{{es. AAPL, NVDA, ENI.MI, ISP.MI, VWCE.DE}}` |
| Provider dati di mercato | `{{Finnhub di default}}` |

## Regole di lavoro

1. **Prima di scrivere codice**: leggi tutto il documento, fammi al massimo 5 domande su ciò che è davvero ambiguo, poi proponi un piano (architettura, schema DB, struttura cartelle, librerie) e **aspetta il mio OK**.
2. Crea un file di note del progetto con stack, comandi (`dev`, `test`, `build`, `migrate`), convenzioni e decisioni prese. Aggiornalo a ogni fase.
3. Lavora **per fasi**. Alla fine di ogni fase: test verdi, typecheck e lint puliti, commit git con messaggio chiaro, un breve elenco di cosa devo provare io. Poi **fermati** e aspetta.
4. Nessun segreto nel codice o nel frontend: tutto in `.env`, con un `.env.example` documentato.
5. Se non sei sicuro che una libreria o un'API funzioni ancora come la ricordi, controlla la documentazione ufficiale prima di usarla.
6. Preferisci soluzioni semplici e leggere: deve girare su un LXC/VM con poca RAM.
7. Il sito deve restare utilizzabile anche quando un servizio esterno (Nextcloud, provider di borsa) è giù: degrada con un messaggio chiaro, senza rompere il resto.

## Stack (default: proponi alternative solo con un motivo forte)

- **Monorepo pnpm**: `apps/web`, `apps/api`, `packages/shared` (schemi zod e tipi condivisi).
- **Frontend**: React + TypeScript + Vite, Tailwind CSS + shadcn/ui, TanStack Query, React Router. **PWA** installabile sul telefono (vite-plugin-pwa). Mobile-first, dark mode, scorciatoie da tastiera.
- **Backend**: Node.js + TypeScript + Fastify, validazione con zod.
- **Database**: SQLite (better-sqlite3) + Drizzle ORM con migrazioni; **FTS5** per la ricerca full-text. Un solo file DB su volume Docker.
- **Tempo reale verso il browser**: Server-Sent Events.
- **Test**: Vitest (backend e logica), Playwright per pochi e2e (login, nuova voce di diario, upload).
- **Deploy**: un solo container (Fastify serve anche la SPA buildata), `docker-compose.yml`, healthcheck, volume `/data`.

Tabelle indicative (rifinisci tu): `entries`, `categories`, `tags`, `entry_tags`, `entry_links`, `attachments`, `events`, `tasks`, `habits`, `habit_logs`, `cards`, `card_reviews`, `watchlist`, `positions`, `price_alerts`, `bookmarks`, `sessions`, `login_logs`, `settings`.

## Sicurezza (obbligatoria: il sito è esposto su internet)

- Mono-utente. La password esiste solo come **hash Argon2id** in `.env`; fornisci uno script `pnpm hash-password`.
- Sessione con cookie `httpOnly`, `Secure`, `SameSite=Strict`; "ricordami" (30 giorni) configurabile; logout e "esci da tutti i dispositivi".
- **2FA TOTP opzionale** con QR di configurazione e codici di recupero.
- **Rate limiting sul login** e blocco progressivo dopo tentativi falliti; registro accessi (data, IP, user agent, esito) visibile nelle impostazioni.
- Tutte le API dietro autenticazione. Header di sicurezza (CSP, X-Frame-Options, Referrer-Policy), protezione CSRF (SameSite + header custom), `noindex` per i motori di ricerca.
- `trustProxy` configurato per Nginx Proxy Manager, così log e rate limit vedono l'IP reale.
- Validazione di tutti gli input e dei file caricati; nessun dato sensibile negli URL.
- Nel README: consiglia di raggiungere il sito solo via VPN WireGuard oppure, se resta pubblico, con la 2FA attiva.

## Moduli

### 1. Home "Oggi" (pagina iniziale)

La dashboard deve essere **azionabile, non decorativa**: ogni widget porta a un'azione concreta.

- Data, ora e meteo (Open-Meteo, senza API key) per la località configurata.
- Impegni di oggi e domani; to-do in scadenza o scadute.
- Abitudini da spuntare oggi (modulo 6).
- "Da ripassare oggi": numero di schede in scadenza (modulo 7).
- Mini watchlist con variazione percentuale.
- **"Un anno fa oggi"**: voci di diario della stessa data negli anni precedenti.
- **Cattura rapida**: un campo che crea al volo una voce di diario (default), una to-do (`t: ...`) o un evento (`e: domani 18:00 ...`).
- Widget riordinabili e nascondibili dalle impostazioni.

### 2. Diario (il cuore del sito)

- **Voce** = titolo opzionale, corpo in Markdown (editor con anteprima, es. CodeMirror 6 o TipTap con supporto Markdown), data e ora, **una categoria principale**, **tag liberi**, **flag**, allegati.
- **Categorie gestite da me** (crea, modifica, elimina: nome, colore, icona, ordine). Precaricate: *Cose imparate (TIL)*, *Appunti*, *Nozioni*, *Racconti*, *Idee*, *Citazioni*, *Note generali*.
- **Tag**: estratti in automatico dagli `#hashtag` nel testo e aggiungibili a mano, con autocompletamento; tag gerarchici (`#scuola/reti`, `#homelab/proxmox`).
- **Flag**: ⭐ importante, 📌 fissata in alto, 🔁 da rivedere, 🔒 privata (contenuto nascosto finché non lo sblocco con la password).
- **Viste**: timeline giorno per giorno con scroll infinito, per categoria, per tag, heatmap stile GitHub delle voci per giorno.
- **Ricerca full-text** (FTS5) con filtri combinabili: categoria, tag, flag, intervallo di date. Filtri salvabili.
- Collegamenti tra voci con `[[titolo]]` e relativi backlink.
- **Template per categoria** (es. *Cose imparate*: Cosa ho imparato / Perché conta / Fonte).
- **Export ZIP** in Markdown con frontmatter YAML (compatibile con Obsidian) e **import** dallo stesso formato, senza perdite.
- Allegati salvati su Nextcloud (modulo 4) in `/{{NOME_APP}}/Diario/AAAA/MM/`, con anteprima delle immagini.

### 3. Calendario e to-do

- Viste mese, settimana, giorno e agenda (FullCalendar o Schedule-X), con drag&drop per spostare e ridimensionare.
- **Eventi**: titolo, descrizione, luogo, tutto il giorno, categoria con colore (Scuola, Lavoro, Personale, Homelab…), **ricorrenze RRULE** (es. lezioni serali lun-ven), promemoria.
- **To-do**: titolo, scadenza opzionale, priorità, progetto/etichetta, sottotask. Quelle con scadenza compaiono nel calendario.
- **Notifiche** dei promemoria via Web Push (PWA); in alternativa ntfy self-hosted, configurabile.
- **Feed `.ics` privato** (URL con token lungo e revocabile) da aggiungere al calendario del telefono.
- Più avanti (non ora): sync CalDAV bidirezionale con Nextcloud Calendar (es. libreria `tsdav`).

### 4. Drive (Nextcloud via WebDAV)

- Il backend parla con Nextcloud via WebDAV usando una **app password dedicata** (in `.env`, mai inviata al browser). Base: `/remote.php/dav/files/{user}/`.
- **Upload drag&drop** multiplo con barra di avanzamento. Il browser invia il file a chunk (es. 10 MB) all'API e l'API li inoltra con la **chunked upload v2** di Nextcloud (cartella `/remote.php/dav/uploads/{user}/{uuid}/`, chunk numerati, poi `MOVE` di `.file` verso la destinazione). Così si evitano i limiti di dimensione del proxy e i file non passano mai interi in RAM: usa gli stream.
- Ripresa degli upload interrotti e verifica della dimensione finale.
- **Browser delle cartelle** (PROPFIND): naviga, crea cartella, rinomina, sposta, elimina (va nel cestino di Nextcloud), scarica, anteprima di immagini e PDF; link di condivisione pubblica opzionale (OCS Share API).
- Cartelle di destinazione rapide configurabili (es. Scuola, Documenti, Foto, Diario).
- Se Nextcloud è offline, il modulo lo dice chiaramente e il resto del sito funziona.

### 5. Azioni in tempo reale

- **Watchlist** personalizzabile: aggiungi, rimuovi, riordina, ricerca simboli.
- **Architettura**: interfaccia astratta `MarketDataProvider` (`search`, `quote`, `history`, `subscribe`). Il backend tiene **una sola** connessione WebSocket verso il provider, mette in cache l'ultimo prezzo e lo inoltra ai browser via SSE. Le API key restano sul server.
- **Adapter**, in quest'ordine:
  1. **Finnhub** (default per i titoli USA): il piano gratuito offre WebSocket real-time per gli USA con un numero limitato di simboli (~50) e REST a ~60 chiamate/minuto.
  2. **yahoo-finance2** (non ufficiale) come fallback per Borsa Italiana ed Europa (`.MI`, ETF): polling ogni 60 secondi, dati ritardati, può rompersi senza preavviso, quindi gestisci gli errori e mostra il badge "ritardato".
  3. *(opzionale)* **Twelve Data**: piano gratuito con ~800 richieste/giorno e WebSocket solo in prova su pochi simboli.
  4. *(opzionale)* **Alpaca**: real-time gratuito solo dal feed IEX, max 30 simboli in WebSocket, solo USA.
  5. *(futuro, a pagamento)* **EODHD** per il real-time su Milano.
- Per ogni titolo: prezzo, variazione assoluta e percentuale, sparkline intraday, stato del mercato (aperto / chiuso / pre / post, in ora italiana), **badge "real-time" o "ritardato"** e nome del provider.
- Dettaglio titolo con grafico storico (1G / 1S / 1M / 1A / 5A), es. con `lightweight-charts`.
- **Portafoglio**: posizioni (quantità, prezzo medio di carico, valuta) → valore, P/L giornaliero e totale, conversione EUR/USD.
- **Avvisi di prezzo** (sopra/sotto soglia, variazione %) con notifica push.
- Rispetta i rate limit (coda + backoff esponenziale) e riconnetti in automatico il WebSocket.
- Disclaimer visibile: dati solo informativi, nessun consiglio finanziario.

### 6. Abitudini

- Abitudini giornaliere o settimanali con obiettivo, check rapido, streak, heatmap e percentuale di costanza.

### 7. Ripasso (spaced repetition)

- Da qualunque voce delle categorie *Cose imparate* e *Nozioni* posso creare schede domanda/risposta (anche più schede per voce) o cloze (`{{c1::...}}`).
- Scheduling con l'algoritmo **FSRS** tramite la libreria `ts-fsrs`; sessione di ripasso con valutazione Again / Hard / Good / Easy e statistiche.
- Filtro per tag (es. ripassare solo `#scuola/reti` prima di una verifica).

### 8. Extra (ultima fase: chiedimi quali fare)

- **Bookmark / leggi-dopo**: salvo un link e il sito estrae titolo e anteprima; tag e stato "letto".
- **Stato homelab**: check HTTP/ping dei miei servizi (Nextcloud, Immich, Nginx Proxy Manager…) e, opzionale, stato del nodo Proxmox tramite token API in sola lettura.
- **Spese rapide**: importo, categoria, nota; riepilogo mensile.
- **API di cattura** con token personale (`POST /api/capture`) per Comandi Rapidi iOS, Tasker o un bot Telegram.
- **Ricerca globale** `Ctrl+K` su diario, eventi, to-do, file e bookmark.

### Trasversali

- **Backup automatico notturno** del DB SQLite (`VACUUM INTO`) caricato su Nextcloud, con rotazione (7 giornalieri, 4 settimanali) e procedura di restore documentata.
- **Impostazioni**: password, 2FA, sessioni attive, registro accessi, categorie, widget della Home, provider di mercato, notifiche, export completo dei dati (JSON + Markdown).
- Accessibilità di base, stati vuoti curati, messaggi d'errore in italiano comprensibili.

## Fasi e criteri di accettazione

| Fase | Contenuto | Fatto quando… |
|---|---|---|
| **0 — Piano** | Domande, piano approvato, file di note del progetto, scaffolding monorepo, Docker che parte | `docker compose up` mostra una pagina di prova e i test girano |
| **1 — Login e guscio** | Login/logout, rate limit, sessioni, TOTP opzionale, layout (sidebar desktop, bottom bar mobile), Home vuota, PWA | Nessuna pagina o API è raggiungibile senza login; dopo 5 tentativi sbagliati vengo bloccato; il sito si installa sul telefono |
| **2 — Diario** | Modulo 2 completo | Creo una voce con categoria, 2 tag e un flag; la ritrovo con ricerca testuale + filtro tag; esporto lo ZIP e lo reimporto senza perdite |
| **3 — Calendario e to-do** | Modulo 3, feed `.ics`, notifiche | Un evento ricorrente lun-ven appare in tutte le viste; il promemoria arriva come notifica; il feed `.ics` si importa nel calendario del telefono |
| **4 — Drive** | Modulo 4 | Carico un file da 2 GB dal telefono con barra di avanzamento e lo trovo in Nextcloud nella cartella giusta; con Nextcloud spento il resto del sito funziona |
| **5 — Azioni** | Modulo 5 | Un ticker USA si aggiorna senza ricaricare la pagina; un titolo `.MI` mostra "ritardato"; un avviso di prezzo fa partire la notifica |
| **6 — Home, abitudini, ripasso, backup** | Moduli 1, 6, 7 e backup | La Home mostra dati reali da tutti i moduli; il backup notturno compare su Nextcloud e il restore funziona |
| **7 — Extra** | Quelli che sceglierò dal modulo 8 | Da definire insieme |

## Deploy (da documentare nel README)

- `docker-compose.yml`, variabili `.env`, primo avvio, generazione dell'hash della password.
- Proxy host su Nginx Proxy Manager con certificato Let's Encrypt; supporto WebSocket attivo e **buffering disattivato per gli SSE** (header `X-Accel-Buffering: no`).
- Come creare l'app password su Nextcloud e quali cartelle userà il sito.
- Backup, restore e aggiornamento a una nuova versione.

**Inizia dalla Fase 0.**
