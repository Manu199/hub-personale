# Calendario e curiosità nei widget dell'iPhone

[← Tutte le guide](README.md)

Il mese con i prossimi impegni, il fatto del giorno e le parole nuove sulla schermata Home, con la grafica
«Clear Glass». iOS non permette ai siti di creare widget: serve **Scriptable**, un'app gratuita che esegue un
piccolo script.

## 1. Crea il link in QG

1. **Impostazioni → Home → Nuovo profilo**, per esempio «Widget».
2. Lascia accesi solo **Impegni** (per il calendario) e **Curiosità**.
3. **Crea il link** e copialo: compare una volta sola. Funziona come una password, non condividerlo.

Fatto e lingue sono quelli scelti nel riquadro Curiosità della Home.

## 2. Prepara Scriptable

1. Installa **Scriptable** dall'App Store.
2. Apri [qg-widget.js](../../infra/iphone-widget/qg-widget.js) dall'iPhone e copia tutto il testo.
3. In Scriptable tocca **+**, incolla e dai allo script il nome «QG».
4. Avvialo con **▶**, incolla il link di QG e tocca **Salva**.
5. Scegli **Vedi il calendario** o **Vedi le curiosità** per l'anteprima.

Il link resta nel portachiavi dell'iPhone, non nello script.

**Hai già il widget delle curiosità?** Apri il suo script, sostituisci tutto il testo con quello nuovo e
accendi **Impegni** nel profilo. Il link resta lo stesso.

## 3. Metti lo sfondo di vetro

Un widget non può essere trasparente: lo script disegna il pezzo di sfondo che ha dietro.

1. Tieni premuto sulla schermata Home, scorri fino all'ultima pagina, quella vuota, e fai uno screenshot.
2. In Scriptable avvia lo script con **▶ → Sfondo di vetro** e scegli lo screenshot.
3. Scegli il colore del testo che si legge meglio.

Lo screenshot resta nell'iPhone. Rifallo quando cambi sfondo. Senza, il widget ha un vetro chiaro o scuro
come il tema dell'iPhone.

## 4. Aggiungi il widget

1. Tieni premuto sulla schermata Home → **Modifica → Aggiungi widget → Scriptable** e scegli la misura.
2. Tieni premuto sul widget nuovo → **Modifica widget** → in **Script** scegli «QG».
3. In **Parameter** scrivi che cosa mostrare e dove si trova, per esempio `calendario basso`:

| Parola            | Cosa fa                                                     |
| ----------------- | ----------------------------------------------------------- |
| `calendario`      | Mostra il calendario; senza, le curiosità                   |
| `fatto`, `parole` | Solo il fatto o solo le parole                              |
| `centro`, `basso` | Il widget è a metà o in basso; senza, è in cima alla pagina |
| `destra`          | Il widget piccolo è a destra; senza, è a sinistra           |

| Misura             | Calendario                          | Curiosità                               |
| ------------------ | ----------------------------------- | --------------------------------------- |
| Piccolo            | Il giorno e i prossimi impegni      | Un fatto o una parola, a turno ogni ora |
| Medio              | Il giorno e più impegni             | Lo stesso, con spiegazione o esempio    |
| Grande             | Il mese con i pallini e gli impegni | Il fatto e tutte le parole insieme      |
| Schermata bloccata | Il prossimo impegno                 | Il titolo del fatto o una parola        |

I pallini hanno il colore del calendario; quelli arancioni sono del registro della scuola.

## Da sapere

- È iOS a decidere quando aggiornare i widget: un impegno nuovo può arrivare in ritardo.
- Toccandolo si apre la pagina di QG nel browser, che può chiederti di accedere.
- Se QG non risponde restano gli ultimi dati letti.

## Se qualcosa non va

| Il widget dice                 | Cosa fare                                                 |
| ------------------------------ | --------------------------------------------------------- |
| Apri Scriptable e avvia questo | Avvia lo script dentro l'app e incolla il link            |
| Il link non vale più           | Crea un link nuovo, avvia lo script e **Cambia il link**  |
| Accendi «Impegni»              | Accendi il riquadro nel profilo del widget                |
| Accendi «Curiosità»            | Accendi il riquadro nel profilo del widget                |
| Niente da mostrare             | Scegli fatto o lingue nel riquadro Curiosità della Home   |
| QG non risponde                | Controlla che l'indirizzo si apra nel browser dell'iPhone |

Se lo sfondo dietro al vetro non combacia, controlla `centro`, `basso` e `destra` nel **Parameter**.

## Toglierlo

Elimina il widget e, in QG, **Impostazioni → Home → Togli il link**.
