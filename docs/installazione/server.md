# QG sul server

[← Tutte le guide](README.md)

Come mettere QG su un server di casa, con un indirizzo `https://`. Per una prova veloce sul PC bastano i
[cinque passi del README](../../README.md#provalo-in-5-minuti).

## Cosa serve

- Un computer sempre acceso con **Docker** e **Docker Compose v2**: un mini PC, una macchina virtuale, un
  container Proxmox.
- **1 GB di RAM** e circa 10 GB di disco. QG in funzione ne usa poca; è la costruzione dell'immagine a
  chiederne di più (vedi [server piccolo](#server-piccolo-costruisci-sul-pc)).
- Per il telefono e le notifiche: un **dominio** e un proxy con certificato. Qui l'esempio è Nginx Proxy
  Manager.

> Su Proxmox va bene una macchina virtuale Debian. Docker dentro un container LXC funziona, ma Proxmox lo
> sconsiglia.

## 1. Scarica e configura

```sh
git clone https://github.com/Manu199/hub-personale.git
cd hub-personale
cp .env.example .env
docker compose run --rm --build qg node dist/cli.js generate-secret
```

Apri `.env` e compila queste righe. Le altre sono spiegate nel file e possono aspettare.

| Riga            | Cosa scrivere                                                                      |
| --------------- | ---------------------------------------------------------------------------------- |
| `QG_SECRET_KEY` | La riga stampata dal comando. **Conservane una copia** nel gestore di password     |
| `PUBLIC_URL`    | L'indirizzo con cui apri il sito, per esempio `https://qg.tuodominio.it`           |
| `QG_BIND`       | `127.0.0.1` se il proxy è sullo stesso server, `0.0.0.0` se è su un'altra macchina |
| `TRUST_PROXY`   | L'indirizzo IP del proxy, per esempio `192.168.1.10`                               |

Con `QG_BIND=0.0.0.0` limita la porta 3000 col firewall, in modo che ci arrivi solo il proxy.

## 2. Avvia

```sh
docker compose up -d
docker compose ps
```

La colonna `STATUS` deve diventare `healthy` in circa 30 secondi.

## 3. Metti l'indirizzo `https://`

In **Nginx Proxy Manager → Proxy Hosts → Add Proxy Host**:

| Scheda      | Valori                                                                                                |
| ----------- | ----------------------------------------------------------------------------------------------------- |
| **Details** | Dominio `qg.tuodominio.it`, schema `http`, IP del server, porta `3000`, **Websockets Support** attivo |
| **SSL**     | Nuovo certificato Let's Encrypt, **Force SSL** attivo                                                 |

Se più avanti i caricamenti nel Drive falliscono con «413», aggiungi nella scheda **Advanced**:

```nginx
client_max_body_size 20m;
```

## 4. Crea il tuo account

1. Apri `https://qg.tuodominio.it`: compare **Crea il tuo account**.
2. Leggi il codice di configurazione, che il server scrive nei suoi log:

   ```sh
   docker compose logs qg
   ```

3. Scegli la password e inserisci il codice. Così nessun altro può creare l'account al posto tuo.
4. Vai in **Impostazioni → Sicurezza** e attiva la **verifica in due passaggi**.

Ora puoi [installarlo sui dispositivi](README.md) e [collegare i servizi](../guide/servizi.md).

## Aggiornare

Prima fai una copia da **Impostazioni → Backup → Esegui un backup ora**, poi:

```sh
git pull
docker compose up -d --build
```

Il database si aggiorna da solo all'avvio. Sui dispositivi tocca **Aggiorna** quando compare l'avviso.

## Server piccolo: costruisci sul PC

Con poca RAM la costruzione può rallentare o bloccare il server. Falla sul PC e manda l'immagine pronta:

```sh
docker compose build
docker save quartier-generale:latest | ssh utente@server docker load
```

Poi sul server, nella cartella del progetto: `docker compose up -d`.

Su Windows lancia questi comandi da **Git Bash**: PowerShell 5 rovina i dati che passano tra i due programmi.

## Comandi utili

| Comando                                                   | Cosa fa                                           |
| --------------------------------------------------------- | ------------------------------------------------- |
| `docker compose logs -f qg`                               | Mostra i log mentre arrivano                      |
| `docker compose restart qg`                               | Riavvia                                           |
| `docker compose exec qg node dist/cli.js reset-password`  | Imposta una password nuova                        |
| `docker compose exec qg node dist/cli.js disable-2fa`     | Toglie la verifica in due passaggi                |
| `docker compose exec qg node dist/cli.js revoke-sessions` | Esce da tutti i dispositivi                       |
| `docker compose down`                                     | Ferma QG. **I dati restano** nel volume `qg-data` |

## Se qualcosa non va

| Cosa vedi                                      | Cosa fare                                                              |
| ---------------------------------------------- | ---------------------------------------------------------------------- |
| Il container si riavvia di continuo            | Leggi `docker compose logs qg`: di solito manca un valore nel `.env`   |
| «502 Bad Gateway» dal proxy                    | Il proxy non arriva a QG: controlla IP, porta, `QG_BIND` e firewall    |
| Si apre, ma non accetta la password            | `PUBLIC_URL` deve essere identico all'indirizzo che scrivi nel browser |
| Il registro accessi mostra sempre lo stesso IP | Imposta `TRUST_PROXY` con l'IP del proxy                               |
| Il codice di configurazione non va bene        | Cambia a ogni riavvio: usa l'ultimo che compare nei log                |

## Disinstallare

`docker compose down` toglie il container e lascia i dati. Per cancellare **anche i dati, senza ritorno**:
`docker compose down -v`.
