import path from 'node:path';
import compress from '@fastify/compress';
import cookie from '@fastify/cookie';
import rateLimit from '@fastify/rate-limit';
import Fastify, { type FastifyInstance } from 'fastify';
import {
  serializerCompiler,
  validatorCompiler,
  type ZodTypeProvider,
} from 'fastify-type-provider-zod';
import { configureItalianZodMessages } from '@qg/shared';
import type { AppConfig } from './config/env';
import type { DatabaseHandle } from './db/client';
import { FinnhubProvider, FinnhubStream, type SocketFactory } from './integrations/market/finnhub';
import { FxService } from './integrations/market/fx';
import type { MarketDataProvider } from './integrations/market/provider';
import { NewsClient } from './integrations/market/news';
import { YahooProvider } from './integrations/market/yahoo';
import { NextcloudClient } from './integrations/nextcloud/client';
import { NavidromeClient } from './integrations/navidrome/client';
import { WorkHoursClient } from './integrations/work-hours/client';
import { WalletClient } from './integrations/wallet/client';
import {
  httpsTransport,
  ProxmoxClient,
  type ProxmoxTransport,
} from './integrations/proxmox/client';
import { PagePreviewer } from './integrations/web/page-preview';
import { PdfDownloader } from './integrations/web/pdf-download';
import type { HostLookup } from './integrations/web/public-fetch';
import { startJobs } from './jobs/scheduler';
import { ChangeBus } from './lib/change-bus';
import { AppError } from './lib/errors';
import { authRoutes } from './modules/auth/routes';
import { BackupService, NIGHTLY_HOUR, NIGHTLY_MINUTE } from './modules/backup/service';
import { briefingRoutes } from './modules/briefing/routes';
import { BriefingService } from './modules/briefing/service';
import { bookRoutes } from './modules/books/routes';
import { BookService } from './modules/books/service';
import { curiosityRoutes } from './modules/curiosities/routes';
import { CuriosityService } from './modules/curiosities/service';
import { bookmarkRoutes } from './modules/bookmarks/routes';
import { BookmarkService } from './modules/bookmarks/service';
import { captureRoutes } from './modules/capture/routes';
import { CaptureTokenService } from './modules/capture/tokens';
import { expenseRoutes } from './modules/expenses/routes';
import { ExpenseService } from './modules/expenses/service';
import { defaultChecker, type ServiceChecker } from './modules/homelab/checker';
import { ServiceMonitor } from './modules/homelab/monitor';
import { homelabRoutes } from './modules/homelab/routes';
import { musicRoutes } from './modules/music/routes';
import { MusicService } from './modules/music/service';
import { searchRoutes } from './modules/search/routes';
import { SearchService } from './modules/search/service';
import { AuthService } from './modules/auth/service';
import { CalendarService } from './modules/calendar/calendars';
import { EventService } from './modules/calendar/events';
import { TimetableService } from './modules/calendar/timetable';
import { IcsFeedService } from './modules/calendar/feeds';
import { calendarRoutes, icsRoutes } from './modules/calendar/routes';
import { CategoryService } from './modules/diary/categories';
import { EntryService } from './modules/diary/entries';
import { diaryRoutes } from './modules/diary/routes';
import { DiaryTransfer } from './modules/diary/transfer';
import { VaultService } from './modules/diary/vault';
import { AttachmentService } from './modules/drive/attachments';
import { habitRoutes } from './modules/habits/routes';
import { HabitService } from './modules/habits/service';
import { homeRoutes } from './modules/home/routes';
import { HomeProfileService } from './modules/home/profiles';
import { screenRoutes, ScreenService } from './modules/home/screen';
import { HomeService } from './modules/home/service';
import { WeatherPlaceService } from './modules/home/weather-places';
import { attachmentRoutes, driveRoutes } from './modules/drive/routes';
import { DriveService } from './modules/drive/service';
import { UploadService } from './modules/drive/uploads';
import { AlertService } from './modules/market/alerts';
import { PortfolioService } from './modules/market/portfolio';
import { marketRoutes } from './modules/market/routes';
import { MarketService } from './modules/market/service';
import { notificationRoutes } from './modules/notifications/routes';
import { SecurityAlerts } from './modules/notifications/security-alerts';
import { NotificationService } from './modules/notifications/service';
import { ReminderService } from './modules/reminders/service';
import { reviewRoutes } from './modules/review/routes';
import { ReviewService } from './modules/review/service';
import { systemRoutes } from './modules/system/routes';
import { taskRoutes } from './modules/tasks/routes';
import { TaskService } from './modules/tasks/service';
import { walletRoutes } from './modules/wallet/routes';
import { WalletService } from './modules/wallet/service';
import { workRoutes } from './modules/work/routes';
import { WorkService } from './modules/work/service';
import { schoolRoutes } from './modules/school/routes';
import { SchoolService } from './modules/school/service';
import { createSchoolSource } from './integrations/sogi/create-source';
import { registerAuthGuard } from './plugins/auth-guard';
import { registerCsrfProtection } from './plugins/csrf';
import { registerErrorHandling } from './plugins/errors';
import { registerSecurityHeaders } from './plugins/security';
import { registerSpa } from './plugins/spa';
import { registerStream } from './plugins/stream';
import packageJson from '../package.json' with { type: 'json' };

export interface BuildAppOptions {
  config: AppConfig;
  database: DatabaseHandle;
  startedAt?: Date;
  version?: string;
  migrationsDir?: string;
  /** Clock override for tests (ms since epoch). */
  now?: () => number;
  /** Login slowdown under a distributed attack; tests set 0. */
  globalBrakeDelayMs?: number;
  /** Outgoing HTTP (Web Push, ntfy); tests pass a fake. */
  fetch?: typeof fetch;
  /** Run scheduled jobs (reminders, cleanup). Tests turn them off and call the services. */
  jobs?: boolean;
  /** Market data source instead of Yahoo (tests). */
  marketProvider?: MarketDataProvider;
  /** WebSocket factory for the Finnhub stream (tests). */
  createSocket?: SocketFactory;
  /** DNS for the bookmark previews (tests answer with public addresses). */
  hostLookup?: HostLookup;
  /** Homelab service checks (tests pass a fake). */
  serviceChecker?: ServiceChecker;
  /** Proxmox API access (tests pass a fake). */
  proxmoxTransport?: ProxmoxTransport;
}

/** Services reachable from tests (and future modules) through `app.qg`. */
export interface AppServices {
  auth: AuthService;
  events: EventService;
  tasks: TaskService;
  feeds: IcsFeedService;
  notifications: NotificationService;
  reminders: ReminderService;
  alerts: SecurityAlerts;
  drive: DriveService;
  uploads: UploadService;
  attachments: AttachmentService;
  market: MarketService;
  portfolio: PortfolioService;
  priceAlerts: AlertService;
  habits: HabitService;
  review: ReviewService;
  home: HomeService;
  backups: BackupService;
  bookmarks: BookmarkService;
  expenses: ExpenseService;
  captureTokens: CaptureTokenService;
  homelab: ServiceMonitor;
  proxmox: ProxmoxClient;
  music: MusicService;
  search: SearchService;
  work: WorkService;
  wallet: WalletService;
  briefing: BriefingService;
  school: SchoolService;
}

declare module 'fastify' {
  interface FastifyInstance {
    qg: AppServices;
  }
}

/**
 * Builds the Fastify instance without listening, so tests can drive it with `app.inject()`.
 * The caller owns the database: opening, migrating and closing it happen outside.
 */
export async function buildApp(options: BuildAppOptions): Promise<FastifyInstance> {
  const { config, database } = options;
  configureItalianZodMessages();

  const app = Fastify({
    logger: buildLoggerOptions(config),
    trustProxy: config.trustProxy === false ? false : config.trustProxy.join(','),
    // JSON bodies are small; file uploads (Phase 4) get their own streaming route and limit.
    bodyLimit: 1024 * 1024,
    // During a graceful shutdown, new requests get 503 while in-flight ones complete.
    return503OnClosing: true,
  }).withTypeProvider<ZodTypeProvider>();

  app.setValidatorCompiler(validatorCompiler);
  app.setSerializerCompiler(serializerCompiler);

  registerErrorHandling(app);
  await registerSecurityHeaders(app, config);
  await app.register(compress, { global: true, threshold: 1024 });
  await app.register(cookie);
  // Coarse per-IP limit for everything; credential routes add a stricter one of their own.
  await app.register(rateLimit, {
    global: true,
    max: 600,
    timeWindow: '1 minute',
    keyGenerator: (request) => request.ip,
    errorResponseBuilder: (_request, context) => {
      const seconds = Math.max(1, Math.ceil(context.ttl / 1000));
      return new AppError(
        429,
        'RATE_LIMITED',
        `Troppe richieste. Riprova tra ${seconds === 1 ? 'un secondo' : `${String(seconds)} secondi`}.`,
        seconds,
      );
    },
  });

  const now = options.now ?? Date.now;
  const notifications = new NotificationService({
    database,
    config,
    log: app.log,
    now,
    fetch: options.fetch ?? fetch,
  });
  const alerts = new SecurityAlerts({ database, notifications, log: app.log, now });
  const auth = new AuthService({
    db: database.db,
    config,
    log: app.log,
    now,
    onGlobalBrake: (failures) => {
      alerts.bruteForce(failures);
    },
    ...(options.globalBrakeDelayMs === undefined
      ? {}
      : { globalBrakeDelayMs: options.globalBrakeDelayMs }),
  });
  auth.initialize();

  const categories = new CategoryService(database, now);
  const vault = new VaultService({ db: database.db, now });
  const entries = new EntryService(database, vault, categories, now);
  const transfer = new DiaryTransfer(entries, categories, vault, now);

  const bus = new ChangeBus((error) => {
    app.log.error({ err: error }, 'change listener failed');
  });
  const calendars = new CalendarService(database, now);
  const events = new EventService(database, calendars, bus, now);
  const timetable = new TimetableService(database, events, now);
  const tasks = new TaskService(database, bus, now);
  const feeds = new IcsFeedService({
    database,
    calendars,
    events,
    tasks,
    publicOrigin: config.publicOrigin,
    now,
  });
  const reminders = new ReminderService({
    database,
    events,
    tasks,
    notifications,
    bus,
    log: app.log,
    now,
  });
  const nextcloud = config.nextcloud
    ? new NextcloudClient(config.nextcloud, options.fetch ?? fetch, now)
    : null;
  const drive = new DriveService({ database, client: nextcloud, log: app.log, now });
  const attachments = new AttachmentService({ database, drive, vault, log: app.log, now });
  const uploads = new UploadService({
    database,
    drive,
    vault,
    log: app.log,
    now,
    onAttachmentUploaded: (row, sessionId) => {
      attachments.register(row, sessionId);
    },
  });
  attachments.uploads = uploads;

  const outbound = options.fetch ?? fetch;
  const finnhub = config.finnhubApiKey
    ? new FinnhubProvider(config.finnhubApiKey, outbound, now)
    : null;
  // The market service is created first: the stream delivers trades to it.
  let market: MarketService | null = null;
  const stream = config.finnhubApiKey
    ? new FinnhubStream(
        config.finnhubApiKey,
        options.createSocket ?? ((url) => new WebSocket(url)),
        (symbol, price, time) => market?.onTrade(symbol, price, time),
        app.log,
      )
    : null;
  market = new MarketService({
    database,
    yahoo: options.marketProvider ?? new YahooProvider(app.log, options.fetch),
    finnhub,
    stream,
    news: new NewsClient(outbound, now),
    log: app.log,
    now,
  });
  const fx = new FxService(database.db, outbound, now);
  const portfolio = new PortfolioService({ database, market, fx, now });
  const priceAlerts = new AlertService({ database, market, notifications, log: app.log, now });
  app.addHook('onClose', async () => {
    market.stop();
  });

  const habits = new HabitService(database, now);
  const review = await ReviewService.create(database, now);
  const bookmarks = new BookmarkService(
    database,
    new PagePreviewer({
      fetch: outbound,
      ...(options.hostLookup ? { lookup: options.hostLookup } : {}),
    }),
    now,
  );
  const wallet = new WalletService({
    database,
    client: config.wallet ? new WalletClient(config.wallet, outbound) : null,
    fx,
    log: app.log,
    now,
  });
  app.addHook('onClose', async () => {
    wallet.stop();
  });
  const expenses = new ExpenseService(database, now, wallet);
  const captureTokens = new CaptureTokenService(database, now);
  const homelab = new ServiceMonitor({
    database,
    checker: options.serviceChecker ?? defaultChecker,
    notifications,
    log: app.log,
    now,
  });
  const proxmox = new ProxmoxClient(
    config.proxmox,
    options.proxmoxTransport ?? (config.proxmox ? httpsTransport(config.proxmox) : null),
    now,
  );
  const search = new SearchService({
    database,
    entries,
    events,
    drive,
    bookmarks,
    log: app.log,
    now,
  });
  const school = new SchoolService({
    database,
    source: createSchoolSource(config.school, outbound),
    log: app.log,
    now,
  });
  const homeProfiles = new HomeProfileService(database, now);
  const home = new HomeService({
    database,
    entries,
    categories,
    calendars,
    events,
    tasks,
    habits,
    review,
    bookmarks,
    expenses,
    homelab,
    school,
    profiles: homeProfiles,
    now,
  });
  const weather = new WeatherPlaceService({
    db: database.db,
    defaultPlace: config.weather,
    fetch: outbound,
    now,
  });
  const music = new MusicService(
    config.navidrome ? new NavidromeClient(config.navidrome, outbound) : null,
  );
  const work = new WorkService({
    database,
    client: config.workHours ? new WorkHoursClient(config.workHours, outbound) : null,
    now,
  });
  const briefing = new BriefingService({
    database,
    notifications,
    home,
    weather,
    work,
    portfolio,
    log: app.log,
    now,
  });
  const books = new BookService({
    database,
    drive,
    downloader: new PdfDownloader({
      fetch: outbound,
      ...(options.hostLookup ? { lookup: options.hostLookup } : {}),
      workDir: path.join(config.dataDir, 'download'),
    }),
    now,
  });
  const curiosities = new CuriosityService(database.db, now);
  const backups = new BackupService({
    database,
    drive,
    notifications,
    log: app.log,
    now,
    workDir: path.join(config.dataDir, 'backups'),
  });
  entries.onPurged = (uids) => {
    void attachments.removeEntryFolders(uids);
  };
  app.decorate('qg', {
    auth,
    events,
    tasks,
    feeds,
    notifications,
    reminders,
    alerts,
    drive,
    uploads,
    attachments,
    market,
    portfolio,
    priceAlerts,
    habits,
    review,
    home,
    backups,
    bookmarks,
    expenses,
    captureTokens,
    homelab,
    proxmox,
    music,
    search,
    work,
    wallet,
    briefing,
    school,
  });

  /** Housekeeping: sessions, lockouts, idle vault keys, the 30-day trashes, old reminders. */
  const cleanup = () => {
    auth.cleanup();
    vault.cleanup();
    entries.purgeExpiredTrash();
    void attachments.removePendingFolders();
    events.purgeExpiredTrash();
    tasks.purgeExpiredTrash();
    reminders.cleanup();
    alerts.cleanup();
    uploads.cleanup();
    market.cleanup();
    backups.cleanup();
    homelab.cleanup();
    school.purgeRemoved();
  };
  cleanup();
  reminders.planAll();
  if (options.jobs ?? true) {
    let stopJobs: (() => void) | undefined;
    app.addHook('onReady', async () => {
      stopJobs = startJobs(
        [
          { name: 'cleanup', pattern: '17 * * * *', run: cleanup },
          // Re-plans the next two days: picks up occurrences entering the window.
          { name: 'reminders-plan', pattern: '*/10 * * * *', run: () => reminders.planAll() },
          { name: 'reminders-send', pattern: '*/15 * * * * *', run: () => reminders.dispatchDue() },
          // While Nextcloud is down, retry it so the Drive comes back by itself.
          { name: 'nextcloud-health', pattern: '*/30 * * * * *', run: () => drive.healthCheck() },
          // Prices: Yahoo polling (and Finnhub previous close); real-time trades arrive anyway.
          { name: 'market-refresh', pattern: '5 * * * * *', run: () => market.refresh() },
          // Nightly backup to Nextcloud (Italian time: the container runs with TZ=Europe/Rome).
          {
            name: 'backup',
            pattern: `${String(NIGHTLY_MINUTE)} ${String(NIGHTLY_HOUR)} * * *`,
            run: () => backups.nightly(),
          },
          // Missed the night (server off, Nextcloud down): try again later.
          { name: 'backup-catch-up', pattern: '45 * * * *', run: () => backups.catchUp() },
          // Homelab services, once a minute.
          { name: 'homelab-checks', pattern: '30 * * * * *', run: () => homelab.checkAll() },
          // Morning summary: due at the chosen minute, or later if the server was off.
          { name: 'briefing', pattern: '10 * * * * *', run: () => briefing.tick() },
          // «Copia su Wallet»: whatever is still waiting (Wallet was down or asked to slow down).
          { name: 'wallet-sync', pattern: '20 */5 * * * *', run: () => wallet.push() },
          // School register: every half hour, plus 06:40 so the morning starts up to date.
          { name: 'school-sync', pattern: '0 */30 * * * *', run: () => school.scheduledSync() },
          {
            name: 'school-sync-morning',
            pattern: '0 40 6 * * *',
            run: () => school.scheduledSync(),
          },
        ],
        app.log,
      );
      // Server was off for a while: bring the register up to date without waiting.
      void school.catchUp(30 * 60_000);
    });
    app.addHook('onClose', async () => {
      stopJobs?.();
    });
  }

  registerCsrfProtection(app, config);
  registerAuthGuard(app, config, auth);

  await app.register(authRoutes, { prefix: '/api/auth', config, auth, alerts });
  await app.register(diaryRoutes, { prefix: '/api/diary', categories, entries, vault, transfer });
  await app.register(calendarRoutes, {
    prefix: '/api/calendar',
    calendars,
    events,
    tasks,
    feeds,
    timetable,
  });
  await app.register(taskRoutes, { prefix: '/api/tasks', tasks });
  await app.register(notificationRoutes, { prefix: '/api/notifications', notifications });
  await app.register(driveRoutes, { prefix: '/api/drive', drive, uploads, entries });
  await app.register(attachmentRoutes, { prefix: '/api/diary', attachments, entries });
  await app.register(marketRoutes, {
    prefix: '/api/market',
    market,
    portfolio,
    alerts: priceAlerts,
  });
  await app.register(habitRoutes, { prefix: '/api/habits', habits });
  await app.register(reviewRoutes, { prefix: '/api/review', review });
  await app.register(homeRoutes, { prefix: '/api/home', home, weather, profiles: homeProfiles });
  const screen = new ScreenService({
    home,
    calendars,
    events,
    school,
    profiles: homeProfiles,
    weather,
    homelab,
    market,
    work,
    wallet,
    curiosities,
    now,
  });
  await app.register(screenRoutes, { prefix: '/api/screen', screen });
  await app.register(bookRoutes, { prefix: '/api/books', books });
  await app.register(curiosityRoutes, { prefix: '/api/curiosities', curiosities });
  await app.register(bookmarkRoutes, { prefix: '/api/bookmarks', bookmarks });
  await app.register(expenseRoutes, { prefix: '/api/expenses', expenses });
  await app.register(captureRoutes, { prefix: '/api/capture', tokens: captureTokens, home });
  await app.register(homelabRoutes, { prefix: '/api/homelab', monitor: homelab, proxmox });
  await app.register(searchRoutes, { prefix: '/api/search', search });
  await app.register(musicRoutes, { prefix: '/api/music', music });
  await app.register(workRoutes, { prefix: '/api/work', work });
  await app.register(walletRoutes, { prefix: '/api/wallet', wallet });
  await app.register(briefingRoutes, { prefix: '/api/briefing', briefing });
  await app.register(schoolRoutes, { prefix: '/api/school', school });
  registerStream(app, market);
  await app.register(icsRoutes, { feeds });
  await app.register(systemRoutes, {
    prefix: '/api',
    config,
    database,
    version: options.version ?? packageJson.version,
    startedAt: options.startedAt ?? new Date(),
    backups,
    ...(options.migrationsDir ? { migrationsDir: options.migrationsDir } : {}),
  });

  await registerSpa(app, config.webDistDir);
  return app;
}

function buildLoggerOptions(config: AppConfig) {
  if (config.env === 'test') return false;
  return {
    level: config.logLevel,
    serializers: {
      // The .ics token is a credential: never write it to the logs.
      req: (request: { method: string; url: string; ip?: string }) => ({
        method: request.method,
        url: request.url.replace(/^\/ics\/[^/?#]+/, '/ics/[redacted]'),
        remoteAddress: request.ip ?? '',
      }),
    },
    // Never log credentials, even at debug level.
    redact: {
      paths: [
        'req.headers.cookie',
        'req.headers.authorization',
        'req.headers["x-forwarded-for"]',
        'res.headers["set-cookie"]',
        '*.password',
        '*.passphrase',
        '*.currentPassword',
        '*.newPassword',
        '*.recoveryCode',
      ],
      censor: '[redacted]',
    },
    ...(config.env === 'development'
      ? {
          transport: {
            target: 'pino-pretty',
            options: { translateTime: 'HH:MM:ss', ignore: 'pid,hostname' },
          },
        }
      : {}),
  };
}
