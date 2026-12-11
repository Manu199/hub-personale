/// <reference lib="webworker" />
/**
 * Service worker (built by vite-plugin-pwa, injectManifest strategy).
 * - Precaches the app shell (JS, CSS, fonts, icons, index.html) so the PWA opens instantly and
 *   offline.
 * - Never caches /api: personal data always comes fresh from the server and never sits on disk.
 * - Updates wait for the user to accept them ("Nuova versione disponibile").
 */
import {
  cleanupOutdatedCaches,
  createHandlerBoundToURL,
  precacheAndRoute,
} from 'workbox-precaching';
import { NavigationRoute, registerRoute } from 'workbox-routing';

declare const self: ServiceWorkerGlobalScope & {
  __WB_MANIFEST: (string | { url: string; revision: string | null })[];
};

precacheAndRoute(self.__WB_MANIFEST);
cleanupOutdatedCaches();

// Client-side routes (/impostazioni/…, /login) all load the cached index.html.
registerRoute(
  new NavigationRoute(createHandlerBoundToURL('/index.html'), {
    denylist: [/^\/api\//, /^\/ics\//],
  }),
);

self.addEventListener('message', (event: ExtendableMessageEvent) => {
  const data = event.data as { type?: string } | null;
  if (data?.type === 'SKIP_WAITING') void self.skipWaiting();
});

// --- Push notifications (reminders, security alerts) ----------------------------------------

interface PushPayload {
  title: string;
  body: string;
  url: string;
  tag: string;
}

/** The server sends JSON; anything unexpected still shows a generic notification. */
function readPayload(data: PushMessageData | null): PushPayload {
  const fallback: PushPayload = { title: 'QG', body: '', url: '/', tag: 'qg' };
  if (!data) return fallback;
  try {
    const parsed = data.json() as Partial<Record<keyof PushPayload, unknown>>;
    const text = (value: unknown, otherwise: string) =>
      typeof value === 'string' && value !== '' ? value : otherwise;
    return {
      title: text(parsed.title, fallback.title),
      body: text(parsed.body, ''),
      url: text(parsed.url, '/'),
      tag: text(parsed.tag, fallback.tag),
    };
  } catch {
    return { ...fallback, body: data.text() };
  }
}

self.addEventListener('push', (event: PushEvent) => {
  const payload = readPayload(event.data);
  event.waitUntil(
    self.registration.showNotification(payload.title, {
      body: payload.body,
      tag: payload.tag,
      icon: '/icons/icon-light-192.png',
      badge: '/icons/icon-light-192.png',
      data: { url: payload.url },
    }),
  );
});

self.addEventListener('notificationclick', (event: NotificationEvent) => {
  event.notification.close();
  const data = event.notification.data as { url?: unknown } | null;
  // Only paths of this site: a notification can never open another origin.
  const path =
    typeof data?.url === 'string' && data.url.startsWith('/') && !data.url.startsWith('//')
      ? data.url
      : '/';
  const target = new URL(path, self.location.origin).href;
  event.waitUntil(
    (async () => {
      const windows = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
      const existing = windows.find(
        (client) => new URL(client.url).origin === self.location.origin,
      );
      if (existing) {
        await existing.focus();
        await existing.navigate(target);
        return;
      }
      await self.clients.openWindow(target);
    })(),
  );
});
