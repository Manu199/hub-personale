# QG · animazioni di menu e navigazione

## Cosa fanno

**Menu "Altre sezioni"**
- **Apertura:** lo sfondo si scurisce e si sfoca, il menu sale dal basso con una curva morbida in stile iOS (0,42 s) e le caselle entrano a cascata.
- **Chiusura:** il menu scende più veloce (0,24 s) e lo sfondo sparisce. Si chiude con la X, toccando fuori, con Esc o trascinandolo verso il basso.
- **Trascinamento:** il menu segue il dito e lo sfondo si schiarisce mentre scende. Se lo lasci oltre il 30% dell'altezza, o con un colpo veloce, si chiude, altrimenti torna su. Verso l'alto fa resistenza.
- **Pressione:** le caselle si rimpiccioliscono leggermente al tocco.
- **Toccando una sezione:** il menu si chiude e intanto la pagina nuova entra da destra.

**Cambio pagina**
- La direzione dipende dall'ordine delle schede: verso destra (es. Oggi → Calendario) la pagina nuova entra da destra e la vecchia scivola a sinistra, scurendosi; verso sinistra succede il contrario.
- Le sezioni del menu Altro contano come "dopo tutte le schede", quindi entrano sempre da destra.
- Swipe orizzontale sulla pagina per passare alla scheda vicina (facoltativo, con `useSwipeTabs`).
- L'indicatore della scheda attiva scivola sotto la barra.
- Con "riduci movimento" attivo, tutto diventa una dissolvenza breve.

`index.html` è la demo da provare (anche dal telefono).

## Istruzioni per l'integrazione

> Aggiungi le animazioni di navigazione in `brand/motion/navigation/` seguendo questo README.
> 1. Installa `motion` (`pnpm add motion --filter web`) e importa `qg-nav.css` nel CSS globale dopo `qg-theme.css`.
> 2. Sostituisci il menu "Altre sezioni" attuale con `QGBottomSheet` + `QGSheetGrid` + `QGSheetItem` da `QGBottomSheet.tsx`, mantenendo le sezioni, le icone, il selettore del tema e il pulsante Esci che ci sono ora. Toccando una sezione: chiudi il menu e naviga nello stesso momento.
> 3. Avvolgi le route con `QGPageTransition` da `QGPageTransition.tsx` (passa `location` a `<Routes>`). Aggiorna `TAB_ORDER` con le route reali delle schede (Oggi, Diario, Calendario, Attività).
> 4. Fai sì che lo scroll stia dentro ogni pagina (`.qg-page`) e non sul `body`, così la pagina che esce non salta. Header e barra in basso restano fissi fuori dal contenitore che anima.
> 5. Aggiungi `QGTabIndicator` nella barra in basso e attiva `useSwipeTabs` solo su mobile. Metti `data-no-swipe` su calendario, grafici delle azioni, editor del diario e qualsiasi elemento che scorre in orizzontale.
> 6. Controlla su iPhone (Safari e app installata dalla Home): niente scatti, il menu non fa scorrere la pagina sotto, e il gesto "indietro" dal bordo dello schermo non entra in conflitto con lo swipe.
> 7. Rispetta "riduci movimento" (già gestito nei componenti), poi lint, test e commit.
