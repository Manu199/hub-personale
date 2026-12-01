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
