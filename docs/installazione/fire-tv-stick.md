# QG sulla Fire TV Stick

Sulla Fire TV non si installa un'app: QG si apre in **Silk**, il browser di Amazon. Vedi una schermata
fatta per la TV, con ora grande, meteo e i riquadri che scegli. Si aggiorna da sola ogni minuto e si
può solo guardare.

**Non ancora provata su una Fire TV vera:** i nomi delle voci possono cambiare un po' secondo il
modello e la lingua.

## 1. Prepara la schermata (dal telefono o dal PC)

1. In QG apri **Impostazioni → Home**.
2. Crea un **Nuovo profilo**, per esempio «TV», e accendi solo i riquadri che vuoi vedere.
3. In **Link per uno schermo** tocca **Crea il link** e copialo subito: compare una volta sola.

Il link ha questa forma: `https://qg.tuodominio.it/schermo#codice-lungo`.

- Chi ha il link vede quei riquadri **senza password**: non pubblicarlo e non mandarlo ad altri.
- Il diario non compare mai. Spese, conti e ore di lavoro si spengono quando crei il link: riaccendili
  solo se vuoi che si vedano in salotto.

## 2. Apri il link sulla TV

1. Sulla Fire TV vai in **App** e apri **Internet** (è il browser Silk). Se non c'è, cerca «Silk» e
   installalo dallo store di Amazon.
2. Seleziona la barra dell'indirizzo.
3. Scrivi il link **per intero, con tutto quello che c'è dopo `#`**, rispettando maiuscole e
   minuscole. È lungo: conviene usare l'app **Amazon Fire TV** sul telefono, che fa da telecomando
   e ha la tastiera.
4. Quando vedi l'ora grande, apri il menu di Silk e scegli **Aggiungi segnalibro**: la prossima volta
   basta un clic.

## 3. Evita che parta il salvaschermo

**Impostazioni → Display e suoni → Salvaschermo → Ora di inizio → Mai.**

La Fire TV ha anche una sospensione sua, che non si può togliere dalle impostazioni: se la TV si spegne
da sola, riapri il segnalibro.

## E come salvaschermo?

Dipende dal modello. La versione è in **Impostazioni → La mia Fire TV → Informazioni**.

| Sistema della Fire TV                         | Salvaschermo con QG                                                        |
| --------------------------------------------- | -------------------------------------------------------------------------- |
| Fire OS 7 o precedente                        | Possibile: serve una piccola app e un comando dal PC (ADB)                 |
| Fire OS 8, o modelli con «Ambient Experience» | Incerto: Amazon lo ha bloccato su molti apparecchi, va provato sul singolo |
| Vega OS (4K Select e HD del 2026)             | Non risulta un modo                                                        |

Negli ultimi due casi resta il segnalibro in Silk con il salvaschermo di Amazon su **Mai**.

## Se qualcosa non va

| Cosa vedi                             | Cosa fare                                                                                |
| ------------------------------------- | ---------------------------------------------------------------------------------------- |
| La pagina di accesso con password     | Hai aperto l'indirizzo senza `/schermo#…`: riscrivi il link per intero                   |
| Un messaggio che il link non è valido | C'è un errore di battitura, oppure hai creato un link nuovo: quello vecchio non vale più |
| «Senza collegamento: riprovo da solo» | Controlla il Wi-Fi della Fire TV e che il server sia acceso                              |
| I bordi sono tagliati                 | Menu di Silk → Impostazioni → regola le dimensioni dello schermo                         |
| Le scritte sono troppo piccole        | Nel menu di Silk passa dalla versione desktop a quella predefinita, o viceversa          |

## Usare QG completo sulla TV

In Silk puoi anche aprire `https://qg.tuodominio.it` e accedere, ma col telecomando è scomodo e chi usa
la TV vedrebbe tutto, diario compreso. Meglio il link di sola lettura.

## Perché non un'app a parte

Le Fire TV Stick più recenti (4K Select e HD del 2026) usano Vega OS e accettano in pratica solo le app
dello store di Amazon. Sui modelli precedenti si possono installare browser a tutto schermo come
Fully Kiosk, ma chi lo produce sconsiglia i dispositivi Fire: un aggiornamento può bloccarlo.

## Togliere QG dalla TV

Elimina il segnalibro e, in QG, **Impostazioni → Home → Togli il link**: smette subito di funzionare.
