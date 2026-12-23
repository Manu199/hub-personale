# Backup e ripristino

[← Pagina principale](../../README.md)

## Cosa succede da solo

Ogni notte alle **03:30** QG copia il database, controlla che sia leggibile, lo comprime e lo carica su
Nextcloud in `/QG/Backup`.

| Copie tenute | Quante                |
| ------------ | --------------------- |
| Giornaliere  | 7                     |
| Settimanali  | 4, quelle di domenica |
| Manuali      | le ultime 5           |

L'ultima copia resta anche sul server. Se era spento, il backup recupera entro qualche ora; se fallisce,
arriva una notifica. Elenco, download ed **Esegui un backup ora** sono in **Impostazioni → Backup**.

> **Non sono compresi** i file del Drive, che stanno già su Nextcloud, e il file `.env`. Conserva a parte
> una copia di `QG_SECRET_KEY`.

## Ripristinare

Sul server, nella cartella di QG:

**1. Ferma QG**

```sh
docker compose stop qg
```

**2. Guarda i backup disponibili**

```sh
docker compose run --rm qg node dist/cli.js restore --elenco
```

**3. Ripristina l'ultimo.** Senza `--conferma` il comando dice solo cosa farebbe.

```sh
docker compose run --rm qg node dist/cli.js restore --nextcloud --conferma
```

**4. Riaccendi QG**

```sh
docker compose start qg
```

| Per usare…                       | Al posto di `--nextcloud` scrivi |
| -------------------------------- | -------------------------------- |
| Un backup preciso                | `--nextcloud nome-del-file`      |
| La copia sul server              | `--locale`                       |
| Un file scaricato (`.sqlite.gz`) | il percorso del file             |

Il database sostituito non si perde: resta accanto come `qg.db.before-restore-<data>`.

## Portare via il diario

**Diario → ⋯ → Esporta e importa** crea uno ZIP leggibile con Obsidian: una cartella per categoria e un file
Markdown per voce. Gli allegati restano su Nextcloud.
