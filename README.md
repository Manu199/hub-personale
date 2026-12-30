<div align="center">

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="brand/logo/qg-logo-verticale-dark.svg">
  <img src="brand/logo/qg-logo-verticale-light.svg" alt="QG · Quartier Generale" width="260">
</picture>

**Il tuo centro di comando personale, sul tuo server.**

Diario, calendario, file, libri, musica, mercati, abitudini e spese in un'unica app<br>
che funziona su telefono, computer e TV.

[**Provalo in 5 minuti**](#provalo-in-5-minuti) ·
[Installalo sui dispositivi](docs/installazione/README.md) ·
[Guide](#guide) ·
[Sicurezza](#sicurezza-e-dati)

<br>

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/immagini/oggi-scuro.jpg">
  <img src="docs/immagini/oggi-chiaro.jpg" alt="La pagina Oggi: impegni, to-do, abitudini, mercati, spese e stato dei servizi" width="880">
</picture>

<sub>Le schermate usano dati inventati. L'immagine segue il tema chiaro o scuro di GitHub.</sub>

</div>

## Cos'è

QG è un sito che installi sul tuo server e usi come un'app. È pensato per **una persona sola**: un
solo account e i dati in un database sul tuo server. Se hai già Nextcloud o Navidrome li collega; se
non li hai, le altre sezioni funzionano lo stesso.

## Cosa c'è dentro

| Ogni giorno                                                                       | Studio e tempo libero                                                   |
| --------------------------------------------------------------------------------- | ----------------------------------------------------------------------- |
| **Oggi**: tutto in una pagina, con riquadri da spostare a piacere                 | **Libri**: i tuoi PDF con pagine che si sfogliano, segnalibri e ripresa |
| **Diario**: Markdown, tag, collegamenti, ricerca e voci private cifrate           | **Ripasso**: schede a ripetizione spaziata create dal diario            |
| **Calendario**: ricorrenze, orario di scuola, promemoria, feed per altri telefoni | **Musica**: la libreria di Navidrome, anche in qualità originale        |
| **Attività e abitudini**: scadenze, sotto-attività, serie e costanza              | **Curiosità**: un fatto e qualche parola nuova al giorno                |

| Soldi                                                               | Casa e strumenti                                                       |
| ------------------------------------------------------------------- | ---------------------------------------------------------------------- |
| **Mercati**: prezzi, grafici, portafoglio, avvisi, segnali, notizie | **Drive**: i file di Nextcloud, con caricamenti che riprendono da soli |
| **Spese**: inserimento veloce e confronto con il mese prima         | **Homelab**: stato dei servizi e del nodo Proxmox, con avvisi          |
| **Wallet**: saldi e movimenti da BudgetBakers                       | **Segnalibri** da leggere e **Meteo** di più città                     |

E in tutta l'app: ricerca con `Ctrl + K`, notifiche, temi chiaro, sabbia e scuro.
Come si usa ogni sezione: [guida alle funzioni](docs/guide/funzioni.md).

<div align="center">

<img src="docs/immagini/tel-oggi.jpg" alt="Oggi sul telefono" width="200">
<img src="docs/immagini/tel-diario.jpg" alt="Diario sul telefono" width="200">
<img src="docs/immagini/tel-abitudini.jpg" alt="Abitudini sul telefono" width="200">
<img src="docs/immagini/tel-lettore.jpg" alt="Un libro aperto sul telefono" width="200">

</div>

<details>
<summary><b>Altre schermate</b>: calendario, mercati, TV</summary>
<br>

![Calendario del mese](docs/immagini/calendario.jpg)

![Grafico di un titolo](docs/immagini/mercati.jpg)

![La schermata per la TV](docs/immagini/tv.jpg)

</details>

## Provalo in 5 minuti

Servono [Git](https://git-scm.com/) e [Docker](https://www.docker.com/products/docker-desktop/) acceso.
I comandi sono per PowerShell; quelli per Linux sono nella [guida del server](docs/installazione/server.md).

**1. Scarica il progetto**

```powershell
git clone https://github.com/Manu199/hub-personale.git
cd hub-personale
Copy-Item .env.example .env
```

**2. Crea la chiave segreta** e incolla la riga `QG_SECRET_KEY=…` che compare nel file `.env`, al posto
di quella vuota

```powershell
docker compose run --rm --build qg node dist/cli.js generate-secret
```

**3. Avvia**

```powershell
docker compose up -d
```

**4. Leggi il codice di configurazione**

```powershell
docker compose logs qg
```

**5. Apri <http://localhost:3000>**, scegli la password e inserisci il codice.

Per usarlo davvero, con il telefono e le notifiche, serve un indirizzo `https://`:
[guida del server](docs/installazione/server.md).

## Installalo sui tuoi dispositivi

Non c'è niente da scaricare da uno store: si installa dal browser.

| Dispositivo                      | Guida                                                   | Cosa ottieni                                |
| -------------------------------- | ------------------------------------------------------- | ------------------------------------------- |
| Server (Docker, Proxmox)         | [server.md](docs/installazione/server.md)               | Il server che fa girare tutto               |
| iPhone e iPad                    | [iphone-ipad.md](docs/installazione/iphone-ipad.md)     | App completa con notifiche                  |
| Widget per iPhone                | [widget-iphone.md](docs/installazione/widget-iphone.md) | Calendario e curiosità sulla schermata Home |
| Android                          | [android.md](docs/installazione/android.md)             | App completa con notifiche                  |
| Windows                          | [windows.md](docs/installazione/windows.md)             | App in una finestra sua                     |
| Mac                              | [mac.md](docs/installazione/mac.md)                     | App nel Dock                                |
| Fire TV Stick                    | [fire-tv-stick.md](docs/installazione/fire-tv-stick.md) | Schermata o salvaschermo in TV              |
| Altre TV, tablet a muro, monitor | [tv-e-schermi.md](docs/installazione/tv-e-schermi.md)   | Schermata da guardare                       |

## Guide

| Guida                                                 | A cosa serve                                                        |
| ----------------------------------------------------- | ------------------------------------------------------------------- |
| [Le funzioni](docs/guide/funzioni.md)                 | Come si usa ogni sezione                                            |
| [Formule per le azioni](docs/guide/formule-azioni.md) | Segnali di QG e altre regole di entrata e uscita, spiegate          |
| [Collegare i servizi](docs/guide/servizi.md)          | Nextcloud, Navidrome, Finnhub, Proxmox, Wallet, registro scolastico |
| [Backup e ripristino](docs/guide/backup.md)           | Copie automatiche e come tornare indietro                           |
| [Sviluppo](docs/guide/sviluppo.md)                    | Modificare il codice, test, struttura                               |
| [Servizi di contorno](infra/README.md)                | Bot Telegram delle ore, Navidrome, Pi-hole, app per Fire TV         |
| [Identità grafica](brand/README.md)                   | Logo, icone, colori e caratteri                                     |
| [Specifica](docs/PROMPT.md) e [piano](docs/PIANO.md)  | Come è nato il progetto e perché è fatto così                       |

## Com'è fatto

```mermaid
flowchart TB
  D["Telefono · PC · TV"] -->|HTTPS| P["Proxy<br>(Nginx Proxy Manager)"]
  P --> Q["QG<br>un solo container"]
  Q --- DB[("SQLite")]
  Q -.-> N["Nextcloud<br>file, libri, backup"]
  Q -.-> M["Navidrome<br>musica"]
  Q -.-> X["Proxmox<br>stato del nodo"]
  Q -.-> I["Prezzi, meteo,<br>notifiche"]
```

Le linee tratteggiate sono facoltative. Un container solo: API in Fastify, app in React, database
SQLite, tutto in TypeScript.

## Sicurezza e dati

- **Accesso:** password, verifica in due passaggi, blocco dopo troppi tentativi e avviso a ogni nuovo
  dispositivo.
- **Voci private del diario:** cifrate con una frase che conosci solo tu. Senza quella frase, o la chiave
  di recupero, nessuno può rileggerle.
- **Segreti:** stanno solo nel file `.env` del server, mai nel codice né nel browser.
- **Consiglio:** da fuori casa la strada più sicura è una VPN (per esempio WireGuard). Se pubblichi il sito
  su internet, attiva subito la verifica in due passaggi.

I dati dei mercati sono informativi e non sono consulenza finanziaria.
