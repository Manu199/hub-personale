# CLAUDE.md — QG · Quartier Generale

Single-user personal command center (diary, calendar, Nextcloud drive, stocks, habits, spaced
repetition) running in the owner's homelab. Full spec: `docs/PROMPT.md`. Approved plan:
`docs/PIANO.md`. **Read both before starting a phase.**

## Phase status

| Phase                             | Status                                                                                                                                                                              |
| --------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 0 — Plan, scaffolding, Docker     | done — image verified on Docker Desktop 29.10 (healthy, ~47 MB RAM)                                                                                                                 |
| 1 — Login and shell               | done — auth, 2FA, lockout, sessions, settings, PWA; verified in Docker                                                                                                              |
| 2 — Diary                         | done — entries, categories, tags, FTS5 search, links, trash, vault, Obsidian ZIP export/import (attachments arrive with Phase 4)                                                    |
| 3 — Calendar/to-do                | done — events with RRULE + exceptions, to-do with subtasks, reminders (Web Push + ntfy), private .ics feed, login alerts                                                            |
| 4 — Drive                         | done — Nextcloud WebDAV browser, chunked upload v2 with resume, public links, circuit breaker, diary attachments (encrypted for private entries)                                    |
| 5 — Stocks                        | done — watchlist, Yahoo + Finnhub WS real time, exchange calendar, SSE stream, portfolio (big.js, ECB rates), price alerts                                                          |
| 6 — Home/habits/review/backup     | done — Home widgets + quick capture, weather, habits, FSRS review (basic/cloze), nightly backup to Nextcloud + CLI restore                                                          |
| 7 — Extras                        | done — bookmarks with previews, quick expenses, homelab checks + Proxmox (read-only), capture API with tokens, Ctrl+K search                                                        |
| 8 — Work-hours bot (n8n)          | done — `infra/n8n/`: n8n in LXC 109, Telegram → Apps Script → «Work hours», months created on demand, nightly backups                                                               |
| 9 — Music player (Navidrome)      | done — `/musica`: Subsonic proxy with streaming and ranges, queue, per-device quality, Media Session; Homelab quick links on the Home                                               |
| 10 — Morning summary + work hours | done — `/lavoro` reads «Work hours» through the Apps Script (read-only secret), Home widget; morning push summary with chosen time/days/sections                                    |
| 11 — School register (SOGI)       | done — `school` module, `school_events`, sync every 30 min + 06:40, calendar UI; real register via `HttpAgendaSource` (login + agenda), first real sync 12 events on 10/12/2026     |
| 12 — Wallet (BudgetBakers)        | done — REST API (token in `.env`): balances (Home widget), «Wallet» tab in Spese with month by category vs previous, «Copia su Wallet» of hand-written expenses to the cash account |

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
- **Calendar (Phase 3)**: FullCalendar **7** React connector (plugins from
  `@fullcalendar/react/*`, "breezy" theme wired to our tokens in `index.css`, custom toolbar via
  `useCalendarController`); never install v6 packages. Server-side recurrence only, in
  `modules/calendar/recurrence.ts` (rrule-temporal + temporal-polyfill, evaluated in the event's
  zone): recurrence ids are the UTC ISO start (timed) or the date (all-day); deletions are EXDATE,
  single edits are `event_overrides`; "this and following" splits the series (COUNT → UNTIL);
  series edits remap exceptions to the same day. `span_start/span_end` prefilter range queries.
  The UI edits a subset of RRULE (`packages/shared/src/calendar/recurrence.ts`); others stay
  "custom" and untouched.
- **School timetable** (`/calendario/orario`, `modules/calendar/timetable.ts`, setting `calendar.timetable`): one weekly
  series per lesson (weekday + hours, `UNTIL` = last school day) in the chosen calendar; days off are written as EXDATE
  (national holidays from shared `italianHolidays`, Easter computed, plus the breaks). Saving again rewrites the same events
  with `EventService.replaceSeries` (drops the old generated exclusions, keeps the user's own); removed lessons go to the
  trash. «Leggi dal PDF» reads the school calendar's text in the browser (pdf.js, `pdf-text.ts`) and shared
  `findSchoolBreaks` proposes ranges/days for the owner to check; scanned PDFs have no text.
  Calendars drawn as a table (months across, days down) go through `readSchoolGrid` (text positions; the weekday in each
  cell must match the date): also first/last day, and words that are not days off (FAD, exams) offered as buttons.
  Hours come from «Inizio delle lezioni» and «Durata» (`lesson-hours.ts`, `retimeLessons` keeps free hours); «Incolla
  l’orario» reads one line per day. The owner's own timetable never goes in tracked files.
- **Dialogs on phones**: `.qg-dialog-fit` (`index.css`) keeps every dialog between the status bar and the keyboard
  (`lib/visible-area.ts` writes `--qg-view-top/height`: iOS does not shrink the page) and scrolls inside, with a sticky X.
  Never put `max-h-*`/`overflow-*` on a `DialogContent`. Date and time inputs have `appearance: none`, or iOS draws them
  wider than their box.
- **Reminders**: `reminder_queue` planned 2 days ahead (unique on source/occurrence/offset/fire
  time), re-planned on every change through `ChangeBus`; croner jobs send every 15 s; >1 h late =
  `missed`. All-day reminders count from 09:00. Web Push requests are built with `web-push`
  (own typings in `src/types`) and sent with injectable `fetch` (tests use `FakeHttp`); VAPID
  keys and the ntfy token are sealed with `QG_SECRET_KEY`.
- **.ics feed**: token = credential in the URL (stored as SHA-256, masked in logs), RRULE/EXDATE/
  RECURRENCE-ID published as-is with a generated VTIMEZONE; lines folded at 75 octets.
- **Login alerts**: `qg_device` cookie (random, 400 days, hash in `known_devices`).
- `app.qg` exposes services to tests; `buildApp({ jobs: false, fetch })` in tests.
- The SPA plugin reads `index.html` at startup: restart the server after a web build.
- TanStack mutations whose success removes the item on screen (delete, complete, "following")
  use `mutateAsync().then(...)`: `mutate` callbacks do not run once the component unmounts.
- Editor: CodeMirror 6.
- **Drive (Phase 4)**: `integrations/nextcloud/client.ts` (fetch-based WebDAV + OCS, injectable
  fetch, never returns 401 to the browser) behind `CircuitBreaker` (3 failures → open 30 s,
  `nextcloud-health` job closes it). Chunked upload v2 rules: `Destination` on MKCOL/PUT/MOVE,
  chunks `00001…`, ≥5 MB except the last, folder expires after 24 h (we stop at 23 h). Chunk
  routes stream the raw request body (`application/octet-stream` parser passes the stream).
  Files served through `/api/drive/file`: inline only for an allowlist, sandbox CSP except PDF.
  Paths validated by `normalizeDrivePath`; `/QG` and attachment folders are not editable.
- **Attachments of private entries**: `lib/block-cipher.ts` (64 KiB blocks, random IV, AAD =
  file id + index + last flag), key = HKDF(vault DEK, upload id); name/type sealed in the DB.
- Tests: `test/fake-nextcloud.ts` (in-memory Nextcloud behind fetch, enforces the v2 rules);
  `e2e/fake-nextcloud-server.ts` serves it over HTTP for Playwright (ports 4183/4184) and
  `pnpm preview` (4185); `/__control/offline|online` simulates an outage.
- **Markets (Phase 5)**: `integrations/market/` — `MarketDataProvider` (Yahoo via yahoo-finance2:
  every exchange, delayed, history, search; Finnhub REST for US previous close/market status,
  1.1 s call queue) + `FinnhubStream` (one WebSocket, backoff 1→60 s, ≤50 symbols, idle 120 s) +
  `calendar.ts` (NYSE/Milan/Xetra hours, computed holidays, early closes) + `fx.ts` (Frankfurter,
  saved in settings). `MarketService` keeps quotes in memory, persists `quote_snapshots`,
  groups updates (1 s) and emits `quotes`; `AlertService` listens (armed flag, stale never
  fires); `PortfolioService` uses big.js, decimal strings everywhere. `/api/stream` (SSE,
  `plugins/stream.ts`) is the single live channel: closed after 15 min so the session is
  rechecked; web side `lib/live.ts` (`useLiveQuote`). Tests: `FakeMarketProvider`, `FakeSocket`.
- **Market news**: `GET /api/market/news/:symbol` (`integrations/market/news.ts`, `NewsClient`): Yahoo's
  Italian RSS feed by symbol; with fewer than 5 articles in the last 30 days it adds the English
  search (by symbol, then by company name, keeping only titles or tickers that match). 10 min cache in
  `MarketService`, stale fallback, 503 only without a copy. Headlines link out; no images or bodies.
- **Candlestick patterns**: registry in shared `market/patterns.ts` (owner's formulas as functions, index 0 = last
  closed session; new patterns go at the end of `CANDLE_PATTERNS`). Four pasted formulas were corrected with the
  owner's OK (Top, dark cloud midpoint, 21-C bearish, Boomer both sides). Daily candles from Yahoo
  (`dailyCandles`, `closedSessions` drops the session in progress by `currentTradingPeriod.regular`), 15 min cache;
  `GET /api/market/patterns[/:symbol]`; web: «Segnali» tab in Mercati and «Pattern candele» on the symbol page.
- Response schemas must not contain zod transforms (the serializer encodes): keep separate
  input schemas (e.g. `quickFoldersInputSchema`).
- **Home/habits/review/backup (Phase 6)**: `/api/home` aggregates every module (widgets order in
  setting `home.widgets`, `normalizeHomeWidgets`); quick capture parsed by shared
  `parseCapture` (web preview = server behaviour). Weather: `WeatherClient` (Open-Meteo, 15 min
  cache, stale fallback); `OPEN_METEO_URL` points e2e/preview at the fake Nextcloud server, which
  also answers `/v1/forecast`. Habits: weekdays bitmask, logs per day, stats in
  `habits/stats.ts` (today never breaks a streak; weekly = Mon-Sun weeks). Review: ts-fsrs 6
  `DefaultScheduler({ version: 'FSRS-7' })`, Date objects only; cloze `{{cN::…::hint}}` → one
  card per ordinal sharing `group_id`; never for private entries or categories without
  `srs_enabled`; undo restores the previous state from `card_reviews`. Backup: `VACUUM INTO` +
  `quick_check` + gzip → `/QG/Backup`, 7 daily / 4 weekly / 5 manual, 03:30 job + hourly catch-up;
  restore only via CLI with the server stopped (`restore --nextcloud|--locale|<file> --conferma`).
- **File downloads are never compressed** (`compress: false` on drive file/preview/attachment
  routes): @fastify/compress kept the forwarded Content-Length and broke the body.
- Review session timing uses `event.timeStamp - performance.now()` at mount (react-hooks purity
  forbids `Date.now()` in render-scope handlers).
- **Extras (Phase 7)**: bookmark previews in `integrations/web/page-preview.ts` (manual
  redirects, every hop's DNS answer checked by `isPrivateAddress`, HTML ≤1 MB, image ≤512 KB
  stored as a blob; tests inject `hostLookup`). Expenses are integer cents, parsed by shared
  `parseEuroAmount`; categories are free text (defaults + used ones, case-insensitive match).
  Capture tokens (`qgc_…`, SHA-256 in `capture_tokens`) authenticate only `POST /api/capture`
  (`config.bearerAuth` skips CSRF, rate limit 30/min). Homelab: `ServiceMonitor` checks every
  minute (`homelab-checks` job), down after 2 failures, notifications only on real transitions,
  `service_checks` kept 25 h; `ProxmoxClient` pins the certificate fingerprint before sending
  the token, 15 s cache, never throws. Global search: `/api/search` (FTS entries, LIKE on
  events/tasks, Nextcloud WebDAV SEARCH with a 4 s cap, bookmarks); palette in
  `app/command-palette.tsx`. Tests use `FakeChecker`, `FakeProxmox`, `ctx.dns`, `http.page()`.
- **Work-hours bot (Phase 8)**: separate from QG, in `infra/n8n/` (LXC 109, <IP-N8N>,
  `/opt/n8n`). Code node bodies live in `infra/n8n/code/*.js` (scripts with n8n globals
  `$input`, `$`, `$now`); `build-workflow.mjs` injects them (plus chat id and per-year document
  ids) into `workflow.json`/`error-workflow.json`, formatted with Prettier; the `n8n` Vitest
  project runs the code of the committed JSON. The sheet is written by an Apps Script web app
  (`infra/n8n/apps-script/bot-ore.gs`, runs as the owner; the owner's Google organization blocks
  service-account keys), called with a shared secret; only C/D are written, as `6.00.00` like
  typed; dates come from D1+A2 formulas; tests run the script against a fake SpreadsheetApp.
  Credential id (named «Telegram bot ore», or the only Telegram one), owner's chat id
  (`TELEGRAM_CHAT_ID`), year documents (`DOCUMENTI_ORE`), script URL and secret are placeholders
  filled from the DB and `.env` by
  `install-workflow.sh` (CLI `import:workflow` + `publish:workflow`, then restart: the CLI does
  not notify the running instance). n8n 3.x: `N8N_WEBHOOK_URL` replaces `WEBHOOK_URL`; Debian's
  `docker.io` needs `docker-cli` with `--no-install-recommends`.
- **Music (Phase 9)**: `integrations/navidrome/client.ts` speaks the Subsonic API with a salted
  token (md5(password + salt), new salt per request; injectable fetch); `MusicService` maps the
  answers defensively and turns `NavidromeError` into `MUSIC_OFFLINE` (502) / `NOT_FOUND`.
  `/api/music/stream/:id` passes audio through (`compress: false`, Range forwarded, only
  `audio/*`, sandbox CSP), aborting Navidrome's request when the browser leaves. Qualities:
  `original` = `format=raw` (byte-range seeking), `high`/`low` = MP3 320/128 (seeking restarts
  the stream with `timeOffset`, the player keeps the offset). The web player
  (`features/music/player.tsx`, contexts in `player-context.ts`) is a reducer + one `<audio>` in
  the app shell; position lives in a `useSyncExternalStore` store so only the bar re-renders;
  "original" falls back to MP3 when `canPlayType` refuses (ALAC outside Safari) or on a decode
  error. Permissions-Policy allows `autoplay=(self)` for the next song of the queue. Tests:
  `test/fake-navidrome.ts` (checks the token; `playable: true` serves real WAV files for e2e and
  `pnpm preview`, from the fake Nextcloud server under `/rest/`).
- **Homelab quick links**: `services.open_url` (optional, http(s)); the Home homelab widget lists
  services with a link as status-dot buttons (`home.homelab.links`).
- **Work hours + morning summary (Phase 10)**: the Apps Script answers `azione: 'riepilogo'`
  only with `SEGRETO_LETTURA` (≥32 chars, never accepted for writes); QG's `WorkHoursClient`
  (`integrations/work-hours/`) posts JSON with `redirect: 'follow'` (Google redirects to
  googleusercontent), one document per year from `WORK_HOURS_DOCUMENTS`. `WorkService` caches
  15 min and saves the last answer in setting `work.month.YYYY-MM` (stale fallback, 502
  `WORK_OFFLINE` only without a copy). `BriefingService` (setting `briefing.settings`, last
  sent `briefing.lastSent`) runs every minute at :10 s, sends between the chosen time and
  max(11:00, time + 60 min), marks the day as sent before sending and needs a push channel.
  Tests: `test/fake-work-hours.ts`, also served by the e2e fake server under `/macros/`.
- **Public repository**: no personal data in tracked files (domain, home location, LAN
  addresses, chat/document ids, names). Docs use placeholders (`<IP-PROXMOX>`, `tuodominio`…);
  the real values live in the gitignored `docs/LOCALE.md` and in the servers' `.env` files.
- **School register (Phase 11)**: `integrations/sogi/` (`parse.ts` pure: dates read as Rome wall
  time in every spelling seen, HTML → text lines, subject and kind; `source.ts`:
  `SchoolAgendaSource`, `FileAgendaSource` for tests/preview — never guess SOGI endpoints or work
  around its login). `SchoolService` syncs in one transaction
  into `school_events` (never `events`): key = SHA-256 of Rome date + normalized title/subject
  (+ `#n` for same-day twins; an item `id`, if ever present, wins), `content_hash` tells updates,
  `removed_at` only within the synced window (−30/+180 days), an empty answer removes nothing,
  removed rows purged after 30 days by `cleanup`. State in setting `school.sync`. Jobs every 30
  min + 06:40, catch-up at startup. Real register: `http-source.ts` (GET register page → PHP
  `sessione` cookie, POST `creaCampi.php` `login=1`/username/password/rand → `{login:true}` or
  `{login:false,resto}`, POST register page `primoLogin=1` (enters, class cookie), POST
  `/_admin/admin_ajax.php` `op=agendaHomeAlunno`), as seen in the owner's browser and the login
  page's script, with the owner's permission; AJAX calls need `X-Requested-With: XMLHttpRequest` (else an empty page); session reused, one re-login per sync when the agenda is
  not a list; answers carry raw newlines inside strings (`parseLenientJson`). A refused login is
  never retried automatically (`SCHOOL_LOGIN_FAILED`, `blockedCredentials` = hash of the
  credentials in `school.sync`; manual sync still tries). CLI `school:prova` = dry run. Tests:
  `test/fake-sogi.ts` (`withSogi`), real answer in `fixtures/sogi/agenda-reale.txt`. Web: `features/school/`, merged into the calendar page as a
  third read-only event kind. e2e servers start with an empty agenda file (`.e2e-data/<project>/
sogi-agenda.json`); `school.spec.ts` fills it and leaves only a September event.
- **Identity («QG · Quartier Generale», icon «Tre livelli»)**: the kit lives in `brand/` as
  delivered (ignored by ESLint/Prettier). `brand/code/qg-theme.css` is the **only source of
  colours**: `index.css` imports it and maps the shadcn names (`--background`, `--primary`…) to the
  `--qg-*` tokens; `vite.config.ts` reads the page backgrounds from it for the manifest and the
  `theme-color` metas. In components use tokens only (`text-success`, `bg-warning/10`,
  `text-status-foreground` on a full status background), never Tailwind palette colours or hex;
  the exceptions are colours chosen by the user (calendars, categories, habits), with text from
  `lib/readable-on.ts`. Canvas charts read the variables with `getComputedStyle`.
- **Dark theme**: neutral black surfaces (owner's choice, differs from the delivered kit); teal only as
  an accent (active item, buttons, focus, small icons), never as a background tint of page or cards.
- **Theme**: `<html data-theme="light|sand|dark">`, no attribute = «Automatico» (the CSS follows the
  system, light or dark, never sand); the `dark:` variant covers forced and system dark, «Sabbia» is a
  light scheme. Selectors share `app/theme-options.ts`; one `theme-color` meta per theme, switched by
  `media`. `public/theme-init.js` (before the first paint) and `app/theme.tsx` must do the same job. The start-up screen is static markup in `index.html`
  (`#qg-splash`, outside `#root`); `QGSplash ready` makes it leave. The
  animation keeps the kit's speed (1.4 s), then the finished logo stays until 3 s from the first paint
  (`SPLASH_MS`, owner's choice: never slow the animation itself), at every start of the installed app and
  at the first of a browser session). Every first screen (auth gate, login, route error) renders it.
- **Brand motion** (`brand/motion/`, delivered kits, read their READMEs): `qg-motion.css` with React
  wrappers in `components/qg-motion.tsx` (`QGLoader`, `QGRefresh`, `QGPullRefresh`, `QGEmpty`,
  `QGSkeleton`, `QGSaving` in pending buttons, `QGSuccess`/`QGError` with `playKey`, `QGUpload`,
  `QGTopProgress` at every change of section (at least one whole pass, owner's request), `QGSplash`); page blocks rise with `qg-fade-up`. Save buttons of
  the diary editor and the event dialog shake `QGError` on failure.
- **Weather page** `/meteo` (`GET /api/home/weather/details`, own 15 min cache in `WeatherClient`): 24 hours
  from the current one, 10 days, UV/visibility/dew point read from the current hour of the hourly data.
- **Navigation kit** (`brand/motion/navigation/`, `qg-nav.css`): pages scroll inside their own
  `.qg-page` (`lib/page-transition.tsx`, `AnimatePresence` popLayout keyed by section + reload count,
  outlet frozen with `useOutlet`), never the body; header, tab bar and sidebar stay outside. Phones:
  slide by the tab order (`lib/tabs.ts`: «Oggi», up to three sections chosen in Impostazioni → Barra in
  basso, kept in `localStorage` per device; «Altro» sections count as after them), `QGTabIndicator`, horizontal swipe between tabs (not within 24 px of the edges, not on
  `[data-no-swipe]` — put it on anything that pans or scrolls sideways: calendar, charts, editor,
  heatmaps, strips, `pre`), pull to refresh on Oggi/Diario/Calendario (`lib/pull-to-refresh.tsx`).
  `md`+: rise and fade. Reduced motion: short fades only. «Altro» is `components/qg-bottom-sheet.tsx`
  (portal, drag from the handle, Esc, focus trap, tiles navigate while the sheet closes). Tapping the
  current tab scrolls its `.qg-page` to the top, or reloads when already there (`lib/page-reload.ts`).
- **Home reordering**: hold a card (300 ms mouse, 400 ms touch) and drag it (`@dnd-kit`, `rectSortingStrategy`,
  `DragOverlay`), the picked card shrinks under the finger (at most ~160 px tall), the others wiggle (`.qg-wiggle`); saved for the device's profile with `withOrder` (hidden cards keep
  their place). Entrance, drag shift and wiggle are three nested elements, each owning its `transform`. While dragging,
  `lib/drag.ts` (`useHoldToDragSensors`, `dragStarted`/`dragEnded`: `lockGestures` stops the tab swipe and the pull to refresh, the click after a drop is swallowed). The Mercati list uses the same hold to drag (`verticalListSortingStrategy`, order saved at once). Dashboard motion: `CountUp` (figures roll up, text written
  into the node; off in tests, Playwright and reduced motion), `ProgressRing`, `.qg-draw` on sparklines.
- **Dragged copy** always through `components/drag-layer.tsx` (portal to the body): `.qg-page` has `will-change: transform`,
  which offsets fixed elements inside it. **Shake to hide**: iOS forgets the motion permission at every start of the installed
  app; never ask for it automatically, only from «Riattiva» in Impostazioni → Privacy (owner's request).
- **Icons**: copies of `brand/icons/` in `apps/web/public/icons/`; the manifest uses the light set
  (manifests have no dark variant). Logo: `components/qg-logo.tsx`.
- **Type** (`brand/code/qg-typography.css`, imported in `layer(base)` after `qg-theme.css` so Tailwind
  utilities win): Geist (`--qg-font`), Geist Mono (`--qg-font-mono`, Tailwind `font-mono`) and Fraunces
  (`--qg-font-display`), self-hosted via `@fontsource-variable/*` (Fraunces from `full.css`: optical
  size and SOFT axes), never Google Fonts. Fraunces only through `.qg-greeting` (Home greeting) and
  `.qg-display` (fixed page titles); titles that are data (entry, album, ticker) use `.qg-h1` in Geist.
  Never add `text-*`/`font-*` utilities next to these classes. Weights: 400 text, 500 labels and
  buttons, 600 headings (h1–h3, card/dialog titles). Base 16 px; typed text ≥16 px on phones. `.qg-clock`
  for the Home clock; `.qg-num` (not Tailwind's `tabular-nums`) on prices, percentages, times, dates and
  counters (global for `time`, tables, badges, date/number inputs, calendar); Geist Mono only for codes.
- **Design rules**: fields and lists sit on the surface colour (`bg-card`), never transparent on the
  page; every text ≥ 4.5:1 in both themes (no `opacity-*` on text over a colour); text ≥ 12 px.
  Month view events are chips tinted from `--fc-event-color` (`.qg-event` in `index.css`;
  FullCalendar 7 events take `className`, `classNames` is silently ignored). Settings use a side menu
  from `lg`, a swipeable strip below. Restore points: git tags `design-prima-del-kit` (before the
  kit) and `design-kit-v1` (kit before this refinement).
- **SPA fallback**: page addresses may contain a dot (`/mercati/ENI.MI`), so `plugins/spa.ts` also
  looks at the `Accept` header, not only at the extension.
- **Wallet (Phase 12)**: `integrations/wallet/client.ts` (Bearer token, pages of 200 via
  `nextOffset`, 429 Retry-After / 409 first sync / 401-403 → `WalletError`; amounts are
  `{value}` decimals, negative = expense). `WalletService` caches answers in settings
  (`wallet.overview`, `wallet.month.YYYY-MM`, `wallet.categories`: 10 min / 1 h for past months /
  24 h) because the API allows 300 requests an hour; stale fallback, 502 `WALLET_OFFLINE` only
  without a copy. Totals skip transfers; balances in euro via `FxService`. «Copia su Wallet»
  (setting `wallet.sync`): only expenses written in QG after enabling, to one euro account (the
  cash one by default: bank accounts reach Wallet on their own); `expenses.wallet_state`
  pending/synced/failed + `wallet_record_id`, deletions queued in `wallet_deletions`; pushed 2 s
  after a change and by the `wallet-sync` job every 5 min; an item is marked synced only if
  `updated_at` did not change meanwhile; QG category → Wallet category by `categoryMap`, else
  the QG category goes in the note. Tests: `test/fake-wallet.ts` (also served by the e2e fake
  server under `/wallet/`).
- **Weather cities**: `WeatherPlaceService` (`modules/home/weather-places.ts`, setting `weather.places`): «Casa» (from
  `.env`, id `casa`) + up to 12 cities found with Open-Meteo's geocoding, each with its own `WeatherClient` and
  `timezone: 'auto'`; the user chooses which ones the Home shows (first in full, the others as rows).
- **Curiosità** (`modules/curiosities/`): `words.ts` (en, es, it, pa) and `facts.ts` are written by hand, one line per
  item, 60 words per language and 70 facts; chosen by the date, so a day always gives the same ones. New lines go at
  the end. Languages and topics in a setting; the future cannot be read.
- **Libri** (`modules/books/`, `features/books/`): the PDFs of Nextcloud's `/Libri`, keyed by file id (progress and
  bookmarks survive a move or rename), read through `/api/drive/file` with ranges. pdf.js «legacy» build,
  `useWasm: false` (the CSP has no `wasm-unsafe-eval`): `pdfjsAssets` in `vite.config.ts` publishes its fonts, cmaps
  and JavaScript decoders under `/pdfjs/`, outside the offline cache. Page turning is ours: `fold.ts` (pure geometry,
  tested) + `open-book.tsx` (styles written directly per frame, React renders only at the start and at the end; one
  canvas per page, moved between sheets). `GET /api/books/current` (last read, not finished) feeds the Home tile
  «Riprendi a leggere»; it asks Nextcloud only when a book is started.
  No CSS blur/drop-shadow on the moving sheet: it halves the frames in Safari. Covers on the shelf = first page drawn in
  the browser (`cover.ts`, one PDF at a time, only tiles on screen), kept per device in Cache Storage, dropped at logout.
- **Home profiles** (`modules/home/profiles.ts`, setting `home.profiles`): other layouts next to the main one
  (`home.widgets`); each device keeps the id it uses in `localStorage` (`features/home/device-profile.ts`). One
  user only: never sub-users. A profile can have a read-only link `/schermo#<secret>` (after `#`: never sent, never
  logged; SHA-256 stored) for a screensaver or a TV: `GET /api/screen` (Bearer, `modules/home/screen.ts`) returns plain
  lines of the chosen `SCREEN_WIDGET_IDS`, never the diary; money and hours are switched off when the link is
  created. An unknown link is a 404, because a 401 would log the web app out.
- **First start**: without `QG_PASSWORD_HASH` nor a password in the DB, QG starts anyway and `/login` shows «Crea il
  tuo account» (`features/auth/setup-form.tsx`, `POST /api/auth/setup`). It needs the setup code that `main.ts` prints on
  the console (new at every start, in memory only), so a stranger who reaches the site first cannot claim it; wrong codes
  count for the lockout. `QG_SECRET_KEY` stays required. `e2e/setup.spec.ts` starts its own empty server.
- **Greeting name**: setting `home.userName` (null = the Home still asks «Come ti chiami?», empty = declined), returned by
  `/api/home`, changed in Impostazioni → Home. Never in tracked files.
- **Fire TV screensaver** (`infra/fire-tv/`, Fire OS 7): a plain-Java app (`DreamService` + WebView on the `/schermo#…` link)
  built and installed by `fire-tv.ps1` inside a Debian 11 container (packages from archive.debian.org, no Android SDK on the
  PC). The link is sent over adb to `LinkReceiver` (needs `DUMP`, so only adb can) and never ends up in the APK; key, APK and
  the previous screensaver's name stay in the gitignored `.state/`. On the screen page the Homelab box lists every service.
