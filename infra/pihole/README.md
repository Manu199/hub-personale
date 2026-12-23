# Pi-hole — blocco della pubblicità per tutta la casa

[← Servizi di contorno](../README.md)

Pi-hole è un server DNS che risponde `0.0.0.0` ai domini di pubblicità e tracciamento: ogni
dispositivo che lo usa come DNS smette di caricarli, senza installare niente. Gira nel container
**110 «pihole»** (Debian 13, `<IP-PIHOLE>`). Interfaccia web: <http://<IP-PIHOLE>/admin>.

## Com'è fatto

| Cosa             | Valore                                                                                     |
| ---------------- | ------------------------------------------------------------------------------------------ |
| Container        | CT 110, non privilegiato, 1 core, 512 MB RAM (+256 swap), disco 4 GB, `nesting=1,keyctl=1` |
| Rete             | `eth0` su `vmbr0`, IP fisso `<IP-PIHOLE>/24`, gateway il router                            |
| Versioni         | Core 6.6, Web 6.6.1, FTL 6.9 (installer ufficiale, `--unattended`)                         |
| DNS a monte      | Cloudflare `1.1.1.1` e Quad9 `9.9.9.9`                                                     |
| Chi può chiedere | solo la rete locale (`dns.listeningMode = LOCAL`)                                          |
| Avvio automatico | CT 110 `onboot: 1` + servizio `pihole-FTL` abilitato                                       |
| Liste di blocco  | cinque liste HaGeZi, circa 1 milione di domini (vedi sotto)                                |

`nesting=1,keyctl=1` serve a systemd 257 di Debian 13: senza, il container parte senza rete.

`pct exec` non ha `/usr/local/bin` nel `PATH`: il comando `pihole` va scritto per intero,
`/usr/local/bin/pihole` (oppure entra nel container con `pct enter 110` e usa `pihole`).

## Liste di blocco

Tutte dal progetto [HaGeZi](https://github.com/hagezi/dns-blocklists), formato «adblock»
(`||dominio^`, che Pi-hole 6 legge e che blocca anche i sottodomini). La lista predefinita
StevenBlack è disattivata perché già compresa in HaGeZi Pro.

| Lista                                                                                                          | Domini   | Cosa blocca                                             |
| -------------------------------------------------------------------------------------------------------------- | -------- | ------------------------------------------------------- |
| [Multi PRO](https://raw.githubusercontent.com/hagezi/dns-blocklists/main/adblock/pro.txt)                      | ~230 000 | pubblicità, tracciamento, statistiche; rompe pochi siti |
| [Threat Intelligence](https://raw.githubusercontent.com/hagezi/dns-blocklists/main/adblock/tif.txt)            | ~840 000 | truffe, phishing, malware                               |
| [Tracker Apple](https://raw.githubusercontent.com/hagezi/dns-blocklists/main/adblock/native.apple.txt)         | ~100     | tracciamento integrato in iPhone, Mac                   |
| [Tracker Samsung](https://raw.githubusercontent.com/hagezi/dns-blocklists/main/adblock/native.samsung.txt)     | ~200     | tracciamento integrato nei Samsung                      |
| [Tracker Microsoft](https://raw.githubusercontent.com/hagezi/dns-blocklists/main/adblock/native.winoffice.txt) | ~400     | telemetria di Windows e Office                          |

HaGeZi lascia passare apposta `ad.doubleclick.net`: serve ai link sponsorizzati di Google (le
pubblicità vere, come `googleads.g.doubleclick.net`, sono bloccate). Non è stata scelta OISD:
si sovrappone quasi tutta a Multi PRO. Se un giorno servisse un blocco più deciso, al posto di
`pro.txt` c'è `pro.plus.txt` (rompe più siti).

**Se un sito o un'app non funziona**: interfaccia → **Registro delle richieste**, cerca il dominio
bloccato (in rosso) e consentilo; oppure sospendi il blocco 5 minuti per capire se è Pi-hole.

## Da fare subito: la password dell'interfaccia web

Dopo l'installazione l'interfaccia **non ha password**: chiunque sia in casa può aprirla e
cambiare le impostazioni. Impostala tu dalla shell del nodo Proxmox (la chiede due volte, non
compare a schermo):

```sh
pct exec 110 -- /usr/local/bin/pihole setpassword
```

## Usarlo in tutta la casa (sul router)

1. **Prenota l'indirizzo**: nel DHCP del router associa `<IP-PIHOLE>` al MAC
   `<MAC-PIHOLE>` (così nessun altro dispositivo riceve quell'IP).
2. **DNS del DHCP**: imposta come DNS primario `<IP-PIHOLE>`. I dispositivi lo prendono al
   rinnovo dell'indirizzo (o subito, staccando e riattaccando il Wi-Fi).
3. **DNS secondario**: se metti `1.1.1.1` come secondario, quando Pi-hole è spento internet
   funziona lo stesso, ma molti dispositivi usano a caso l'uno o l'altro e una parte della
   pubblicità passa. Se lo lasci vuoto il blocco è completo, ma con CT 110 spento non si naviga.
   Il consiglio: solo `<IP-PIHOLE>`, e se Pi-hole si ferma rimetti il DNS automatico sul router.

Per provarlo prima su un solo dispositivo: imposta a mano il DNS `<IP-PIHOLE>` nelle
impostazioni Wi-Fi del telefono o del PC.

**Controllo**: apri <http://<IP-PIHOLE>/admin> → la dashboard mostra le richieste e quante ne
blocca. Da un PC: `nslookup doubleclick.net <IP-PIHOLE>` deve rispondere `0.0.0.0`.

## Manutenzione

| Cosa                          | Comando (dalla shell del nodo)                                                       |
| ----------------------------- | ------------------------------------------------------------------------------------ |
| Aggiornare Pi-hole            | `pct exec 110 -- /usr/local/bin/pihole -up`                                          |
| Aggiornare Debian             | `pct exec 110 -- sh -c 'apt update && apt full-upgrade -y'`                          |
| Aggiornare le liste           | automatico ogni settimana; a mano `pct exec 110 -- /usr/local/bin/pihole -g`         |
| Stato                         | `pct exec 110 -- /usr/local/bin/pihole status`                                       |
| Sospendere il blocco 5 minuti | `pct exec 110 -- /usr/local/bin/pihole disable 5m` (o dal pulsante nell'interfaccia) |
| Sbloccare un sito             | interfaccia → **Domini** → aggiungi alla lista consentiti                            |
| Copia delle impostazioni      | interfaccia → **Impostazioni → Teleporter** → esporta il file `.zip`                 |

Il container non è ancora in un job di backup di Proxmox: aggiungilo (Datacenter → Backup)
insieme agli altri.

## Nell'hub

Pi-hole compare nella pagina **Homelab** dell'hub come servizio controllato ogni minuto
(`http://<IP-PIHOLE>/admin/`), con il link rapido all'interfaccia nella Home.
