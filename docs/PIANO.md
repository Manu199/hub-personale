# QG · Quartier Generale — Piano di progetto

> Stato: **approvato il 01/12/2026** · redatto il 01/12/2026
> Le scelte emerse durante lo sviluppo (ESLint 10 + jsx-a11y-x, `PUBLIC_URL` anticipato) sono nel registro decisioni di `CLAUDE.md`.
> Versioni delle librerie verificate sul registro npm il 01/12/2026.

---

## 1. Decisioni prese con te

| Tema     | Decisione                                                                                                                                                                         |
| -------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Nome     | **QG · Quartier Generale**, abbreviato **QG** (nome breve della PWA, cartella Nextcloud `/QG/…`, scope dei pacchetti `@qg/*`)                                                     |
| Password | **Cambiabile dal sito.** L'hash in `.env` serve solo al primo avvio; dopo un cambio dalle Impostazioni vale l'hash nel DB. Comando di reset da terminale per quando la dimentichi |
| Voci 🔒  | **Cifrate sul disco** con una passphrase separata dalla password di login (dettagli al §5)                                                                                        |
| Docker   | Installi **Docker Desktop** su questo PC: verifico immagine, healthcheck e volume a ogni fase                                                                                     |

## 2. Dove mi discosto dal prompt (e perché)

1. **TypeScript 6.0, non 7.** TS 7 (il compilatore nativo in Go) è uscito, ma `typescript-eslint` supporta solo `<6.1`: con TS 7 perderemmo il lint basato sui tipi, che è quello che trova i bug veri. Passiamo a TS 7 quando `typescript-eslint` lo supporterà.
2. **Drizzle 0.45 (stabile), non 1.0.** La 1.0 è ancora in RC; i formati delle migrazioni cambiano. Aggiorniamo quando esce stabile.
3. **Node 26 LTS nel container.** Al 01/12/2026 Node 26 è LTS attiva, Node 24 è in manutenzione. Il tuo Node 24 locale va bene (`engines: >=24`); passare a 26 è consigliato ma non obbligatorio.
4. **Editor: CodeMirror 6, non TipTap.** Con CodeMirror il Markdown _è_ il formato salvato: l'export/import verso Obsidian è senza perdite per costruzione. TipTap converte avanti e indietro tra HTML e Markdown e perde dettagli come spazi, `[[link]]`, `{{c1::…}}` e sintassi non standard. Anteprima affiancata su desktop, a schede su mobile, con evidenziazione di `#tag`, `[[link]]` e cloze.
5. **Calendario: FullCalendar (MIT).** Viste, drag&drop e plugin `rrule` sono tutti gratuiti. La v7 è appena uscita con una struttura nuova dei pacchetti: nella Fase 3 verifico la sua API sulla documentazione e, se è acerba, uso la 6.1.
6. **Ricorrenze calcolate sul server, in un solo punto.** Lo stesso codice serve calendario, Home, feed `.ics` e promemoria, quindi non possono dare risultati diversi. Le eccezioni ("modifica solo questa occorrenza", "elimina solo questa") stanno in una tabella dedicata. Il modello (UID, `RECURRENCE-ID`, `EXDATE`, `SEQUENCE`) è già quello di iCalendar, così il sync CalDAV futuro non richiede migrazioni dolorose. Test espliciti sui cambi d'ora (29/03 e 25/10).
7. **Una sola connessione SSE per scheda**, che trasporta tutto: prezzi, notifiche, stato di Nextcloud, avanzamento dei job. Con HTTP/1.1 il browser tiene al massimo 6 connessioni per dominio: una SSE per modulo le esaurirebbe.
8. **Feed `.ics`: unica eccezione a "nessun dato sensibile negli URL".** I calendari del telefono non sanno inviare header, quindi il token deve stare nell'URL. Mitigazioni: 256 bit casuali, salvato solo come hash, revocabile, in sola lettura, opzione per nascondere descrizione e luogo.
9. **Nextcloud con circuit breaker.** Quando Nextcloud non risponde, il modulo Drive risponde subito "Nextcloud non raggiungibile" invece di far aspettare 30 secondi di timeout; un controllo periodico lo rimette in linea da solo.
10. **Cestino di 30 giorni** per voci, eventi e to-do eliminati. Non era nel prompt, ma un clic sbagliato sul diario di anni non deve essere irreparabile.
11. **Calcoli del portafoglio in decimale** (`big.js`, ~6 KB), non con i `float`: niente `0,1 + 0,2 = 0,30000000000000004` su P/L e cambi. Cambio EUR/USD dalla BCE (Frankfurter, senza chiave).
12. **Stato del mercato dal provider** (Yahoo `marketState`, Finnhub `market-status`), con un calendario locale di orari e festività di NYSE, Borsa Italiana e Xetra come riserva.
13. **Job interni (croner), niente Redis né code esterne.** Backup, promemoria, avvisi di prezzo e pulizie girano nel processo. I promemoria passano da una tabella con `sent_at`, così un riavvio non ne perde né ne duplica.
14. **Proposta extra (Fase 3):** una notifica push a ogni accesso riuscito da un dispositivo nuovo.

## 3. Architettura

```
 Telefono / PC (PWA React)
        │  HTTPS (Let's Encrypt)
        ▼
 Nginx Proxy Manager ── WebSocket on, buffering off per SSE, X-Forwarded-For
        │  HTTP rete interna
        ▼
 ┌──────────── container "qg" (Node 26, ~100-150 MB RAM) ─────────────┐
 │ Fastify                                                             │
 │  ├─ /api/*            API JSON (auth obbligatoria, zod in/out)      │
 │  ├─ /api/stream       SSE multiplexato                              │
 │  ├─ /ics/:token.ics   feed calendario (token revocabile)            │
 │  └─ /*                SPA buildata (fallback a index.html)          │
 │ Job (croner): backup notturno · promemoria · avvisi · pulizie       │
 │ SQLite (better-sqlite3, WAL) ── /data/qg.db                         │
 └───────┬───────────────┬──────────────────┬───────────────┬──────────┘
         ▼               ▼                  ▼               ▼
   Nextcloud        Finnhub WS/REST     Open-Meteo     Web Push / ntfy
   WebDAV + OCS     Yahoo (polling)
```

**Strati del backend:** `routes` (HTTP + validazione zod) → `service` (logica, il più possibile pura e testabile) → `repo` (Drizzle). Ogni integrazione esterna sta dietro un'interfaccia (`NextcloudClient`, `MarketDataProvider`, `Notifier`, `WeatherClient`) con un'implementazione finta per i test.

**SQLite:** WAL, `synchronous=NORMAL`, `foreign_keys=ON`, `busy_timeout=5000`, `PRAGMA optimize` periodico; migrazioni applicate all'avvio e con `pnpm migrate`.

**Tempo:** istanti salvati in UTC (millisecondi), date "tutto il giorno" come `AAAA-MM-GG`, visualizzazione in `Europe/Rome` (`date-fns` + `@date-fns/tz`). Per heatmap e "un anno fa oggi" salvo anche la data locale, così le query non devono convertire fusi.

## 4. Sicurezza

- **Login:** `POST /api/auth/login` → se la 2FA è attiva risponde "serve il codice" con un token temporaneo (5 minuti) → `POST /api/auth/totp` con codice TOTP o codice di recupero.
- **Password:** Argon2id (`@node-rs/argon2`, binari precompilati, niente node-gyp). Ordine di precedenza: hash nel DB, altrimenti `QG_PASSWORD_HASH` da `.env`. Il cambio dalle Impostazioni chiede la password attuale (e il TOTP se attivo) e chiude tutte le altre sessioni. Reset da terminale: `docker compose exec qg node cli.js reset-password` (c'è anche `disable-2fa`).
- **Sessioni:** token casuale di 256 bit nel cookie `__Host-qg_session` (`HttpOnly`, `Secure`, `SameSite=Strict`, `Path=/`); nel DB c'è solo il suo SHA-256. "Ricordami" = 30 giorni a scadenza scorrevole (configurabile), altrimenti cookie di sessione con scadenza per inattività. Elenco dispositivi, chiusura singola, "esci da tutti i dispositivi".
- **2FA TOTP:** segreto cifrato nel DB (AES-256-GCM con `QG_SECRET_KEY`), QR generato sul server, attivazione solo dopo aver confermato un codice, 10 codici di recupero monouso (salvati come hash), protezione dal riuso dello stesso codice.
- **Blocco progressivo per IP:** 5 errori in 15 minuti → blocco di 15 minuti, poi 30 min, 1 h… fino a 24 h; il successo azzera. Stato salvato nel DB (un riavvio non lo azzera). Come rete di sicurezza globale: oltre 50 errori/ora da qualunque IP rallento tutti i login e ti mando una notifica, senza bloccare l'account (altrimenti chiunque potrebbe chiudere fuori anche te).
- **Registro accessi:** data, IP reale, user agent, esito (ok, password errata, TOTP errato, bloccato). Visibile e filtrabile nelle Impostazioni.
- **CSRF:** `SameSite=Strict` + header obbligatorio `X-QG-Request` sui metodi che modificano (un form di un altro sito non può impostarlo senza un preflight CORS, che non autorizziamo mai) + controllo di `Origin` contro `PUBLIC_URL`.
- **Header:** CSP restrittiva (`script-src 'self'`, niente script inline, `frame-ancestors 'none'`, `object-src 'none'`, `base-uri 'none'`), `X-Frame-Options: DENY`, `Referrer-Policy: no-referrer`, `Permissions-Policy`, COOP, `X-Robots-Tag: noindex, nofollow` + `robots.txt` + meta `noindex`.
- **trustProxy:** fidato solo l'IP o la subnet di NPM (`TRUST_PROXY` in `.env`), non `true`: altrimenti chi raggiunge direttamente la porta potrebbe falsificare `X-Forwarded-For`.
- **Eccezioni pubbliche, motivate:** `/api/health` (risponde solo `{status:"ok"}` per l'healthcheck; i dettagli stanno dietro login), login, `/ics/:token`.
- **Container:** utente non-root, filesystem in sola lettura tranne `/data` e `/tmp`, `no-new-privileges`, `cap_drop: ALL`.
- **Dipendenze:** pnpm esegue gli script di installazione solo dei pacchetti in allowlist (`better-sqlite3`, `@node-rs/argon2`…); lockfile committato.
- **Log:** pino con redazione di cookie, header di autorizzazione e password.

## 5. Voci private 🔒 cifrate

**Cosa protegge:** il contenuto è illeggibile nel file del DB, nei backup su Nextcloud e negli export. **Cosa non protegge:** un server compromesso _mentre il diario è sbloccato_, perché in quel momento la chiave sta nella sua memoria. La cifratura lato browser proteggerebbe anche da quello, ma renderebbe molto più fragili export, import e allegati: non ne vale la pena in un homelab mono-utente.

- **Schema a busta:** una chiave dati casuale (DEK, 256 bit) cifra le voci. La DEK è salvata due volte, cifrata:
  1. con una chiave derivata dalla **passphrase** (Argon2id, 64 MiB);
  2. con una **chiave di recupero** casuale, mostrata una sola volta al momento della configurazione (da stampare o salvare nel password manager).

  Cambiare passphrase vuol dire ricifrare solo la DEK, non tutte le voci. Se perdi sia la passphrase sia la chiave di recupero, le voci private sono perse: la UI lo dice chiaramente prima di attivare la funzione.

- **Sblocco:** inserisci la passphrase → la DEK resta solo in RAM, legata alla tua sessione, per 10 minuti di inattività (configurabile). Si richiude al logout, alla scadenza, al riavvio o con il pulsante "Blocca".
- **Cosa viene cifrato:** titolo e corpo (AES-256-GCM, nonce casuale, con l'identificativo della voce come dato autenticato, così un blob non può essere spostato su un'altra voce). Restano in chiaro data, categoria, flag e tag _manuali_ (la UI lo segnala). Gli `#hashtag` e i `[[link]]` scritti nel testo di una voce privata non vengono estratti, altrimenti finirebbero in chiaro.
- **Allegati delle voci private:** cifrati a blocchi da 64 KiB prima dell'upload su Nextcloud, con nome file casuale (il nome originale sta nel payload cifrato); decifrati in streaming per anteprima e download.
- **Ricerca:** niente indice FTS sul contenuto privato. Da sbloccato, la ricerca decifra le voci private in memoria e le confronta (per qualche centinaio di voci richiede millisecondi); nessun indice in chiaro finisce sul disco.
- **Export/import:** da bloccato, le voci private vengono esportate cifrate e reimportate identiche; da sbloccato, puoi scegliere di esportarle in chiaro, con una conferma esplicita.

## 6. Stack (versioni attuali)

| Area        | Scelta                                                                        | Versione                     |
| ----------- | ----------------------------------------------------------------------------- | ---------------------------- |
| Runtime     | Node.js LTS (container)                                                       | 26.x                         |
| Monorepo    | pnpm workspaces                                                               | 12.x                         |
| Linguaggio  | TypeScript                                                                    | 6.0.x                        |
| Backend     | Fastify · `@fastify/helmet` · `cookie` · `rate-limit` · `static` · `compress` | 5.12 · 13 · 11 · 11 · 11 · 9 |
| Validazione | zod · fastify-type-provider-zod                                               | 4.6 · 7.0                    |
| DB          | better-sqlite3 · drizzle-orm · drizzle-kit                                    | 13.2 · 0.45 · 0.31           |
| Frontend    | React · Vite · React Router · TanStack Query                                  | 19.3 · 8.4 · 8.5 · 5.108     |
| UI          | Tailwind CSS · shadcn/ui (Radix) · lucide-react · sonner                      | 4.3 · CLI 4.23               |
| PWA         | vite-plugin-pwa (`injectManifest`: service worker nostro per le push)         | 2.0                          |
| Editor      | CodeMirror 6 (`@uiw/react-codemirror`, `@codemirror/lang-markdown`)           | 4.25 · 6.5                   |
| Calendario  | FullCalendar (+ `rrule`)                                                      | 7.1 o 6.1 (vedi §2.5)        |
| Grafici     | lightweight-charts                                                            | 5.3                          |
| Borsa       | Finnhub (WS + REST) · yahoo-finance2                                          | — · 4.0                      |
| Ripasso     | ts-fsrs                                                                       | 6.0                          |
| Sicurezza   | @node-rs/argon2 · otplib · qrcode                                             | 2.2 · 13.6 · 1.5             |
| Notifiche   | web-push (VAPID) · ntfy (HTTP)                                                | 4.0                          |
| Job         | croner                                                                        | 11.0                         |
| ZIP         | fflate (streaming, leggerissimo)                                              | 0.8                          |
| Test        | Vitest · Testing Library · Playwright                                         | 5.1 · — · 1.65               |
| Qualità     | ESLint (flat config) · typescript-eslint · Prettier                           | 10.16 · 8.74 · 3.10          |
| Build API   | tsup (bundle unico; restano esterni solo i moduli nativi)                     | 9.0                          |

## 7. Modello dati (SQLite)

Chiavi primarie `INTEGER` (alias del rowid: stabili anche dopo `VACUUM`, necessarie per l'FTS5 a contenuto esterno). Le entità che escono dal sistema (voci, eventi, to-do) hanno in più un `uid` UUIDv7, stabile tra export, import e il futuro CalDAV. Le colonne sotto sono quelle principali.

**Sistema e accesso**

- `settings` — `key` PK, `value` JSON, `updated_at` (widget della Home, cartelle rapide, provider, canali di notifica, durata "ricordami"…)
- `auth_state` (riga unica) — `password_hash?`, `password_changed_at`, `session_epoch`, `totp_secret_enc?`, `totp_enabled_at?`, `totp_last_counter`
- `recovery_codes` — `code_hash`, `used_at?`
- `sessions` — `id` (SHA-256 del token), `created_at`, `last_seen_at`, `expires_at`, `remember`, `ip`, `user_agent`, `epoch`
- `login_logs` — `at`, `ip`, `user_agent`, `outcome`, `detail`
- `login_throttle` — `ip` PK, `failures`, `window_start`, `locked_until`, `lock_level`
- `push_subscriptions` — `endpoint` UNIQUE, `p256dh`, `auth`, `user_agent`, `last_ok_at`, `fail_count`
- `backups` — `started_at`, `finished_at`, `kind` (giornaliero/settimanale/manuale), `remote_path`, `size`, `status`, `error`

**Diario**

- `categories` — `name`, `slug` UNIQUE, `color`, `icon`, `sort_order`, `template_md`, `srs_enabled` (attivo di default su _Cose imparate_ e _Nozioni_)
- `entries` — `uid`, `title?`, `body_md?`, `occurred_at`, `local_date`, `category_id`, `is_important`, `is_pinned`, `needs_review`, `is_private`, `enc_payload?` (BLOB), `created_at`, `updated_at`, `deleted_at?`
- `entries_fts` — FTS5 a contenuto esterno su `title`, `body_md`; tokenizer `unicode61 remove_diacritics 2`, indici di prefisso; sincronizzato da trigger
- `tags` — `path` UNIQUE senza distinzione maiuscole (`scuola/reti`); la gerarchia si ricava dal percorso, e filtrare per `scuola` include `scuola/*`
- `entry_tags` — `entry_id`, `tag_id`, `source` (`inline`/`manual`)
- `entry_links` — `source_id`, `target_title`, `target_id?` (si risolve quando nasce o viene rinominata la voce di destinazione; i titoli ambigui si disambiguano nella UI)
- `attachments` — `entry_id`, `nc_path`, `file_name`, `mime`, `size`, `width?`, `height?`, `encrypted`
- `saved_filters` — `name`, `filter_json`, `sort_order`
- `vault` (riga unica) — `kdf_salt`, `kdf_params`, `dek_wrapped_pass`, `dek_wrapped_recovery`, `created_at`

**Calendario e to-do**

- `calendars` — `name`, `color`, `sort_order` (Scuola, Lavoro, Personale, Homelab…; un domani ognuno corrisponderà a un calendario CalDAV)
- `events` — `uid`, `calendar_id`, `title`, `description`, `location`, `all_day`, `start_at?`/`end_at?` oppure `start_date?`/`end_date?`, `tz`, `rrule?`, `exdates` JSON, `reminders` JSON (minuti prima), `sequence`, `deleted_at?`
- `event_overrides` — `event_id`, `recurrence_id`, `cancelled`, campi modificati della singola occorrenza
- `tasks` — `uid`, `parent_id?` (sottotask), `title`, `notes`, `due_date?`, `due_at?`, `priority` (0-3), `project?`, `completed_at?`, `sort_order`, `reminders` JSON, `deleted_at?`
- `reminder_queue` — `source_type`, `source_id`, `occurrence_key`, `fire_at`, `sent_at?`, `attempts` (UNIQUE sulla combinazione: invio idempotente)
- `ics_feeds` — `token_hash` UNIQUE, `name`, `include_tasks`, `hide_details`, `last_access_at`, `revoked_at?`

**Drive**

- `uploads` — `id` (UUID, coincide con la cartella di upload su Nextcloud), `dest_path`, `file_name`, `size`, `chunk_size`, `chunk_count`, `received` (bitmap), `fingerprint` (nome + dimensione + data di modifica, per riprendere dopo un ricaricamento della pagina), `status`, `error`, `expires_at`

**Borsa**

- `watchlist` — `symbol` UNIQUE, `name`, `exchange`, `currency`, `sort_order`
- `positions` — `symbol`, `quantity`, `avg_price`, `currency` (decimali salvati come testo), `note`
- `price_alerts` — `symbol`, `kind` (sopra/sotto/variazione %), `threshold`, `active`, `last_triggered_at`, `rearm`
- `quote_snapshots` — `symbol` PK, `price`, `prev_close`, `market_state`, `provider`, `delayed`, `as_of` (l'ultimo prezzo noto sopravvive a riavvii e provider giù)

**Abitudini e ripasso**

- `habits` — `name`, `icon`, `color`, `frequency` (giornaliera/settimanale), `target`, `weekdays` (maschera), `sort_order`, `archived_at?`
- `habit_logs` — `habit_id` + `date` PK, `count`
- `cards` — `entry_id`, `kind` (`basic`/`cloze`), `front`, `back`, `cloze_ord`, campi FSRS (`due`, `stability`, `difficulty`, `elapsed_days`, `scheduled_days`, `learning_steps`, `reps`, `lapses`, `state`, `last_review`), `suspended`
- `card_reviews` — `card_id`, `rating`, `review_at`, `duration_ms`, e lo stato FSRS precedente (per statistiche e annullamento)

**Fase 7 (dopo che avrai scelto):** `bookmarks`, `expenses`, `capture_tokens`, `services`.

## 8. API (bozza dei gruppi)

`/api/auth/*` (login, totp, logout, logout-all, sessioni, password, setup 2FA, codici di recupero, registro accessi) · `/api/stream` (SSE) · `/api/diary/*` (voci con paginazione a cursore e filtri, ricerca, categorie, tag con autocompletamento, heatmap, un-anno-fa, backlink, filtri salvati, vault, allegati, export/import) · `/api/calendar/*` · `/api/tasks/*` · `/ics/:token.ics` · `/api/drive/*` (elenco, crea cartella, rinomina, sposta, elimina, scarica, anteprima, condividi, `uploads/*`) · `/api/market/*` (ricerca, quotazioni, storico, watchlist, posizioni, avvisi) · `/api/habits/*` · `/api/review/*` · `/api/home` · `/api/settings/*` · `/api/push/*` · `/api/system/*` (stato dettagliato, backup).

Errori sempre nella stessa forma: `{ error: { code: "NEXTCLOUD_OFFLINE", message: "Nextcloud non è raggiungibile…" } }`. Il codice serve al frontend, il messaggio è già in italiano comprensibile.

**Upload a chunk (Fase 4):** `POST /uploads` (crea; l'API apre la cartella chunked v2 su Nextcloud) → `PUT /uploads/:id/chunks/:n` (corpo binario da 10 MB passato in streaming a Nextcloud, mai tutto in RAM) → `GET /uploads/:id` (quali chunk sono già arrivati: serve alla ripresa) → `POST /uploads/:id/complete` (`MOVE` di `.file` con `OC-Total-Length` e verifica della dimensione finale) → `DELETE` per annullare. Sul telefono: ripresa automatica e Wake Lock durante l'upload (con lo schermo bloccato Safari e Chrome sospendono il JavaScript). Nella Fase 4 ricontrollo sulla documentazione ufficiale di Nextcloud i vincoli della v2 (dimensione minima dei chunk, header `Destination`) e il limite `client_max_body_size` di NPM.

## 9. Struttura delle cartelle

```
hub-personale/
├─ apps/
│  ├─ api/
│  │  ├─ src/
│  │  │  ├─ main.ts            avvio, chiusura pulita (SIGTERM)
│  │  │  ├─ app.ts             buildApp() — usata anche dai test
│  │  │  ├─ cli.ts             reset-password, disable-2fa, restore, migrate
│  │  │  ├─ config/            env.ts (validazione zod di .env, fallisce subito se manca qualcosa)
│  │  │  ├─ db/                client, schema/*.ts, migrations/ (SQL generato + FTS/trigger a mano)
│  │  │  ├─ plugins/           auth, csrf, security-headers, errors, sse, spa
│  │  │  ├─ modules/<modulo>/  routes.ts · service.ts · repo.ts · *.test.ts
│  │  │  ├─ integrations/      nextcloud/, market/, weather/, notify/
│  │  │  ├─ jobs/              scheduler, backup, reminders, alerts, cleanup
│  │  │  └─ lib/               time, ids, crypto, decimal, errors
│  │  ├─ scripts/              hash-password, generate-vapid-keys
│  │  └─ test/                 helper (DB temporaneo, Nextcloud finto, provider finti)
│  └─ web/
│     ├─ src/
│     │  ├─ app/               router, provider, layout (sidebar + bottom bar), tema
│     │  ├─ features/<modulo>/ pagine, componenti, hook di query
│     │  ├─ components/ui/     componenti shadcn
│     │  ├─ lib/               client API, client SSE, scorciatoie, formattazione it-IT
│     │  └─ sw.ts              service worker (precache + push)
│     └─ public/               icone PWA, robots.txt
├─ packages/shared/src/        schemi zod per modulo, tipi, parser condivisi
│                              (hashtag, [[link]], cloze, cattura rapida)
├─ e2e/                        test Playwright
├─ docs/                       PROMPT.md (specifica originale), PIANO.md
├─ Dockerfile · docker-compose.yml · .dockerignore
├─ .env.example · CLAUDE.md · README.md
└─ package.json · pnpm-workspace.yaml · tsconfig.base.json · eslint.config.js
```

## 10. Frontend

- **Navigazione:** sidebar comprimibile su desktop; su mobile una bottom bar (Oggi · Diario · Calendario · Drive · Altro) con safe area e target tattili da 44 px. Route caricate a richiesta (code splitting per modulo).
- **Dati:** TanStack Query con chiavi per modulo; l'SSE aggiorna direttamente la cache (prezzi, notifiche, stato di Nextcloud). Form con react-hook-form + zod (gli stessi schemi del backend, da `@qg/shared`).
- **Tema:** chiaro, scuro o di sistema con variabili CSS; lo script che evita il lampo bianco all'avvio è un file esterno, perché la CSP vieta gli script inline.
- **Stati:** skeleton di caricamento, stati vuoti con un'azione (es. "Nessuna voce oggi — Scrivi"), errori in italiano con "Riprova", banner quando l'API non risponde, badge per singolo servizio (Nextcloud giù, provider di borsa giù).
- **Scorciatoie:** `?` mostra l'elenco; `g` + lettera per navigare, `n` per una nuova voce, `Ctrl+K` nella Fase 7.
- **Accessibilità:** componenti Radix (focus, ARIA, tastiera), contrasto AA in entrambi i temi, `prefers-reduced-motion` rispettato.
- **PWA:** installabile, app shell in cache; le API non vengono mai messe in cache dal service worker (dati sempre freschi e niente dati sensibili su disco).

## 11. Test e qualità

- **Unit (Vitest):** parser condivisi, espansione delle ricorrenze con i cambi d'ora, wrapper FSRS, calcoli del portafoglio, cifratura del vault, logica di blocco del login, generazione dell'`.ics`.
- **Integrazione (Vitest + `fastify.inject`, DB temporaneo):** ogni route, comprese autenticazione e CSRF. Un **Nextcloud finto** (piccolo server WebDAV) per upload a chunk, ripresa e Nextcloud spento; un **provider di borsa finto** con WebSocket per riconnessione e backoff.
- **E2E (Playwright):** login e blocco, nuova voce di diario, upload, sia su desktop sia in viewport mobile.
- **Comandi:** `pnpm dev`, `pnpm test`, `pnpm typecheck`, `pnpm lint`, `pnpm e2e`, `pnpm build`, `pnpm migrate`, e `pnpm check` che li esegue tutti in sequenza (da lanciare a fine di ogni fase).

## 12. Fase 0 — cosa faccio concretamente dopo il tuo OK

1. `git init`, `.gitattributes` (fine riga LF: su Windows evita guai con Docker e gli script), `.gitignore`, `.editorconfig`.
2. pnpm 12 installato globalmente con `npm i -g pnpm` (Node 26 non include più corepack, quindi meglio non dipenderne); versione fissata nel campo `packageManager`.
3. Scheletro del monorepo: script root, workspace, `tsconfig` condiviso, ESLint flat config (type-aware, react-hooks, jsx-a11y), Prettier.
4. **API:** validazione di `.env`, logger, connessione SQLite con PRAGMA, runner delle migrazioni con la prima migrazione (`settings`), header di sicurezza di base, gestione uniforme degli errori, `/api/health`, servizio della SPA con fallback, chiusura pulita.
5. **Web:** Vite + React + Tailwind + shadcn, tema chiaro/scuro, client API tipizzato. La "pagina di prova" sarà la pagina **Stato del sistema** (versione, DB, migrazioni, uptime, con stati di caricamento ed errore): resterà nell'app, non è un segnaposto da buttare.
6. **Test:** Vitest in tutti i pacchetti (env, health, migrazioni, header di sicurezza, fallback della SPA, rendering della pagina di stato), Playwright con uno smoke test.
7. `Dockerfile` multi-stage (Node 26 slim, utente non-root, `pnpm deploy --prod`), `docker-compose.yml` con volume `/data`, healthcheck e hardening; `.env.example` commentato riga per riga.
8. `CLAUDE.md` (stack, comandi, convenzioni, registro delle decisioni, stato delle fasi), `README.md` iniziale, copia della specifica in `docs/PROMPT.md`.
9. **Verifica:** install, typecheck, lint, test, build, avvio in modalità produzione, `docker compose up`, controllo nel browser su desktop e su viewport mobile.
10. Commit `chore: scaffold monorepo (fase 0)` e l'elenco delle cose da provare tu.

## 13. Cosa serve da te, e quando

| Quando  | Cosa                                                                                                                   |
| ------- | ---------------------------------------------------------------------------------------------------------------------- |
| **Ora** | OK sul piano (o le modifiche) · installare **Docker Desktop** (con WSL2) · _facoltativo:_ Node 26 LTS                  |
| Fase 1  | Dominio pubblico (va in `PUBLIC_URL`; in locale non serve)                                                             |
| Fase 4  | URL interno e utente di Nextcloud; l'**app password** la scrivi tu direttamente nel `.env`, **non incollarla in chat** |
| Fase 5  | Watchlist iniziale; chiave API Finnhub (anche questa direttamente nel `.env`)                                          |

## 14. Rischi noti

- Il **real-time su Milano non è gratuito**: i titoli `.MI` saranno "ritardati" per scelta, non per un bug.
- **yahoo-finance2 non è ufficiale** e può rompersi: errori gestiti, badge "ritardato" o "non disponibile", il resto della pagina continua a funzionare.
- **Web Push su iPhone** funziona solo con la PWA installata sulla schermata Home (iOS 16.4 o successivo); su Android funziona sempre. ntfy resta come alternativa.
- **Build sul server con poca RAM:** la build di Vite può superare 1 GB. Consiglio di costruire l'immagine su questo PC e trasferirla (`docker save | ssh … docker load`), oppure di costruire sul server solo se ha almeno 2 GB. Lo documento nel README.

## 15. Da fare dopo

- **Servizi da controllare in Homelab** (Homelab → Aggiungi servizio): Nextcloud (CT 106) e
  Navidrome (CT 107) aggiunti il 6 dicembre 2026, con il loro link nella Home; restano Nginx Proxy
  Manager (CT 103), WireGuard, site-host… Proxmox è già collegato in sola lettura (token
  `qg@pve!qg`, ruolo PVEAuditor su utente e token, nodo in `PROXMOX_NODE`).
- **Sito personale** (portfolio/CV statico, dominio in `docs/LOCALE.md`, scelto il 4 dicembre 2026):
  - DNS su Namecheap (nameserver `registrar-servers.com`): il record A `@` punta a
    un vecchio IP di casa (oggi è un altro, ed è dinamico). Va sostituito con un
    **ALIAS** `@` → `tuodominio.duckdns.org` e un **CNAME** `www` → `tuodominio.duckdns.org`, così
    segue l'IP che DuckDNS tiene aggiornato. `www` oggi non ha nessun record.
  - Hosting nel container 105 `site-host` (Ubuntu, `<IP-SITE-HOST>`, Docker installato, per il
    resto vuoto): un piccolo server web statico, con NPM davanti per l'HTTPS.
  - Prima di costruirlo servono i contenuti veri: nome e titolo, presentazione, progetti,
    competenze, esperienze/studi, contatti pubblici, lingua (solo italiano o anche inglese).

- **QG anche per altre persone** (deciso il 12 dicembre 2026, **da fare solo dopo l'upgrade del
  server**: oggi il nodo ha 3 GB di RAM in tutto e ogni QG ne usa circa 100 MB):
  - Scelta: **un QG separato per ogni persona** (container, database, indirizzo e password propri),
    non un solo QG con gli account. Oggi nessuna delle 38 tabelle ha un riferimento all'utente;
    con istanze separate un errore nel codice non può mostrare i dati di uno a un altro.
  - Da costruire: uno script che crea un nuovo QG con un comando (cartella, `.env`, segreti propri,
    volume, porta, proxy host e certificato) e un aggiornamento unico per tutte le istanze.
  - Moduli: Homelab e Ore di lavoro nascosti agli altri; Drive, Musica e Registro solo con un loro
    account; città del meteo per ciascuno.
  - Backup: una destinazione separata per ogni persona (oggi vanno sul Nextcloud del proprietario).
  - Sicurezza e privacy: verifica in due passaggi obbligatoria; dire prima a tutti che chi
    amministra il server può leggere i dati, tranne le voci private 🔒.
  - Solo per familiari e amici. Aprirlo a sconosciuti vorrebbe dire account veri, hosting a
    pagamento, privacy policy e GDPR: è un altro progetto.

## 16. Fase 8 — Bot Telegram per le ore di lavoro (n8n)

Approvata il 4 dicembre 2026. È un servizio a parte, non dentro QG: i file stanno in `infra/n8n/`
(dettagli e procedure nel suo `README.md`).

- **Dove**: nuovo LXC 109 `n8n` (Debian 13, 1 GB, `<IP-N8N>`), Docker + n8n self-hosted
  (immagine fissata, SQLite, volume `n8n-data`, riavvio automatico). Nessun limite di esecuzioni.
- **Esposizione**: NPM pubblica `n8n.tuodominio.duckdns.org` **solo per `/webhook/`** (Telegram);
  l'editor resta su `http://<IP-N8N>:5678`, raggiungibile solo da casa.
- **Foglio**: il documento esistente «Work hours», un foglio per mese, intestazioni in riga 3,
  date calcolate da D1 (anno) + A2 (mese). Il bot scrive solo Inizio/Fine (`6.00.00`), sostituendo
  la riga del giorno; tutto il resto sono formule. Un documento per anno.
- **Mesi mancanti**: lo script crea il foglio del mese copiando il mese precedente (A2, orari e
  inserimenti del mese svuotati, formule dei totali annui riscritte con tutti i mesi).
- **Google**: un Apps Script dentro «Work hours», pubblicato come app web che gira con l'account
  del proprietario e accetta solo richieste con un segreto lungo condiviso con n8n. Al posto del
  service account previsto all'inizio: l'organizzazione Google del proprietario blocca la
  creazione delle chiavi (scelto il 4 dicembre 2026).
- **Sicurezza**: risponde solo al chat id in `TELEGRAM_CHAT_ID` (filtro nel trigger + nodo IF); token del
  bot inserito dal proprietario nella credenziale n8n, cifrata con `N8N_ENCRYPTION_KEY` (solo nel
  `.env` del container e nel password manager); il segreto dell'Apps Script sta nel `.env` e
  nello script, mai nel repo.
- **Errori**: un workflow di errore manda un ⚠️ su Telegram con la causa in italiano.
- **Backup**: ogni notte alle 03:45 nel container, ultimi 14.
- **Test**: il codice dei nodi Code sta in `infra/n8n/code/` ed è testato con Vitest (progetto
  `n8n`), eseguendo proprio il codice del `workflow.json` committato.

## 17. Fase 9 — Musica (lettore per Navidrome)

Approvata il 6 dicembre 2026, insieme ai link rapidi della Home. La musica sta in Navidrome
(CT 107, `infra/navidrome/README.md`); QG diventa un lettore web che parla con Navidrome.

- **Link rapidi**: ogni servizio Homelab ha un «Indirizzo da aprire» facoltativo; il riquadro
  «Stato homelab» della Home mostra quei servizi come pulsanti con il pallino di stato.
- **Collegamento**: `NAVIDROME_URL`, `NAVIDROME_USER`, `NAVIDROME_PASSWORD` nel `.env` (tutti o
  nessuno). Conviene un utente Navidrome dedicato, non amministratore. Il server di QG usa l'API
  Subsonic (autenticazione con token = md5(password + sale), sale nuovo a ogni richiesta): il
  browser non vede mai indirizzo né credenziali di Navidrome, quindi la musica funziona anche
  fuori casa senza esporre Navidrome.
- **API** `/api/music/*`: stato, novità/a caso/ascoltati di recente, artisti, artista, album,
  playlist, ricerca, copertine (cache privata) e **stream** con `Range` (si può saltare in avanti),
  passato così com'è senza compressione; «ascoltato» inviato a Navidrome (scrobble).
- **Qualità**: _Originale_ (FLAC/ALAC così come sono: lossless) se il browser sa riprodurre quel
  formato, altrimenti MP3 320; _Alta_ MP3 320 kbps; _Risparmio_ MP3 128 kbps. MP3 perché ogni
  browser lo riproduce (Opus/AAC non ovunque). La scelta è per dispositivo (salvata nel browser).
- **Lettore**: pagina «Musica» (novità, artisti, playlist, ricerca), pagine artista e album,
  barra del lettore sempre visibile mentre navighi nell'hub: play/pausa, precedente/successivo,
  barra di avanzamento, volume, coda (riproduci tutto, casuale, aggiungi in coda, riproduci
  dopo). Media Session API: comandi e copertina nella schermata di blocco e nelle cuffie, la
  musica continua in background.
- **Fuori dallo scopo**: download offline, modifica di tag e playlist (si fanno in Navidrome o
  con le app Subsonic), radio, testi.
- **Test**: client Subsonic contro un finto Navidrome (`fetch` iniettabile), rotte con
  `createTestApp()`, pagine e lettore con happy-dom, un test e2e che riproduce un brano dal finto
  server.

## 18. Fase 10 — Riepilogo del mattino e ore di lavoro nell'hub

Approvata il 5 dicembre 2026.

### 18.1 Ore di lavoro (dal foglio «Work hours»)

- **Come le legge**: lo stesso Apps Script del bot riceve una nuova richiesta di sola lettura,
  `azione: 'riepilogo'` (anno + mese). Risponde con le ore di ogni giorno (inizio, fine, ore come
  le calcola il foglio) e con i riquadri dei totali (colonne F/G: etichetta + valore così come
  sono scritti, per esempio ore del mese, netto, IRPEF, ferie, totali dell'anno). L'hub non
  ricalcola niente: mostra quello che dice il foglio.
- **Sicurezza**: un **secondo segreto, solo per leggere** (`SEGRETO_LETTURA` nello script,
  `WORK_HOURS_SECRET` nel `.env` di QG). Con quel segreto lo script non scrive mai; il segreto
  di scrittura resta solo a n8n. Tu ripubblichi lo script (Gestisci deployment → nuova
  versione, stesso URL) e incolli il segreto nello script e nel `.env`.
- **Collegamento**: `WORK_HOURS_URL`, `WORK_HOURS_SECRET`, `WORK_HOURS_DOCUMENTS`
  (`2026=<id>`, uno per anno) nel `.env`, tutti o nessuno. Senza, la sezione spiega come
  collegarla.
- **Cache**: il riepilogo si aggiorna al massimo ogni 15 minuti (pulsante «Aggiorna» per farlo
  subito); se Google non risponde si vede l'ultimo dato salvato con l'ora a cui risale.
- **Home**: nuovo riquadro «Ore di lavoro»: ore del mese, giorni lavorati, ore di ieri,
  confronto con lo stesso punto del mese scorso, link al foglio.
- **Pagina «Lavoro»**: mese per mese (frecce avanti/indietro), tabella dei giorni lavorati e i
  totali del foglio; un grafico a barre delle ore per giorno.

### 18.2 Riepilogo del mattino

- **Quando**: ogni giorno all'ora scelta (predefinita **07:30**, ora di Roma), con i giorni
  della settimana scelti (predefiniti tutti). Se il server era spento a quell'ora, parte appena
  torna, ma solo fino alle 11:00; mai due volte nello stesso giorno.
- **Dove**: sugli stessi canali dei promemoria (Web Push sui dispositivi registrati + ntfy).
  Toccando la notifica si apre la Home.
- **Cosa contiene** (ogni sezione si può spegnere, e una sezione vuota non compare):
  meteo (minima/massima, pioggia), impegni di oggi, cose da fare in scadenza o scadute,
  abitudini da segnare, carte di ripasso pronte, ore di lavoro (ieri e mese), mercati (variazione
  del portafoglio rispetto alla chiusura precedente, avvisi di prezzo scattati).
  Testo breve: una riga per sezione, la notifica resta leggibile anche sul blocco schermo.
- **Impostazioni** (Impostazioni → Notifiche): attivo sì/no, ora, giorni, sezioni, pulsanti
  «Anteprima» (mostra il testo) e «Invia ora una prova».
- **Fuori dallo scopo**: email, Telegram (si può aggiungere dopo usando il bot), riepilogo serale
  o settimanale (è l'idea 5).

### 18.3 Test

Apps Script: la nuova azione contro il finto SpreadsheetApp già usato dai test, incluso il
rifiuto del segreto di lettura per scrivere. QG: client con `fetch` iniettabile contro un finto
Apps Script, servizio e rotte con `createTestApp()`, il testo del riepilogo con dati finti e
orologio fisso (sezioni vuote, ora già passata, recupero entro le 11, nessun doppio invio), pagina
e riquadro con happy-dom, un e2e che apre la pagina Lavoro dal finto server.

## 19. Fase 11 — Registro scolastico (SOGI) nel calendario

Approvata il 10 dicembre 2026, con queste scelte: sincronizzazione ogni 30 minuti più alle 06:40;
eventi spariti dal registro nascosti e conservati 30 giorni; l'ID di SOGI usato come identità se
c'è (nell'esempio visto non c'è), altrimenti l'impronta SHA-256; feed `.ics`, promemoria e
notifiche per questi eventi rimandati a una fase successiva.

**Stato: completata** il 10 dicembre 2026: prima sincronizzazione reale sul server riuscita
(12 eventi importati, nessuno scartato). Il registro non ha un'esportazione iCal: si legge con
l'account del proprietario, che ha fornito richieste e risposte viste nel suo browser e confermato
che l'accesso automatico è consentito; nessun CAPTCHA o secondo fattore.

- **Separazione**: tabella propria `school_events`, modulo `school` (`/api/school/*`), connettore
  `integrations/sogi/` dietro l'interfaccia `SchoolAgendaSource`. Gli eventi manuali (`events`)
  non vengono mai letti né scritti dalla sincronizzazione; nessun secondo calendario.
- **Identità**: SHA-256 di data italiana + titolo e materia normalizzati (minuscolo, senza
  accenti né punteggiatura); più eventi uguali nello stesso giorno ricevono `#2`, `#3`… in ordine
  di orario; un elemento ripetuto identico nella stessa risposta conta una volta. Cambiano ora,
  fine o descrizione → aggiornamento; cambiano titolo, materia o giorno → evento nuovo e il
  vecchio risulta sparito.
- **Sincronizzazione**: una transazione; finestra da 30 giorni fa a 180 giorni avanti; sono
  segnati come spariti solo gli eventi dentro la finestra; un evento che torna riprende la sua
  riga. Una risposta vuota non segna niente come sparito (più probabile una sessione scaduta che
  un'agenda vuota); una risposta illeggibile lascia tutto com'è e registra l'errore.
- **Lettura**: date in tutte le varianti viste (`2026-12-1122:00` → `2026-12-11T22:00`, spazio,
  secondi, solo data = tutto il giorno, `gg/mm/aaaa`, offset espliciti) come ora di Roma; fine
  mancante o non valida → un'ora; HTML ridotto a testo (mai mostrato come HTML); materia da
  «Materia: …» o «Verifica/Compiti/… di <Materia>»; tipo verifica / compiti / appuntamento.
- **Calendario**: eventi in sola lettura con la materia davanti al titolo, colore per tipo e una
  striscia scura a sinistra; voce «Registro scolastico» nel filtro; dettaglio al clic; riga di
  stato con ultima sincronizzazione, errore dell'ultimo tentativo e «Sincronizza adesso».
- **Registro vero** (`integrations/sogi/http-source.ts`, `HttpAgendaSource`): GET della pagina del
  registro (`SOGI_LOGIN_URL`, apre la sessione PHP `sessione`), POST di `creaCampi.php` accanto
  con `login=1`, `username`, `password`, `rand` (come fa lo script della pagina di accesso;
  risposta `{"login":true}` oppure `{"login":false,"resto":N}` con i tentativi rimasti), POST della
  pagina con `primoLogin=1` (il `form_login` che la pagina invia dopo l'accesso: entra nel registro
  e imposta il cookie della classe), poi POST di `/_admin/admin_ajax.php` con
  `op=agendaHomeAlunno`, `id_classe`, `idMaterieAlunno`, `start`/`end` (mezzanotte italiana con
  offset). Le due chiamate AJAX (accesso e agenda) portano `X-Requested-With: XMLHttpRequest` come jQuery: senza, il registro risponde una pagina vuota. La sessione si riusa tra una sincronizzazione e l'altra; se l'agenda non risponde con un
  elenco (sessione scaduta) si rifà l'accesso **una volta** e si richiede **una volta**. Le
  risposte hanno a capo «grezzi» dentro le stringhe: `parseLenientJson` li rende validi.
- **Account protetto**: un accesso rifiutato non viene mai ripetuto in automatico (il registro
  blocca l'account dopo 10 tentativi): `SCHOOL_LOGIN_FAILED`, sincronizzazione automatica sospesa
  finché le credenziali non cambiano o il proprietario preme «Sincronizza adesso»; la riga di stato
  dice «Accesso al registro rifiutato» con i tentativi rimasti. Credenziali e ID solo nel `.env`.
- **Prova sul server**: `docker compose exec qg node dist/cli.js school:prova` fa accesso e lettura
  e mostra cosa importerebbe, senza salvare nulla.
