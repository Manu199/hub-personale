# Animazioni di QG

Dodici animazioni costruite con il logo "Tre livelli". Sono tutte in CSS puro, prendono i colori da `qg-theme.css`, quindi funzionano da sole in tema chiaro e scuro, e si riducono a un semplice respiro di opacità quando il sistema ha attivo "riduci movimento".

| # | Nome | Classe CSS | Componente | Quando usarla |
|---|---|---|---|---|
| 1 | Caricamento | `.qg-loader` | `<QGLoader />` | Attese generiche: apertura pagina, ricerca, login |
| 2 | Ricaricamento | `.qg-refresh` | `<QGRefresh />` | Aggiornare i dati, sync con Nextcloud, prezzi delle azioni |
| 3 | Trascina per aggiornare | `.qg-pull` + `--p`, `.is-refreshing` | `<QGPullRefresh progress refreshing />` | Pull to refresh su telefono (PWA / app Capacitor) |
| 4 | Avvio dell'app | `.qg-splash`, `.qg-splash-screen` | `<QGSplash ready />` | Primo caricamento dell'app |
| 5 | Salvataggio in corso | `.qg-saving` | `<QGSaving />` | Accanto al testo mentre si salva una voce o un evento |
| 6 | Salvato | `.qg-success` | `<QGSuccess playKey />` | Salvataggio o upload riuscito |
| 7 | Errore | `.qg-error` | `<QGError playKey />` | Nextcloud offline, salvataggio fallito |
| 8 | Stato vuoto | `.qg-idle` | `<QGEmpty title />` | Nessuna voce oggi, ricerca senza risultati |
| 9 | Upload sul drive | `.qg-upload` + `--v` | `<QGUpload value />` | Avanzamento dei caricamenti a chunk |
| 10 | Cambio pagina | `.qg-topbar` | `<QGTopProgress active />` | Navigazione tra Diario, Calendario, Drive… |
| 11 | Contenuti in arrivo | `.qg-skel` | `<QGSkeleton />` | Card in attesa dei dati |
| 12 | Entrata a cascata | `.qg-stagger` | (classe sul contenitore) | Liste e card appena caricate |

`index.html` è la pagina demo per provarle tutte (aprila con un piccolo server locale, perché carica i due CSS vicini).

## Istruzioni per l'integrazione

> Integra le animazioni in `brand/motion/` seguendo `brand/motion/README.md`:
> 1. Importa `brand/motion/qg-motion.css` nel CSS globale, subito dopo `qg-theme.css`.
> 2. Copia `QGMotion.tsx` in `apps/web/src/components/` e usa questi componenti al posto di spinner e loader esistenti:
>    - `QGSplash` al primo avvio, finché sessione e dati iniziali non sono pronti;
>    - `QGTopProgress` durante i cambi di route;
>    - `QGLoader` / `QGSkeleton` nei caricamenti delle pagine, con `.qg-stagger` sulle liste quando arrivano i dati;
>    - `QGRefresh` per sync e aggiornamento delle azioni;
>    - `QGPullRefresh` su mobile in Home, Diario e Calendario;
>    - `QGSaving` → `QGSuccess` / `QGError` nei salvataggi del diario e del calendario;
>    - `QGUpload` negli upload su Nextcloud;
>    - `QGEmpty` in tutti gli stati vuoti.
> 3. Verifica che con "riduci movimento" attivo non ci siano spostamenti e che tutto resti leggibile in tema chiaro e scuro. Aggiungi un test Playwright che controlli che lo splash sparisca dopo il login.

## Seconda serie

`qg-motion-2.css` (stili) e `qg-motion-2.js` (funzioni di supporto senza dipendenze). Si provano nella stessa `index.html`, sezione "Seconda serie".

| # | Nome | Classe / funzione | Quando usarla |
|---|---|---|---|
| 13 | Notifica | `.qg-toast`, `qgToast(text)` | "Voce salvata", "File caricato", promemoria |
| 14 | To-do completata | `.qg-todo`, `.qg-collapse`, `qgCollapse()` | Spuntare un'attività, poi la riga si chiude |
| 15 | Scorri per archiviare | `.qg-swipe`, `qgSwipeToArchive()` | Diario, segnalibri, notifiche su mobile |
| 16 | Prezzo che cambia | `.qg-tick`, `qgTick()` | Watchlist e portafoglio in tempo reale |
| 17 | Indicatore live | `.qg-live`, `.is-delayed` | Accanto al nome del provider dei dati |
| 18 | Importante / preferito | `.qg-star[aria-pressed]` | Flag ⭐ del diario, segnalibri, titoli preferiti |
| 19 | Anello di progresso | `.qg-ring` + `--v`, `.is-complete` | Abitudini, obiettivo del giorno |
| 20 | Scheda che si apre | `.qg-expand` + `.is-open` | Dettagli di eventi, voci, posizioni |
| 21 | Cambio tema | `qgSetTheme(theme, event)` | Selettore Chiaro / Sabbia / Scuro / Automatico |
| 22 | Selettore a pillola | `.qg-segment` + `--i`, `--n` | Giorno/Settimana/Mese, periodi dei grafici, filtri |
| 23 | Saluto che cambia | `.qg-greeting-swap`, `qgSwapText()`, `qgGreetingFor()` | Saluto della Home quando cambia la fascia del giorno |
| 24 | Contatore | `.qg-count`, `qgCountUp()` | Statistiche: giorni di fila, voci, dividendi |

### Istruzioni per l'integrazione (seconda serie)

> Integra la seconda serie di animazioni seguendo la sezione "Seconda serie" di `brand/motion/README.md`:
> 1. Importa `brand/motion/qg-motion-2.css` dopo `qg-motion.css`. Porta `qg-motion-2.js` in `apps/web/src/lib/motion.ts` con i tipi TypeScript e, dove serve, avvolgi le funzioni in piccoli componenti o hook React (`useToast`, `<QGTodoItem>`, `<QGSwipeRow>`, `<QGPriceTick>`, `<QGRing>`, `<QGSegment>`, `<QGCount>`).
> 2. Usale così: notifiche dopo ogni salvataggio, upload e promemoria; to-do con spunta e chiusura della riga; swipe per archiviare su mobile nel diario e nei segnalibri; `QGPriceTick` + `.qg-live` nella watchlist (grigio se il provider è ritardato); stella sul flag "importante"; anelli nelle abitudini; `.qg-expand` per i dettagli; `qgSetTheme` nel selettore del tema con l'effetto a cerchio; `.qg-segment` per le viste del calendario e i periodi dei grafici; `qgGreetingFor` + `qgSwapText` per il saluto della Home; `qgCountUp` nelle statistiche.
> 3. Verifica su mobile in tutti e tre i temi (Chiaro, Sabbia, Scuro) e con "riduci movimento" attivo, poi lint, test e commit.

## Aggiornamenti e terza serie

**Salvato e Errore (6 e 7) ora hanno i colori:** Salvato mostra un alone verde sul logo e un badge verde con la spunta; Errore un alone rosso, il livello alto rosso e un badge rosso con la X. Per l'errore usa il contenitore `.qg-failed` (vedi `QGError` in `QGMotion.tsx`).

**Abitudini oltre l'obiettivo (19):** usa `qgRingStep(anello, fatti, obiettivo)` e aggiungi all'SVG il cerchio `.qg-ring-over` (r=35). Oltre l'obiettivo l'anello resta in stato "superato": anello esterno dorato che conta gli extra, scia dorata che gira di continuo e alone che respira. Ogni passo in più fa uno scoppio di particelle con "+1", "+2"…

**Terza serie** (`qg-motion-3.css` + `qg-motion-3.js`):

| # | Nome | Classe / funzione | Quando usarla |
|---|---|---|---|
| 25 | Pulsante Salva | `.qg-btn-save[data-state]`, `qgSaveButton()` | Ogni salvataggio: barrette → verde con spunta / rosso con X |
| 26 | Campo non valido | `.qg-field.is-invalid`, `qgInvalid()` | Login, moduli di eventi e voci |
| 27 | Badge notifiche | `.qg-badge`, `qgBadge()` | Campanella, voci da rivedere |
| 28 | Copiato | `.qg-copied`, `qgCopy()` | Link di condivisione del drive, codici |
| 29 | Fiamma della serie | `.qg-flame`, `.is-out` | Giorni di fila nelle abitudini |
| 30 | Ricerca rapida | `.qg-palette`, `.qg-palette-sel` | Ctrl+K su tutto il sito |
| 31 | Coriandoli | `qgConfetti(el)` | Obiettivi del mese, record (con parsimonia) |
| 32 | Annulla | `.qg-undo`, `qgUndo()` | Dopo ogni eliminazione, al posto della conferma |

### Istruzioni per l'integrazione (aggiornamenti e terza serie)

> Leggi la sezione "Aggiornamenti e terza serie" di `brand/motion/README.md`.
> 1. Aggiorna Salvato ed Errore con la nuova versione di `qg-motion.css` e di `QGError` in `QGMotion.tsx`.
> 2. Nelle abitudini usa `qgRingStep` con il cerchio `.qg-ring-over`: oltre l'obiettivo l'anello deve restare nello stato "superato" anche ricaricando la pagina (dipende solo dai dati), e lo scoppio "+N" deve partire solo al tocco, non al caricamento.
> 3. Importa `qg-motion-3.css` e porta `qg-motion-3.js` in TypeScript accanto alle altre funzioni. Usa `qgSaveButton` su tutti i pulsanti Salva, `qgInvalid` nel login e nei moduli, `qgBadge` sulla campanella, `qgCopy` per i link del drive, la fiamma nelle abitudini, la ricerca rapida su Ctrl+K, i coriandoli solo per gli obiettivi raggiunti e `qgUndo` al posto delle finestre di conferma per le eliminazioni.
> 4. Verifica su mobile in Chiaro, Sabbia e Scuro e con "riduci movimento", poi lint, test e commit.
