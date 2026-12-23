# Bot ore di lavoro (n8n + Telegram + Google Sheets)

[← Servizi di contorno](../README.md)

Scrivi al tuo bot Telegram e lui aggiorna gli orari del giorno nel foglio Google «Work hours».
Gira su n8n self-hosted (nessun limite di esecuzioni) in un container dedicato del Proxmox.

## Come si usa

| Messaggio     | Inizio  | Fine     | Giorno               |
| ------------- | ------- | -------- | -------------------- |
| `ok`          | 6.00.00 | 14.00.00 | oggi                 |
| `9`           | 6.00.00 | 9.00.00  | oggi                 |
| `6,14`/`6 14` | 6.00.00 | 14.00.00 | oggi                 |
| `6:30,14:30`  | 6.30.00 | 14.30.00 | oggi                 |
| `7,15 03/04`  | 7.00.00 | 15.00.00 | 3 aprile             |
| `ieri ok`     | 6.00.00 | 14.00.00 | ieri                 |
| `/start`, `?` | —       | —        | risponde con l'aiuto |

| Messaggio                | Cosa segna                                |
| ------------------------ | ----------------------------------------- |
| `M`                      | oggi malattia                             |
| `M 7/12` oppure `M 7,12` | il 7 dicembre malattia                    |
| `M 7,12 11,12`           | malattia dal 7 all'11 dicembre            |
| `F …` (anche `ferie …`)  | come `M`, ma ferie: 8 h al giorno scalate |
| `ieri M`, `ieri F`       | ieri                                      |

- Maiuscole e spazi in più non contano; «oggi» è sempre quello di Roma.
- Riscrivere lo stesso giorno **sostituisce** inizio e fine (le altre colonne sono formule e
  il bot non le tocca).
- Una data senza anno più di un mese nel futuro vale per l'anno scorso (`ok 31/12` il 2 gennaio).
- `M`/`F` scrivono la lettera nella colonna I dei giorni lavorativi e ne svuotano gli orari; sabati,
  domeniche e festivi (colonna L del foglio) vengono saltati. Al massimo 31 giorni per messaggio,
  anche a cavallo di due mesi. Segnare le ore di un giorno toglie la M/F.
- Se il foglio del mese non c'è, il bot lo crea copiando il mese precedente: scrive il mese in A2,
  svuota orari, M/F, netto e IRPEF della busta, e riscrive le formule.
- Risposta: `✅ Ven 04/12/2026: 6:00–14:00 (8:00 h)` + il totale del mese preso dal foglio.
- Se qualcosa va storto (Google irraggiungibile, foglio non condiviso…) arriva un messaggio ⚠️.
- Risponde solo alla tua chat (`TELEGRAM_CHAT_ID` nel `.env`); gli altri messaggi vengono ignorati.

### Un documento per anno

Il foglio ha l'anno in D1, quindi ogni anno ha il suo documento. A gennaio: fai una copia di
«Work hours», scrivi il nuovo anno in D1, svuota gli orari e aggiungi il suo ID a `DOCUMENTI_ORE`
nel `.env` di n8n, poi rilancia `sh /opt/n8n/install-workflow.sh`. Lo script già pubblicato apre il
documento giusto da solo (è tuo, quindi può aprire anche la copia). Finché manca, il bot te lo ricorda invece di scrivere nel posto sbagliato.

## Calcoli dello stipendio

Gli importi stanno solo nel foglio, nella scheda **Parametri** (retribuzione, ERN, divisore orario,
maggiorazioni, malattia, ferie/ROL/ex festività, INPS, addizionali, festività): ogni mese li legge
da lì e si ricalcola da solo quando il bot o tu scrivete qualcosa.

- Colonne per giorno (I–Q): `Tipo` (M/F), ore, ore di notte (22–6), giorno (`FEST`/`DOM`/`SAB`),
  ore di malattia/ferie, ore della settimana, straordinario, extra in €, valore del giorno in €.
- Riquadro F/G (lo legge anche QG): paga oraria, totale ore (G18), ore straordinarie, **lordo del
  mese** (retribuzione + straordinari e maggiorazioni − ore feriali passate senza ore né M/F −
  malattia oltre i giorni al 100%; a dicembre + tredicesima), **netto stimato** (INPS, IRPEF 2026 a
  scaglioni con detrazioni e cuneo fiscale, addizionali), netto e IRPEF della busta (a mano),
  scarto busta − stima, rateo di tredicesima, totali dell'anno, ferie maturate/usate/residue,
  giorni di malattia, ROL ed ex festività maturati, ore non giustificate.
- Colonne S/T: i passaggi del calcolo (Pasquetta, reddito annuo, IRPEF, detrazioni…).
- I totali dell'anno sommano i mesi da Gennaio a quello del foglio con `INDIRECT`: la formula è la
  stessa in ogni mese e un mese che manca conta zero.
- Le ipotesi del netto stimato sono scritte anche in fondo a Parametri.
- Come la busta: paga oraria = retribuzione / 173, quota giornaliera = retribuzione / 26; le ore di
  domenica sono «mancato riposo» (+40%); festivi di domenica e festività soppresse (4 novembre,
  Parametri F) sono pagati a parte come «festività non godute» (colonna R); ratei di tredicesima,
  ferie, ROL ed ex festività dal mese di assunzione se lavorato almeno 15 giorni.

Per scrivere le formule in un foglio che non le ha ancora (una volta sola): nell'editor Apps
Script scegli la funzione **`sistemaFoglio`** ed eseguila. Crea Parametri se manca (senza importi:
scrivi tu retribuzione mensile lorda in B2, ERN in B3 e, dalla busta, data di assunzione in B26,
premio presenza in B27, detrazione annua in B28 e percentuale del bonus cuneo in B29), riscrive le formule di tutti i mesi e
lascia stare quello che hai scritto a mano (netto, IRPEF, ferie della busta in G30/G31). Si può
rieseguire quando vuoi.

## Come è fatto

```
Telegram ──HTTPS──▶ NPM (n8n.tuodominio.duckdns.org, solo /webhook/)
                      ▼
                    LXC 109 «n8n» <IP-N8N>:5678 (editor solo da casa)
                      ▼
       Telegram Trigger → solo la mia chat → Interpreta messaggio
         → Scrivi nel foglio (POST all'Apps Script) → Conferma → Invia risposta
                      ▼
                    Apps Script dentro «Work hours» (gira come te): trova la riga, scrive
                    Inizio/Fine (o M/F), crea il mese se manca, risponde con quello che calcola
                    il foglio
```

| File                     | Cosa contiene                                                                  |
| ------------------------ | ------------------------------------------------------------------------------ |
| `docker-compose.yml`     | n8n con versione fissata, volume `n8n-data`, riavvio automatico                |
| `.env.example`           | modello del `.env` (chiave di cifratura, URL e segreto dell'Apps Script)       |
| `code/*.js`              | il codice dei nodi Code (testato in `test/workflow.test.ts`)                   |
| `apps-script/bot-ore.gs` | lo script del foglio, senza segreto (testato in `test/apps-script.test.ts`)    |
| `build-workflow.mjs`     | genera `workflow.json` e `error-workflow.json` dal codice; chat id e documenti |
| `install-workflow.sh`    | importa e pubblica i due workflow con credenziale Telegram, URL e segreto      |
| `backup.sh`              | backup notturno                                                                |

Il foglio è modificato da un **Apps Script** pubblicato come app web: gira con il tuo account,
quindi niente Google Cloud, service account o chiavi (l'organizzazione Google ne blocca la
creazione). Accetta solo richieste con il segreto lungo condiviso con n8n (`APPS_SCRIPT_SECRET`).
Gli orari sono scritti come `6.00.00`, come se li digitassi tu, così le formule li leggono come ore.

## Installazione da zero

Sul Proxmox (`root@<IP-PROXMOX>`):

```sh
pct create 109 local:vztmpl/debian-13-standard_13.1-2_amd64.tar.zst --hostname n8n \
  --cores 2 --memory 1024 --swap 512 --rootfs local-lvm:8 \
  --net0 name=eth0,bridge=vmbr0,gw=192.168.1.1,ip=<IP-N8N>/24,type=veth \
  --nameserver 192.168.1.1 --features nesting=1,keyctl=1 --unprivileged 1 --onboot 1 \
  --timezone Europe/Rome
pct start 109
pct exec 109 -- sh -c 'apt-get update && apt-get install -y --no-install-recommends \
  docker.io docker-cli docker-compose ca-certificates curl'
```

Nel container, copia questa cartella in `/opt/n8n`, poi:

```sh
cd /opt/n8n
umask 077 && sed "s/^N8N_ENCRYPTION_KEY=.*/N8N_ENCRYPTION_KEY=$(openssl rand -hex 32)/" \
  .env.example > .env
docker compose up -d
echo '45 3 * * * root /opt/n8n/backup.sh >> /var/log/n8n-backup.log 2>&1' > /etc/cron.d/n8n-backup
```

**Salva subito `N8N_ENCRYPTION_KEY`** (`cat /opt/n8n/.env`) nel tuo password manager.

### Passi manuali (una volta sola)

1. **Router**: riserva <IP-N8N> al MAC del container (Proxmox → 109 → Rete).
2. **n8n**: apri `http://<IP-N8N>:5678` da casa e crea l'account proprietario.
3. **Bot Telegram**: in @BotFather → `/mybots` → il tuo bot → _API Token_ → _Revoke_ per averne uno
   nuovo. In n8n → _Credentials_ → _Telegram API_, incolla il token (il nome
   non conta se è l'unica credenziale Telegram; se ne hai più di una chiama questa
   **`Telegram bot ore`**).
4. **Apps Script**:
   1. prepara lo script con il segreto (dal repo, sul PC):
      `ssh … 'pct exec 109 -- sed -n "s/^APPS_SCRIPT_SECRET=//p" /opt/n8n/.env'` e sostituisci
      `__SEGRETO__` in `apps-script/bot-ore.gs` (una copia, mai quella del repo); sostituisci
      anche `__SEGRETO_LETTURA__` con un secondo segreto lungo, diverso (per esempio
      `openssl rand -hex 32`): è quello che QG usa per leggere le ore (`WORK_HOURS_SECRET`) e non
      permette di scrivere. Se lo lasci com'è, la lettura resta spenta;
   2. apri «Work hours» → _Estensioni → Apps Script_, cancella il contenuto di `Codice.gs`,
      incolla lo script, salva;
   3. _Esegui il deployment → Nuovo deployment_ → tipo **App web**, _Esegui come_: **Me**,
      _Chi ha accesso_: **Chiunque** → _Esegui il deployment_ → autorizza con il tuo account
      (_Avanzate → Vai a … (non sicuro) → Consenti_: lo script è tuo);
   4. copia l'URL dell'app web (`https://script.google.com/macros/s/…/exec`) in `APPS_SCRIPT_URL`
      nel `.env`.
5. Se modifichi lo script: incolla la nuova versione mantenendo le due righe `SEGRETO` e
   `SEGRETO_LETTURA` che hai già, poi _Esegui il deployment → Gestisci deployment → ✏️ → Versione:
   Nuova versione_, così l'URL resta lo stesso. Nel `.env` di QG: `WORK_HOURS_URL` = lo stesso URL,
   `WORK_HOURS_SECRET` = `SEGRETO_LETTURA`, `WORK_HOURS_DOCUMENTS=2026=<ID del documento>`.
6. **Nginx Proxy Manager** → _Proxy Hosts → Add_:
   - Domain `n8n.tuodominio.duckdns.org`, scheme `http`, IP `<IP-N8N>`, porta `5678`,
     _Block Common Exploits_ attivo;
   - _SSL_: nuovo certificato Let's Encrypt, _Force SSL_, _HTTP/2_;
   - _Advanced_, per esporre solo i webhook:
     ```nginx
     if ($request_uri !~ ^/webhook/) { return 404; }
     ```
7. Importa e pubblica i workflow: `sh /opt/n8n/install-workflow.sh`.

## Prova end-to-end

1. Manda `?` al bot → risponde con l'aiuto.
2. Manda `ok` → `✅ <oggi>: 6:00–14:00 (8:00 h)` e la riga di oggi nel foglio ha 6:00 / 14:00.
3. Manda `6 10` → la stessa riga diventa 6:00 / 10:00 (sostituita, non duplicata).
4. Controlla il webhook (sostituisci il token, non incollarlo in chat):
   `https://api.telegram.org/bot<TOKEN>/getWebhookInfo` → `url` su `n8n.tuodominio.duckdns.org`,
   nessun `last_error_message`.
5. Da fuori casa `https://n8n.tuodominio.duckdns.org/` deve rispondere 404 (editor non esposto).

## Aggiornare il workflow

Modifica `code/*.js` o `build-workflow.mjs`, poi dal repo:

```sh
node infra/n8n/build-workflow.mjs && pnpm exec vitest run --project n8n
```

Copia `workflow.json`, `error-workflow.json` e `install-workflow.sh` in `/opt/n8n` e rilancia
`sh /opt/n8n/install-workflow.sh` (sovrascrive i due workflow, le credenziali restano).

## Aggiornare n8n

Cambia il tag in `docker-compose.yml` (prima leggi le note di versione n8n), poi:

```sh
cd /opt/n8n && sh backup.sh && docker compose pull && docker compose up -d
```

Se qualcosa non va, rimetti il tag precedente e ripristina l'ultimo backup.

## Backup e ripristino

- Ogni notte alle 03:45 `backup.sh` ferma n8n per pochi secondi, salva il volume e l'export dei
  workflow in `/opt/n8n/backups/n8n-<data>.tar.gz` e tiene gli ultimi 14. Log:
  `/var/log/n8n-backup.log`.
- Le credenziali nel backup sono cifrate: senza `N8N_ENCRYPTION_KEY` non si possono recuperare
  (vanno reinserite).

Ripristino:

```sh
cd /opt/n8n && docker compose stop n8n
mkdir -p /tmp/restore && tar -xzf backups/n8n-<data>.tar.gz -C /tmp/restore
rm -rf /var/lib/docker/volumes/n8n-data/_data/*
tar -xzf /tmp/restore/n8n-data.tar.gz -C /var/lib/docker/volumes/n8n-data/_data
docker compose start n8n && rm -rf /tmp/restore
```

Il `.env` deve contenere la stessa `N8N_ENCRYPTION_KEY` di quando è stato fatto il backup.
