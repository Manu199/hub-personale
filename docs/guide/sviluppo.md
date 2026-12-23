# Sviluppo

[← Pagina principale](../../README.md)

## Prepararsi

Servono **Node.js 24** o superiore, **pnpm 12** (`npm i -g pnpm@12`) e Git.

```powershell
pnpm install
Copy-Item .env.example .env
pnpm generate-secret
pnpm dev
```

Copia nel `.env` la riga `QG_SECRET_KEY=…` stampata dal terzo comando prima di avviare. Al primo avvio il
codice per creare l'account compare nel terminale.

- App: <http://localhost:5173>, si ricarica da sola
- API: <http://localhost:3000>

## Provare senza servizi veri

```powershell
pnpm build
pnpm preview
```

Apre la versione di produzione su <http://localhost:4173>, con un database a parte e versioni finte di
Nextcloud, Navidrome e degli altri servizi. La password di prova è in
[`test-credentials.json`](../../apps/api/test/test-credentials.json).

## Comandi

| Comando            | Cosa fa                                                       |
| ------------------ | ------------------------------------------------------------- |
| `pnpm test`        | Test unitari e d'integrazione (Vitest)                        |
| `pnpm e2e`         | Test nel browser, desktop e iPhone (Playwright), dopo `build` |
| `pnpm lint`        | ESLint, zero avvisi ammessi                                   |
| `pnpm typecheck`   | Controllo dei tipi                                            |
| `pnpm format`      | Sistema lo stile con Prettier                                 |
| `pnpm check`       | Tutto quanto, da lanciare prima di un commit                  |
| `pnpm db:generate` | Crea una migrazione dopo aver cambiato lo schema              |

## Struttura

```
apps/api         Fastify, SQLite con Drizzle, lavori programmati, comandi di manutenzione
apps/web         React e Vite, app installabile (PWA)
packages/shared  schemi zod e tipi usati da API e web
e2e              test Playwright e servizi finti
infra            servizi di contorno: bot n8n, Navidrome, Pi-hole, Fire TV
brand            logo, icone, colori, animazioni
docs             guide, specifica e piano
```

## Regole

- Testi dell'interfaccia e guide in **italiano**; codice, commenti e commit in **inglese**.
- Commit nello stile [Conventional Commits](https://www.conventionalcommits.org/it/), per esempio
  `feat(diary): …`.
- Segreti solo nel `.env`. Niente dati personali, domini veri o indirizzi di casa nei file del progetto.
- I colori vengono solo da [`qg-theme.css`](../../brand/code/qg-theme.css).
