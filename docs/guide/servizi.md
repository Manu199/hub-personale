# Collegare i servizi

[← Pagina principale](../../README.md)

Sono tutti **facoltativi**: senza, la sezione dice che non è configurata e il resto funziona. Per ognuno
scrivi alcune righe nel file `.env` sul server (togliendo il `#` davanti), poi applica con:

```sh
docker compose up -d
```

> Password e chiavi vanno **solo** nel `.env`: non in una chat, né su GitHub.

| Servizio                                         | Cosa accende                                  | Costo          |
| ------------------------------------------------ | --------------------------------------------- | -------------- |
| [Nextcloud](#nextcloud)                          | Drive, Libri, allegati del diario, backup     | Gratis         |
| [Navidrome](#navidrome)                          | Musica                                        | Gratis         |
| [Finnhub](#finnhub)                              | Prezzi USA in tempo reale                     | Piano gratuito |
| [Proxmox](#proxmox)                              | CPU, memoria e container nella pagina Homelab | Gratis         |
| [Wallet](#wallet-di-budgetbakers)                | Saldi e movimenti nelle Spese                 | Serve Premium  |
| [Registro scolastico](#registro-scolastico-sogi) | Verifiche e compiti nel calendario            | Il tuo account |
| [Ore di lavoro](#ore-di-lavoro)                  | Pagina Lavoro, dal foglio Google              | Gratis         |
| [Meteo](#meteo)                                  | Città della pagina Oggi                       | Senza chiave   |
| [Notifiche ntfy](#notifiche)                     | Avvisi anche senza browser                    | Gratis         |

## Nextcloud

1. In Nextcloud: **Impostazioni personali → Sicurezza → Crea nuova password per l'applicazione**, con nome
   «QG». Copiala.
2. Nel `.env`:

   ```ini
   NEXTCLOUD_URL=http://192.168.1.50:8080
   NEXTCLOUD_USER=tuo-utente
   NEXTCLOUD_APP_PASSWORD=
   ```

   L'indirizzo è quello con cui **il server di QG** raggiunge Nextcloud: va bene quello interno.

3. Apri **Drive**: devi vedere i tuoi file.

QG usa due cartelle: `/Libri` per i PDF da leggere e `/QG` per allegati e backup. Se Nextcloud si spegne, il
Drive lo dice e si riaccende da solo.

## Navidrome

1. In Navidrome crea un utente dedicato, **non amministratore**.
2. Nel `.env`:

   ```ini
   NAVIDROME_URL=http://192.168.1.30:4533
   NAVIDROME_USER=qg
   NAVIDROME_PASSWORD=
   ```

Il browser parla solo con QG, quindi la musica funziona fuori casa senza pubblicare Navidrome. Per
installarlo da zero: [guida a Navidrome](../../infra/navidrome/README.md).

## Finnhub

Senza chiave tutti i prezzi arrivano da Yahoo Finance, in ritardo di circa 15 minuti. Con la chiave gratuita
di [finnhub.io](https://finnhub.io) i titoli USA arrivano in tempo reale:

```ini
FINNHUB_API_KEY=
```

## Proxmox

Serve un token che può **solo leggere**. I passi, voce per voce, sono in
[`.env.example`](../../.env.example): utente `qg`, token `qg@pve!qg`, ruolo `PVEAuditor`. Poi:

```ini
PROXMOX_URL=https://192.168.1.2:8006
PROXMOX_TOKEN_ID=qg@pve!qg
PROXMOX_TOKEN_SECRET=
PROXMOX_TLS_FINGERPRINT=AB:CD:...
```

I servizi da controllare si aggiungono invece dalla pagina **Homelab**, senza toccare il `.env`.

## Wallet di BudgetBakers

Nell'app web di Wallet: **Impostazioni → API Tokens**. Il token va in `WALLET_API_TOKEN`. In **Spese**
compare la scheda Wallet; con «Copia su Wallet» le spese scritte in QG finiscono nel conto contanti.

## Registro scolastico (SOGI)

Funziona con i registri SOGI e il tuo account. I valori da cercare nel browser sono spiegati in
[`.env.example`](../../.env.example). Prova senza salvare niente:

```sh
docker compose exec qg node dist/cli.js school:prova
```

Se il registro rifiuta l'accesso, QG non riprova da solo, per non farti bloccare l'account.

## Ore di lavoro

Legge un foglio Google tramite uno script tuo, in sola lettura. Fa coppia con il bot Telegram che lo
compila: [guida al bot](../../infra/n8n/README.md).

## Meteo

```ini
WEATHER_LOCATION=Roma
WEATHER_LATITUDE=41.9
WEATHER_LONGITUDE=12.5
```

Altre città si aggiungono dalla pagina **Meteo**.

## Notifiche

Quelle del browser non richiedono nulla nel `.env`: **Impostazioni → Notifiche → Attiva le notifiche**, su
ogni dispositivo. Servono `https://` e, su iPhone, l'app sulla schermata Home.

Per [ntfy](https://ntfy.sh) indica nella stessa pagina il server, l'argomento e, se è protetto, il token.
