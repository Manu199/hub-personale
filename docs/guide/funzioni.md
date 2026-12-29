# Le funzioni

[← Pagina principale](../../README.md)

[Oggi](#oggi) · [Cattura rapida](#cattura-rapida) · [Diario](#diario) · [Calendario](#calendario-e-attività) ·
[Abitudini](#abitudini) · [Ripasso](#ripasso) · [Drive](#drive) · [Libri](#libri) · [Musica](#musica) ·
[Mercati](#mercati) · [Spese](#spese-e-wallet) · [Lavoro](#lavoro) · [Segnalibri](#segnalibri) · [Homelab](#homelab) ·
[Notifiche](#notifiche-e-riepilogo-del-mattino) · [Schermi](#profili-e-schermi) · [Scorciatoie](#scorciatoie)

Alcune sezioni hanno bisogno di un servizio esterno: vedi [Collegare i servizi](servizi.md).

## Oggi

La pagina iniziale raccoglie i riquadri che scegli: impegni, to-do, abitudini, mercati, spese, meteo,
curiosità, homelab e altri.

- **La tua settimana:** una frase con ore lavorate, spese e attività completate da lunedì.
- **Tocca a te:** solo quello che aspetta te (attività in ritardo, schede da ripassare, servizi che non rispondono),
  con il pulsante per sistemarlo.
- **Confronti:** nei grafici il colore è adesso, il grigio è prima (stessi giorni del mese o della settimana scorsa).
- **Spostarli:** tieni premuto un riquadro e trascinalo.
- **Sceglierli:** Impostazioni → Home.
- **Cambiare aspetto:** Impostazioni → Aspetto. Lo **stile** (Classico o Clear Glass) decide la forma di
  schede, bottoni e barre; il **tema** (Chiaro, Sabbia, Scuro o Automatico) decide i colori. Si combinano
  come vuoi e valgono solo per quel dispositivo.
- **Nascondere le cifre:** tocca l'occhio in alto o lo schermo con due dita. In Impostazioni → Privacy puoi
  anche ripartire sempre nascosto o scuotere il telefono (l'iPhone chiede il permesso a ogni avvio).

## Cattura rapida

Una sola casella per tutto. L'inizio della frase decide cosa diventa:

| Scrivi                         | Diventa                      |
| ------------------------------ | ---------------------------- |
| `Oggi ho imparato che…`        | Una voce di diario           |
| `t: domani 18:00 chiama Marco` | Un to-do con scadenza        |
| `e: ven 9-11 verifica`         | Un evento                    |
| `s: 4,50 cibo caffè`           | Una spesa di oggi            |
| `s: ieri 32 benzina`           | Una spesa di ieri            |
| `https://… #ricette`           | Un segnalibro con il suo tag |

Capisce oggi, domani, dopodomani, i giorni della settimana, `12/12` e `24 dicembre`.

**Da fuori:** in Impostazioni → Cattura esterna crei un token per usarla da un Comando rapido dell'iPhone o
da uno script. Il token può solo aggiungere e si revoca da lì.

```sh
curl -X POST https://qg.tuodominio.it/api/capture \
  -H "Authorization: Bearer qgc_…" -H "Content-Type: application/json" \
  -d '{"text": "t: domani comprare il latte"}'
```

## Diario

- Scrivi in **Markdown**. `#tag` nel testo crea un tag, `[[Titolo]]` collega un'altra voce.
- La ricerca trova ogni parola, anche senza accenti.
- **Voci private:** cifrate con una frase tua. Si richiudono dopo 10 minuti senza usarle. Conserva la chiave
  di recupero: senza frase e senza chiave non si possono rileggere.
- **Allegati:** stanno su Nextcloud; quelli delle voci private sono cifrati anche nel nome.
- **Esporta e importa:** uno ZIP leggibile con Obsidian.
- **Cestinare in fretta:** sul telefono scorri una voce verso sinistra. Hai qualche secondo per annullare.

## Calendario e attività

- Eventi che si ripetono: puoi cambiare **solo questo**, **questo e i seguenti** o **tutti**.
- **Orario scuola** (Calendario → ⋯): scegli inizio e durata delle lezioni, incolla l'orario e indica le
  vacanze, anche leggendole dal PDF del calendario scolastico. QG crea le lezioni di tutto l'anno saltando i
  giorni di chiusura.
- **To-do** con sotto-attività; si riordinano tenendo premuto e trascinando. Dopo averne completato uno puoi
  annullare dalla barra in basso.
- **Sul telefono:** Impostazioni → Feed calendario dà un indirizzo `.ics` da aggiungere ad altri calendari.
  Compare una volta sola. Google Calendar lo legge solo se QG è raggiungibile da internet.

## Abitudini

Giornaliere (anche più volte al giorno o solo in certi giorni) o settimanali (N volte, da lunedì a
domenica). Vedi serie, record, costanza e storico dell'anno. Un giorno dimenticato si segna dalla striscia
degli ultimi sette. L'anello mostra quante volte mancano; oltre l'obiettivo continua a riempirsi.

## Ripasso

Schede «domanda e risposta» o «testo con lacune» (`{{c1::parola}}`), create dalle voci del diario nelle
categorie con il ripasso attivo. L'algoritmo (FSRS) decide quando riproporle. Le voci private non diventano
mai schede.

Tasti: **Spazio** mostra la risposta, **1–4** la valuta, **Z** annulla l'ultima.

## Drive

I file di Nextcloud: carica trascinando, crea cartelle, rinomina, sposta, elimina (vanno nel cestino di
Nextcloud), condividi con un link con scadenza e password. Se la connessione cade, il caricamento riprende.
Se ricarichi la pagina, scegli di nuovo lo stesso file e riparte da dove era (entro 23 ore).

## Libri

I PDF della cartella `/Libri` di Nextcloud, con la prima pagina come copertina.

- **Aggiungere:** **Carica**, oppure **Da un link** con il collegamento diretto a un PDF libero (fino a
  100 MB).
- **Leggere:** trascina la pagina per voltarla, usa le frecce o il cursore in basso. Il segnalibro salva la
  pagina con una nota.
- **Ingrandire:** allarga due dita per ingrandire fino a 6 volte e spostati con un dito. Un doppio tocco al centro,
  o la lente, ingrandisce e torna alla pagina intera.
- **PDF semplice:** il pulsante accanto alla lente toglie l'animazione dei fogli e mette le pagine in colonna, da
  scorrere. Ogni dispositivo ricorda la sua scelta.
- QG ricorda dove sei arrivato e lo propone nella pagina Oggi.

## Musica

La libreria di Navidrome con coda, playlist e comandi dalla schermata di blocco. La qualità si sceglie per
ogni dispositivo: originale, alta o bassa.

## Mercati

- **Lista** con prezzi e grafici, a linea o a candele, per Milano (`.MI`), Xetra (`.DE`), USA e altre borse.
- **Grafico in diretta:** a mercato aperto l'ultimo punto si muove a ogni scambio e la linea tratteggiata
  segna il prezzo di adesso. Tieni premuto sul grafico per leggere i prezzi passati.
- **Segnali:** le figure riconosciute nelle candele dell'ultima seduta chiusa.
  Cosa vogliono dire: [formule per le azioni](formule-azioni.md).
- **Portafoglio** in euro e **Avvisi** sopra o sotto un prezzo, o per variazione del giorno.
- Ogni prezzo dice quanto è fresco: «Tempo reale», «Ritardato» (circa 15 minuti) o «Non aggiornato».

Sono dati informativi, non consulenza finanziaria.

## Spese e Wallet

Importi all'italiana (`12,50`), categorie libere, riepilogo del mese in una frase e ogni categoria a confronto
con il mese prima (agli stessi giorni, finché il mese è in corso). Con un token di BudgetBakers la scheda **Wallet** mostra anche saldi e movimenti.

## Lavoro

Le ore del foglio «Work hours», mese per mese. **Paga delle ore fatte** mostra lordo e netto stimato delle sole
ore lavorate finora, con straordinari e maggiorazioni: a pagina aperta si aggiorna da sola ogni minuto. Ferie,
malattia e festività pagate non sono comprese.

## Segnalibri

Incolla un link: QG legge titolo, descrizione e immagine. Non apre mai indirizzi della rete di casa. Sul
telefono scorri un segnalibro verso sinistra per segnarlo come letto.

## Homelab

Aggiungi i servizi da controllare ogni minuto (`https://…` o `tcp://host:porta`). Dopo due controlli falliti
arriva un avviso, e un altro quando il servizio torna. Con Proxmox collegato vedi anche CPU, memoria, disco e
container.

## Notifiche e riepilogo del mattino

- **Attivarle:** Impostazioni → Notifiche, su ogni dispositivo.
- **Riepilogo del mattino:** scegli ora, giorni e cosa deve contenere.
- I promemoria in ritardo di oltre un'ora, per esempio perché il server era spento, non vengono mandati.

## Profili e schermi

In Impostazioni → Home puoi creare altri profili, ognuno con i suoi riquadri, e scegliere quale usa ogni
dispositivo. Un profilo può avere un **link di sola lettura** per una TV o un tablet:
[guida agli schermi](../installazione/tv-e-schermi.md).

## Scorciatoie

| Tasti o gesto                  | Cosa fa                                                |
| ------------------------------ | ------------------------------------------------------ |
| `Ctrl + K` (`⌘ K` su Mac)      | Cerca in diario, calendario, to-do, file e segnalibri  |
| Scorri di lato sul telefono    | Passa alla sezione vicina                              |
| Scorri una riga verso sinistra | Elimina, archivia o toglie quella riga; puoi annullare |
| Trascina verso il basso        | Ricarica i dati della pagina, ovunque                  |
| Tocca la sezione già aperta    | Torna in cima; ancora, ricarica                        |

Le sezioni nella barra in basso si scelgono in Impostazioni → Barra in basso.
