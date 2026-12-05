# Navidrome — la tua musica al posto di Spotify

Navidrome è un server musicale (compatibile Subsonic) che gira nel container **107 «navidrome»**
(Debian 13, `<IP-NAVIDROME>`, pacchetto `.deb` ufficiale, ffmpeg di Debian). Interfaccia web:
<http://<IP-NAVIDROME>:4533>.

## Com'è fatto

| Cosa                | Dove                                                                                                                                       |
| ------------------- | ------------------------------------------------------------------------------------------------------------------------------------------ |
| Libreria musicale   | volume LVM thin `pve/musica` (150 GB), montato sul nodo in `/mnt/musica` (`/etc/fstab`)                                                    |
| Caricamento         | Nextcloud (CT 106): cartella **Musica** dell'utente «<il tuo utente Nextcloud>» (archiviazione esterna «Locale» → `/mnt/musica`)                     |
| Lettura             | Navidrome vede la stessa cartella in **sola lettura** come `/music` (`mp0` di CT 107, `ro=1`)                                              |
| Database e cache    | `/var/lib/navidrome` dentro CT 107                                                                                                         |
| Backup del database | ogni notte alle 04:00, ne tiene 14, in `/backup` = `/mnt/musica/navidrome-backup` sul nodo (`mp1` di CT 107)                               |
| Configurazione      | [`navidrome.toml`](navidrome.toml) → `/etc/navidrome/navidrome.toml`                                                                       |
| Avvio automatico    | CT 107 `onboot: 1` + servizio `navidrome` abilitato; [override systemd](navidrome.service.override.conf) (riparte sempre, aspetta la rete) |

Sul nodo: `libreria/` appartiene a `www-data` di CT 106 (uid 100033), `navidrome-backup/` al
`navidrome` di CT 107 (uid 100999). I file caricati da Nextcloud sono leggibili da tutti, quindi
Navidrome li legge senza poterli modificare.

## Caricare la musica

1. Apri Nextcloud (app sul telefono, client desktop o sito) ed entra in **Musica**.
2. Una cartella per artista e una per album, per esempio
   `Musica/Pink Floyd/1973 - The Dark Side of the Moon/01 Speak to Me.flac`. Metti la copertina
   come `cover.jpg` nella cartella dell'album.
3. Conta soprattutto che i **tag** siano giusti (artista, album, numero traccia, artista
   dell'album): Navidrome organizza in base ai tag, non ai nomi dei file. Per sistemarli in blocco
   usa [MusicBrainz Picard](https://picard.musicbrainz.org/) sul PC prima di caricare.
4. Formati: FLAC, ALAC (`.m4a`), MP3, AAC, Opus, OGG, WAV… anche 24 bit/96 kHz.
5. Navidrome vede i file nuovi in pochi secondi; in ogni caso rifà una scansione ogni ora. Per
   forzarla: interfaccia web → icona attività in alto a destra → **Scansione rapida** (o completa).

Per caricare tutta la libreria la prima volta conviene il client desktop di Nextcloud con la
cartella Musica sincronizzata (o il caricamento dal sito trascinando le cartelle).

La cartella `_prova` contiene due toni di prova (FLAC 24 bit/96 kHz e ALAC) usati per il collaudo:
cancellala da Nextcloud quando hai verificato l'ascolto lossless.

## Primo accesso

Alla prima apertura di <http://<IP-NAVIDROME>:4533> Navidrome chiede di **creare l'utente
amministratore**: fallo subito (finché non esiste, chiunque in casa potrebbe crearlo). Usa una
password lunga e unica, salvata nel tuo gestore di password.

## Ascoltare: app consigliate (client Subsonic)

In ogni app: server `https://musica.tuodominio.duckdns.org` (fuori casa) oppure
`http://<IP-NAVIDROME>:4533` (solo in casa), utente e password di Navidrome.

| Dispositivo | App                                                  | Note                                                          |
| ----------- | ---------------------------------------------------- | ------------------------------------------------------------- |
| iPhone      | **Amperfy** (gratis, open source)                    | download offline, CarPlay; qualità separata Wi-Fi / cellulare |
| iPhone      | play:Sub (a pagamento)                               | alternativa molto curata                                      |
| Android     | **Symfonium** (pagamento una tantum, prova gratuita) | il migliore: offline, Android Auto, cache intelligente        |
| Android     | Tempus (gratis, open source)                         | alternativa gratuita                                          |
| PC/Mac      | **Feishin** (gratis)                                 | app desktop; oppure il sito di Navidrome nel browser          |

### Lossless sul telefono

- Nell'app imposta la qualità in streaming su **Originale / Raw / nessuna transcodifica** per il
  Wi-Fi: ricevi il FLAC/ALAC così com'è. iPhone e Android li riproducono nativamente.
- Su rete mobile scegli **Opus 128–192 kbps**: Navidrome converte al volo con ffmpeg e consumi
  circa 1 MB al minuto invece di 5–10.
- Per i viaggi scarica gli album in offline dall'app (nella qualità che preferisci).
- Il limite si può imporre anche dal server: interfaccia web → **Lettori** → scegli il lettore →
  «Bitrate massimo» / transcodifica.

## Ascoltare dall'hub (pagina Musica di QG)

QG ha un lettore che parla con Navidrome dal server: il browser non vede mai Navidrome, quindi
funziona anche fuori casa senza pubblicarlo su NPM.

1. In Navidrome → **Impostazioni → Utenti → +**: crea l'utente `qg`, **non** amministratore, con
   una password lunga e unica.
2. Nel `.env` di QG (CT 108, `/opt/qg/.env`) aggiungi, scrivendo la password solo lì:
   ```
   NAVIDROME_URL=http://<IP-NAVIDROME>:4533
   NAVIDROME_USER=qg
   NAVIDROME_PASSWORD=…
   ```
3. Riavvia QG (`cd /opt/qg && docker compose up -d`): compare **Musica** nel menu.

La qualità si sceglie per dispositivo dal pulsante della coda: _Originale_ (lossless, se il
browser sa decodificare il formato: FLAC ovunque, ALAC solo su Safari, altrimenti arriva MP3 320),
_Alta_ (MP3 320) o _Risparmio_ (MP3 128, per la rete mobile).

## Accesso da fuori casa (Nginx Proxy Manager)

Questi passi li fai tu nell'interfaccia di NPM (`<IP-NPM>`):

1. **Hosts → Proxy Hosts → Add Proxy Host**
   - Domain: `musica.tuodominio.duckdns.org`
   - Scheme `http`, Forward Hostname/IP `<IP-NAVIDROME>`, Port `4533`
   - Attiva **Block Common Exploits** e **Websockets Support**
2. Scheda **SSL**: «Request a new SSL Certificate» (Let's Encrypt), attiva **Force SSL**,
   **HTTP/2** e **HSTS**.
3. Salva e apri `https://musica.tuodominio.duckdns.org` dal telefono **con il Wi-Fi spento**.

Navidrome limita i tentativi di login; tieni comunque una password forte e non attivare la
condivisione pubblica se non ti serve.

## Manutenzione

Comandi dal PC (chiave `~/.ssh/qg_proxmox`):

```sh
ssh root@<IP-PROXMOX> 'pct exec 107 -- systemctl status navidrome'
ssh root@<IP-PROXMOX> 'pct exec 107 -- journalctl -u navidrome -n 50 --no-pager'
ssh root@<IP-PROXMOX> 'df -h /mnt/musica; ls -la /mnt/musica/navidrome-backup'
```

- **Aggiornare Navidrome**: scarica il nuovo `.deb` dalle
  [release](https://github.com/navidrome/navidrome/releases) e installalo con
  `apt install ./navidrome_<versione>_linux_amd64.deb` dentro CT 107. La configurazione e
  l'override systemd restano.
- **Backup manuale**:
  `pct exec 107 -- runuser -u navidrome -- navidrome backup create -c /etc/navidrome/navidrome.toml`
- **Ripristino** (a servizio fermo):

  ```sh
  pct exec 107 -- systemctl stop navidrome
  pct exec 107 -- runuser -u navidrome -- navidrome backup restore -c /etc/navidrome/navidrome.toml -b /backup/<file>.db
  pct exec 107 -- systemctl start navidrome
  ```

  Il database contiene utenti, playlist, preferiti e statistiche di ascolto; la musica vera sta
  in `/mnt/musica/libreria`.

- **Più spazio**: `lvextend -L +100G pve/musica && resize2fs /dev/pve/musica` sul nodo (a caldo).
- **Attenzione**: i backup vzdump di Proxmox **non** includono `/mnt/musica` (è un mount del nodo,
  non un disco dei container) e musica e backup stanno sullo stesso disco fisico del nodo. Per
  una copia di sicurezza vera serve un disco esterno o un altro posto.

## Come è stato configurato (riferimento)

Sul nodo:

```sh
lvcreate -V 150G -T pve/data -n musica
mkfs.ext4 -L musica -m 0 /dev/pve/musica
echo '/dev/pve/musica /mnt/musica ext4 defaults,noatime 0 2' >> /etc/fstab
mkdir -p /mnt/musica && mount /mnt/musica
mkdir /mnt/musica/libreria /mnt/musica/navidrome-backup
chown 100033:100033 /mnt/musica/libreria
chown 100999:100991 /mnt/musica/navidrome-backup && chmod 700 /mnt/musica/navidrome-backup
pct set 106 -mp1 /mnt/musica/libreria,mp=/mnt/musica
pct set 107 -mp0 /mnt/musica/libreria,mp=/music,ro=1 -mp1 /mnt/musica/navidrome-backup,mp=/backup
```

In Nextcloud (CT 106, `cd /var/www/nextcloud`, comandi come `runuser -u www-data -- php occ …`):

```sh
occ app:enable files_external
occ files_external:create /Musica local null::null -c datadir=/mnt/musica
occ files_external:applicable 1 --add-user="<il tuo utente Nextcloud>"
```

In CT 107: [`navidrome.toml`](navidrome.toml) in `/etc/navidrome/` (proprietario `navidrome`,
permessi 640) e [`navidrome.service.override.conf`](navidrome.service.override.conf) in
`/etc/systemd/system/navidrome.service.d/override.conf`, poi
`systemctl daemon-reload && systemctl restart navidrome`. Il database iniziale (vuoto, puntava a
`/opt/navidrome/music`) è conservato in `/var/lib/navidrome/db-iniziale-2026-04/`.
