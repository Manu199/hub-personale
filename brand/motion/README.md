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
