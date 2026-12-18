import helmet from '@fastify/helmet';
import type { FastifyInstance } from 'fastify';
import type { AppConfig } from '../config/env';
import { isApiRequest } from '../lib/request-path';

/**
 * Browser features the app never uses: deny them so injected content cannot request them.
 * Autoplay is allowed for the app itself: the music player starts the next song of the queue
 * without a click.
 */
const PERMISSIONS_POLICY = [
  'accelerometer=()',
  'autoplay=(self)',
  'camera=()',
  'display-capture=()',
  'geolocation=()',
  'gyroscope=()',
  'magnetometer=()',
  'microphone=()',
  'midi=()',
  'payment=()',
  'usb=()',
  'interest-cohort=()',
].join(', ');

/**
 * Security headers for every response (API and SPA alike).
 * The site is exposed on the internet: the CSP forbids inline scripts, foreign origins and framing.
 */
export async function registerSecurityHeaders(app: FastifyInstance, config: AppConfig) {
  // HTTPS-only protections follow how the site is actually served, not NODE_ENV: on plain
  // http://localhost they would make the browser try HTTPS and fail (Safari does exactly that).
  const { https } = config;

  await app.register(helmet, {
    contentSecurityPolicy: {
      useDefaults: false,
      directives: {
        defaultSrc: ["'self'"],
        scriptSrc: ["'self'"],
        // 'unsafe-inline' only for styles: editor and UI libraries inject <style> tags at runtime.
        // Inline styles cannot execute code, so the risk is limited to CSS-based tricks.
        styleSrc: ["'self'", "'unsafe-inline'"],
        imgSrc: ["'self'", 'data:', 'blob:'],
        fontSrc: ["'self'"],
        connectSrc: ["'self'"],
        manifestSrc: ["'self'"],
        workerSrc: ["'self'"],
        mediaSrc: ["'self'", 'blob:'],
        objectSrc: ["'none'"],
        baseUri: ["'none'"],
        formAction: ["'self'"],
        frameAncestors: ["'none'"],
        upgradeInsecureRequests: https ? [] : null,
      },
    },
    crossOriginEmbedderPolicy: false,
    crossOriginOpenerPolicy: { policy: 'same-origin' },
    crossOriginResourcePolicy: { policy: 'same-origin' },
    frameguard: { action: 'deny' },
    referrerPolicy: { policy: 'no-referrer' },
    strictTransportSecurity: https ? { maxAge: 31_536_000, includeSubDomains: false } : false,
  });

  app.addHook('onSend', async (request, reply, payload) => {
    reply.header('Permissions-Policy', PERMISSIONS_POLICY);
    // Personal site: never indexed, whatever the proxy or robots.txt say.
    reply.header('X-Robots-Tag', 'noindex, nofollow, noarchive');
    if (isApiRequest(request)) {
      // API responses carry personal data: never store them in any cache.
      reply.header('Cache-Control', 'no-store');
    }
    return payload;
  });
}
