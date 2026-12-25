# Le curiosità in un widget dell'iPhone

[← Tutte le guide](README.md)

Il fatto del giorno e le parole nuove sulla schermata Home, senza aprire QG. iOS non permette ai siti di
creare widget: serve **Scriptable**, un'app gratuita che esegue un piccolo script.

## 1. Crea il link in QG

1. **Impostazioni → Home → Nuovo profilo**, per esempio «Widget».
2. Lascia acceso solo **Curiosità** e spegni gli altri riquadri.
3. **Crea il link** e copialo: compare una volta sola. Funziona come una password, non condividerlo.

Fatto e lingue sono quelli scelti nel riquadro Curiosità della Home.

## 2. Prepara Scriptable

1. Installa **Scriptable** dall'App Store.
2. Apri [curiosita.js](../../infra/iphone-widget/curiosita.js) dall'iPhone e copia tutto il testo.
3. In Scriptable tocca **+**, incolla e dai allo script il nome «Curiosità».
4. Avvialo con **▶**, incolla il link di QG e tocca **Salva**. Si apre un'anteprima: se vedi la curiosità,
   funziona.

Il link resta nel portachiavi dell'iPhone, non nello script.

## 3. Aggiungi il widget

1. Tieni premuto sulla schermata Home → **Modifica → Aggiungi widget → Scriptable** e scegli la misura.
2. Tieni premuto sul widget nuovo → **Modifica widget** → in **Script** scegli «Curiosità».

| Misura             | Cosa mostra                                         |
| ------------------ | --------------------------------------------------- |
| Piccolo            | Il titolo del fatto o una parola, a turno ogni ora  |
| Medio              | Lo stesso, con la spiegazione o una frase d'esempio |
| Grande             | Il fatto e tutte le parole insieme                  |
| Schermata bloccata | Il titolo del fatto o una parola                    |

Per avere sempre lo stesso tipo, scrivi `fatto` o `parole` nel campo **Parameter** del widget.

## Da sapere

- È iOS a decidere quando aggiornare i widget: il cambio può arrivare in ritardo.
- Toccandolo si apre la pagina Curiosità nel browser, che può chiederti di accedere.
- Se QG non risponde restano le ultime curiosità lette.

## Se qualcosa non va

| Il widget dice                 | Cosa fare                                                 |
| ------------------------------ | --------------------------------------------------------- |
| Apri Scriptable e avvia questo | Avvia lo script dentro l'app e incolla il link            |
| Il link non vale più           | Crea un link nuovo, avvia lo script e incollalo           |
| Accendi «Curiosità»            | Riaccendi il riquadro nel profilo del widget              |
| Niente da mostrare             | Scegli fatto o lingue nel riquadro Curiosità della Home   |
| QG non risponde                | Controlla che l'indirizzo si apra nel browser dell'iPhone |

## Toglierlo

Elimina il widget e, in QG, **Impostazioni → Home → Togli il link**.
