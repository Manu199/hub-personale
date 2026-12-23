# QG sulla Fire TV Stick

[← Tutte le guide](README.md)

QG si apre in **Silk**, il browser di Amazon, oppure parte da solo come
[salvaschermo](#come-salvaschermo-fire-os-7). Vedi una schermata
fatta per la TV, con ora grande, meteo e i riquadri che scegli. Si aggiorna da sola ogni minuto e si
può solo guardare.

![La schermata di QG sulla TV](../immagini/tv.jpg)

I nomi delle voci possono cambiare un po' secondo il modello e la lingua.

| Come vuoi usarlo                | Cosa seguire                                                   |
| ------------------------------- | -------------------------------------------------------------- |
| Lo apro io quando serve         | Passi 1, 2 e 3                                                 |
| Parte da solo come salvaschermo | Passo 1, poi [Come salvaschermo](#come-salvaschermo-fire-os-7) |
| Voglio solo cambiare il link    | [Cambiare il link](#cambiare-il-link)                          |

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

Solo se usi il segnalibro in Silk. Per QG come salvaschermo salta questo passo.

**Impostazioni → Display e suoni → Salvaschermo → Ora di inizio → Mai.**

La Fire TV ha anche una sospensione sua, che non si può togliere dalle impostazioni: se la TV si spegne
da sola, riapri il segnalibro.

## Come salvaschermo (Fire OS 7)

Dipende dal modello. La versione è in **Impostazioni → La mia Fire TV → Informazioni**.

| Sistema                                          | Modelli                                                                              | Salvaschermo con QG                                                        |
| ------------------------------------------------ | ------------------------------------------------------------------------------------ | -------------------------------------------------------------------------- |
| Fire OS 7                                        | Stick di terza generazione e Lite (2020), 4K Max prima generazione (2021), HD (2024) | Possibile, con i passi qui sotto                                           |
| Fire OS 8                                        | 4K e 4K Max di seconda generazione (2023), 4K Plus (2025)                            | Incerto: Amazon lo ha bloccato su molti apparecchi, va provato sul singolo |
| Vega OS (la versione inizia con «OS 1» o «OS 2») | 4K Select (2025), 4K e HD del 2026                                                   | Non risulta un modo                                                        |

Negli ultimi due casi resta il segnalibro in Silk con il salvaschermo di Amazon su **Mai**.

Il PC costruisce una piccola app che mostra solo la schermata di QG, la installa sulla Fire TV e la
imposta come salvaschermo. Servono **Docker Desktop** aperto e PC e Fire TV sulla stessa rete.

1. Sulla Fire TV: **Impostazioni → La mia Fire TV → Opzioni sviluppatore → Debug ADB → Attivo**. Se la
   voce non c'è, in **Informazioni** premi sette volte sul nome del dispositivo.
2. Leggi l'indirizzo IP in **Informazioni → Rete**.
3. Tieni pronto il link del passo 1 (`https://…/schermo#…`).
4. Sul PC, nella cartella del progetto:

   ```powershell
   powershell -ExecutionPolicy Bypass -File .\infra\fire-tv\fire-tv.ps1
   ```

   La prima volta prepara gli strumenti e può restare **qualche minuto senza chiedere niente**: vedi
   [Il comando sembra fermo](#il-comando-sembra-fermo).

5. Scrivi l'IP. Sulla TV compare una richiesta: scegli **Consenti sempre**.
6. Incolla il link: non si vede mentre lo incolli. Alla fine la schermata si apre per prova: chiudila con Indietro.
7. In **Impostazioni → Display e suoni → Salvaschermo → Ora di inizio** scegli dopo quanto deve partire.
   Non toccare le altre voci: potrebbero rimettere quello di Amazon.
8. Spegni il **Debug ADB**: serve solo per installare.

Il link resta solo nella Fire TV, non nel file dell'app. Un aggiornamento della Fire TV può rimettere il
salvaschermo di Amazon: in quel caso ripeti dal punto 4.

### Cambiare il link

Per mostrare riquadri diversi **non serve un link nuovo**: modifica il profilo della TV in QG e la schermata
si aggiorna entro un minuto. Se invece vuoi proprio un altro link:

1. In QG: **Impostazioni → Home**, profilo della TV, **Crea un link nuovo**. Copialo subito: quello di
   prima smette di funzionare.
2. Sulla Fire TV riattiva il **Debug ADB**.
3. Rilancia il comando del punto 4, scrivi l'IP e incolla il link nuovo.
4. Spegni di nuovo il **Debug ADB**.

### Il comando sembra fermo

La prima volta, o dopo aver svuotato la cache di Docker, il PC scarica gli strumenti per costruire l'app
(circa 800 MB). Dura qualche minuto e in quel tempo non chiede niente. Per capire se lavora ancora, apri
un'altra finestra di PowerShell:

```powershell
docker images qg-fire-tv
```

Se compare una riga `qg-fire-tv`, gli strumenti ci sono già da una volta precedente. Puoi interrompere con
**Ctrl + C** e saltare l'attesa, dalla cartella del progetto:

```powershell
docker run --rm -it -v "${PWD}\infra\fire-tv\.state:/state" qg-fire-tv install.sh installa
```

Se hai appena aggiornato il progetto, usa invece il comando normale: così l'app viene ricostruita con le
novità.

### Lo schermo si spegne dopo 20-30 minuti

La Fire TV spegne tutto dopo circa 20 minuti senza telecomando, anche col salvaschermo acceso, e nei
menu non c'è la voce per cambiarlo. Con il **Debug ADB** attivo:

```powershell
powershell -ExecutionPolicy Bypass -File .\infra\fire-tv\fire-tv.ps1 spegnimento
```

Scrivi l'IP e dopo quante ore deve spegnersi (0 = mai). Meglio qualche ora che mai: la TV consuma, e
sugli OLED un'immagine ferma può lasciare il segno. Se si spegne ancora, controlla il risparmio
energetico nelle impostazioni **della TV**. Un aggiornamento può rimettere i 20 minuti: ripeti.

### Tornare a quello di Amazon

Rimette salvaschermo e tempi di prima, e toglie l'app:

```powershell
powershell -ExecutionPolicy Bypass -File .\infra\fire-tv\fire-tv.ps1 ripristina
```

## Se qualcosa non va

| Cosa vedi                             | Cosa fare                                                                                |
| ------------------------------------- | ---------------------------------------------------------------------------------------- |
| Il comando non chiede niente          | Sta preparando gli strumenti: vedi [Il comando sembra fermo](#il-comando-sembra-fermo)   |
| «Docker non risponde»                 | Apri Docker Desktop, aspetta che sia pronto e rilancia                                   |
| «La Fire TV non risponde»             | Controlla l'IP, che PC e TV siano sulla stessa rete e che il Debug ADB sia attivo        |
| La pagina di accesso con password     | Hai aperto l'indirizzo senza `/schermo#…`: riscrivi il link per intero                   |
| Un messaggio che il link non è valido | C'è un errore di battitura, oppure hai creato un link nuovo: quello vecchio non vale più |
| «Senza collegamento: riprovo da solo» | Controlla il Wi-Fi della Fire TV e che il server sia acceso                              |
| Il salvaschermo resta nero            | QG non risponde: controlla rete e server, la schermata riprova ogni 15 secondi           |
| I bordi sono tagliati                 | Menu di Silk → Impostazioni → regola le dimensioni dello schermo                         |
| Le scritte sono troppo piccole        | Nel menu di Silk passa dalla versione desktop a quella predefinita, o viceversa          |

## Usare QG completo sulla TV

In Silk puoi anche aprire `https://qg.tuodominio.it` e accedere, ma col telecomando è scomodo e chi usa
la TV vedrebbe tutto, diario compreso. Meglio il link di sola lettura.

## Togliere QG dalla TV

Elimina il segnalibro (o usa `ripristina`, se è il salvaschermo) e, in QG, **Impostazioni → Home → Togli il link**: smette subito di funzionare.
