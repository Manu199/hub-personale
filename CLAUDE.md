# CLAUDE.md — Quartier Generale (QG)

Single-user personal command center (diary, calendar, Nextcloud drive, stocks, habits, spaced
repetition) running in the owner's homelab. Full spec: `docs/PROMPT.md`. Approved plan:
`docs/PIANO.md`. **Read both before starting a phase.**

## Phase status

| Phase                                                                                    | Status                                                                                                                           |
| ---------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------- |
| 0 — Plan, scaffolding, Docker                                                            | done — image verified on Docker Desktop 29.10 (healthy, ~47 MB RAM)                                                              |
| 1 — Login and shell                                                                      | done — auth, 2FA, lockout, sessions, settings, PWA; verified in Docker                                                           |
| 2 — Diary                                                                                | done — entries, categories, tags, FTS5 search, links, trash, vault, Obsidian ZIP export/import (attachments arrive with Phase 4) |
| 3 — Calendar/to-do · 4 — Drive · 5 — Stocks · 6 — Home/habits/review/backup · 7 — Extras | to do (owner asked to continue with Phase 3 after Phase 2)                                                                       |

Working rules from the owner: work phase by phase; at the end of each phase run `pnpm check`,
commit, list what the owner should try, then **stop and wait**. No TODOs, placeholders or fake
data in delivered code. Ask before deviating from `docs/PIANO.md`.

## Stack

- **Monorepo** pnpm 12 workspaces: `apps/api`, `apps/web`, `packages/shared`.
- **API**: Node 24+ (container: Node 26 LTS), Fastify 5, zod 4 via `fastify-type-provider-zod`,
  SQLite with `better-sqlite3` + Drizzle ORM 0.45, bundled with tsup.
- **Web**: React 19, Vite 8, React Router 8 (data router, library mode), TanStack Query 5,
  Tailwind 4, shadcn/ui (Radix base, "nova" preset), lucide-react.
- **Tests**: Vitest 5 (projects: shared, api, web with happy-dom), Playwright (desktop Chrome +
  iPhone WebKit) against the production build.
- **Quality**: TypeScript 6.0 strict, ESLint 10 flat config (typescript-eslint strict type-checked,
  react-hooks, jsx-a11y-x), Prettier.

## Commands (from the repo root)

| Command                        | What it does                                                                            |
| ------------------------------ | --------------------------------------------------------------------------------------- |
| `pnpm dev`                     | API on :3000 (tsx watch) + Vite on :5173 (proxies `/api`)                               |
| `pnpm build`                   | Builds web (`apps/web/dist`) then API (`apps/api/dist`)                                 |
| `pnpm preview`                 | Serves the production build like the container, on :4173 (throw-away DB)                |
| `pnpm test`                    | All Vitest projects (`pnpm exec vitest run --project api` for one)                      |
| `pnpm typecheck`               | `tsc --noEmit` on root, shared, api, web                                                |
| `pnpm lint` / `pnpm format`    | ESLint (zero warnings allowed) / Prettier write                                         |
| `pnpm e2e`                     | Playwright against the build (run `pnpm build` first)                                   |
| `pnpm check`                   | format:check + lint + typecheck + test + build + e2e — **run at the end of each phase** |
| `pnpm migrate`                 | Apply pending DB migrations (also done automatically at startup)                        |
| `pnpm db:generate`             | Generate a migration from `apps/api/src/db/schema` changes                              |
| `docker compose up -d --build` | Build and run the production container (needs `.env`)                                   |

Maintenance CLI inside the container: `docker compose exec qg node dist/cli.js <command>`.

## Conventions

- **Language**: UI text, user-facing error messages and docs for the owner in **Italian**; code,
  identifiers, comments and commit messages in **English**.
- **Errors**: API failures are always `{ error: { code, message, issues? } }` (`apiErrorSchema` in
  shared). Throw `AppError(status, code, italianMessage)`; anything else becomes a generic 500 and
  is logged. zod messages are Italian (`configureItalianZodMessages()` at startup).
- **Shared contracts**: request/response schemas live in `packages/shared/src/schemas/<module>.ts`
  and are used by both API (route schemas) and web (`apiRequest(path, schema)` validates responses).
- **API layout**: `apps/api/src/modules/<module>/{routes,service,repo}.ts` + colocated
  `*.test.ts`; integration tests in `apps/api/test/` use `createTestApp()` (in-memory DB,
  `app.inject()`).
- **Web layout**: `apps/web/src/features/<module>/` (pages, components, query hooks with a
  `<module>QueryKeys` object); app shell in `src/app/`; shadcn components in `src/components/ui/`
  (added with `pnpm dlx shadcn@4.23.1 add <name>` from `apps/web`).
- **Mutating requests** must send the `x-qg-request` header (the web `apiRequest` does it).
- **Time**: store instants as UTC epoch ms, all-day dates as `YYYY-MM-DD`; display with
  `Europe/Rome` (`APP_TIMEZONE`) and `it-IT`.
- **DB**: change `src/db/schema/*.ts` → `pnpm db:generate --name <what>` → commit the SQL. FTS5
  tables/triggers go in hand-written custom migrations (`drizzle-kit generate --custom`).
- **Secrets** only in `.env` (documented in `.env.example`); never in code, logs or the frontend.
- **Commits**: Conventional Commits (`feat(diary): …`, `fix(api): …`, `chore: …`).

## Decisions log

- **Diary storage**: `entries.id` INTEGER (stable rowid for the FTS5 external-content index) + `uid`
  UUIDv7 for URLs and exports. FTS5 (`unicode61 remove_diacritics 2`, prefix 2/3) kept in sync
  by triggers; user queries go through `buildFtsQuery` (every word quoted → no FTS syntax
  errors). Tags: `#hashtag` (inline) + manual, hierarchical by path (`#scuola` matches
  `scuola/*`). `[[links]]` are stored by normalized title and resolved at read time.
- **Private entries**: envelope encryption (DEK sealed by an Argon2id passphrase key and by an
  HKDF recovery key), DEK kept only in memory per session for 10 idle minutes; title/body are
  sealed with the entry uid as AAD; never indexed (in-memory search when unlocked).
- **Export/import**: Obsidian-compatible ZIP (`Diario/<Categoria>/<anno>/<data ora> <titolo>.md`,
  YAML frontmatter) + `_qg/*.json` for categories, saved filters and sealed vault material.
  Import upserts by uid and never deletes; zip-bomb limits (20k files, 200 MB).
- **Diary attachments** depend on the Nextcloud client: they are part of Phase 4.
- **Test credentials** live in `apps/api/test/test-credentials.json` and are used by tests,
  Playwright and `pnpm preview` (throw-away DB) — never the owner's password.

- **Auth (Phase 1)**: own RFC 6238 TOTP (tested on RFC vectors, no dependency); sessions store only SHA-256 of the token; lockout per IP persisted in DB (5 failures → 15 min, doubling to 24 h); global slowdown over 50 failures/hour (push alert arrives in Phase 3); `x-qg-request` header + Origin check for CSRF; e2e use per-test fake IPs via `X-Forwarded-For` with `TRUST_PROXY=127.0.0.1`.
- **Explicit logout** forgets the current page; an expired session brings you back to it after login.

- **TypeScript 6.0, not 7**: typescript-eslint supports TS `<6.1`.
- **ESLint 10 + `eslint-plugin-jsx-a11y-x`**: ESLint 9 is end-of-life; the original
  `eslint-plugin-jsx-a11y` does not declare ESLint 10 support, the e18e fork does.
- **Drizzle 0.45** (1.0 still RC). **better-sqlite3 13** ships N-API prebuilds (no install script).
- **pnpm 12 supply-chain policy**: install scripts only for packages in `allowBuilds`
  (`pnpm-workspace.yaml`); packages younger than the minimum release age are refused — pin the
  previous version if a fresh release blocks an install.
- **`PUBLIC_URL`** (required in production) decides HTTPS-only protections (HSTS,
  `upgrade-insecure-requests`), not `NODE_ENV`: on plain http://localhost Safari would otherwise
  upgrade every request to HTTPS and fail.
- **`TRUST_PROXY`** accepts only explicit IPs/CIDRs; `true` is refused (IP spoofing).
- **CSP**: no inline scripts (theme bootstrap is `public/theme-init.js`); `style-src` allows
  `'unsafe-inline'` because UI/editor libraries inject `<style>` at runtime.
- **Static caching**: `/assets/*` immutable for a year; `index.html`, service worker and manifest
  `no-cache`; API responses `no-store`.
- **Dev launcher** `scripts/dev.mjs` drops an inherited `PORT` (preview tools set it, and the API
  would steal Vite's port). Vite binds `127.0.0.1` explicitly (`localhost` may resolve to `::1`).
- Private 🔒 diary entries: encrypted at rest (envelope encryption, passphrase + recovery key),
  see `docs/PIANO.md` §5. Login password: changeable from the UI (DB hash overrides the `.env`
  bootstrap hash).
- Calendar: FullCalendar (check v7 API in Phase 3, fall back to 6.1). Editor: CodeMirror 6.
