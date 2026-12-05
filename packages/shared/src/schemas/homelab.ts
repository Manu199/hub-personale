import { z } from 'zod';

export const SERVICE_NAME_MAX = 40;
/** Checks run every minute; the history kept and shown covers one day. */
export const SERVICE_CHECK_INTERVAL_S = 60;
export const SERVICE_HISTORY_HOURS = 24;
/** Bars in the history strip (30 minutes each). */
export const SERVICE_HISTORY_BUCKETS = 48;

export const SERVICE_KINDS = ['http', 'tcp'] as const;
export type ServiceKind = (typeof SERVICE_KINDS)[number];

/**
 * Where to check a service: an http(s):// address (any answer below 500 means "up") or
 * tcp://host:port for things without a web page (SSH, databases): the port must accept a
 * connection. ICMP ping is not used: the container would need extra privileges.
 */
export const serviceUrlSchema = z
  .string()
  .trim()
  .min(1, { error: 'Scrivi l’indirizzo del servizio.' })
  .max(500, { error: 'Indirizzo troppo lungo.' })
  .refine(
    (value) => {
      try {
        const url = new URL(value);
        if (url.hostname === '') return false;
        if (url.protocol === 'tcp:') return url.port !== '';
        return url.protocol === 'http:' || url.protocol === 'https:';
      } catch {
        return false;
      }
    },
    {
      error: 'Usa un indirizzo http(s)://… oppure tcp://host:porta (es. tcp://192.168.1.10:22).',
    },
  );

/**
 * Optional address opened from the Home and the Homelab page (the public one, e.g.
 * https://musica.example.org), when it differs from the checked one or the check is tcp://.
 * Empty means "no link".
 */
export const serviceOpenUrlSchema = z
  .string()
  .trim()
  .max(500, { error: 'Indirizzo troppo lungo.' })
  .refine(
    (value) => {
      if (value === '') return true;
      try {
        const url = new URL(value);
        return url.hostname !== '' && (url.protocol === 'http:' || url.protocol === 'https:');
      } catch {
        return false;
      }
    },
    { error: 'Usa un indirizzo http(s)://…, oppure lascia vuoto.' },
  );

export function serviceKindOf(url: string): ServiceKind {
  return url.trim().toLowerCase().startsWith('tcp:') ? 'tcp' : 'http';
}

export const serviceInputSchema = z.object({
  name: z
    .string()
    .trim()
    .min(1, { error: 'Dai un nome al servizio.' })
    .max(SERVICE_NAME_MAX, { error: `Al massimo ${String(SERVICE_NAME_MAX)} caratteri.` }),
  url: serviceUrlSchema,
  openUrl: serviceOpenUrlSchema.default(''),
  /** Self-signed certificates (Proxmox, routers): accept any certificate for this check. */
  skipTlsVerify: z.boolean().default(false),
  /** Push notification when it goes down and when it comes back. */
  notify: z.boolean().default(true),
});
export type ServiceInput = z.input<typeof serviceInputSchema>;

export const serviceOrderSchema = z.object({ ids: z.array(z.number().int().positive()) });

export const SERVICE_STATUSES = ['up', 'down', 'unknown'] as const;
export type ServiceStatus = (typeof SERVICE_STATUSES)[number];

export const serviceSchema = z.object({
  id: z.number().int(),
  name: z.string(),
  url: z.string(),
  /** Address to open, or null: no link. */
  openUrl: z.string().nullable(),
  kind: z.enum(SERVICE_KINDS),
  skipTlsVerify: z.boolean(),
  notify: z.boolean(),
  sortOrder: z.number().int(),
  status: z.enum(SERVICE_STATUSES),
  latencyMs: z.number().int().nullable(),
  /** "HTTP 503", "Timeout dopo 5 s", "Connessione rifiutata"… */
  lastError: z.string().nullable(),
  lastCheckedAt: z.iso.datetime().nullable(),
  /** When the status last changed (up ↔ down). */
  lastChangeAt: z.iso.datetime().nullable(),
  /** Percentage of successful checks in the last 24 hours; null before the first one. */
  uptime24h: z.number().nullable(),
  /** Half-hour slots of the last 24 hours, oldest first: share of successful checks or null. */
  history: z.array(z.number().nullable()),
});
export type Service = z.infer<typeof serviceSchema>;

// --- Proxmox ----------------------------------------------------------------------------------

export const proxmoxGuestSchema = z.object({
  vmid: z.number().int(),
  name: z.string(),
  type: z.enum(['lxc', 'qemu']),
  status: z.string(),
  /** Share of the assigned CPUs, 0-1. */
  cpu: z.number(),
  memUsed: z.number(),
  memTotal: z.number(),
  uptimeS: z.number(),
});
export type ProxmoxGuest = z.infer<typeof proxmoxGuestSchema>;

export const proxmoxNodeSchema = z.object({
  name: z.string(),
  cpu: z.number(),
  cpus: z.number().int(),
  memUsed: z.number(),
  memTotal: z.number(),
  diskUsed: z.number(),
  diskTotal: z.number(),
  uptimeS: z.number(),
  loadAverage: z.array(z.number()),
  version: z.string(),
});
export type ProxmoxNode = z.infer<typeof proxmoxNodeSchema>;

export const proxmoxStatusSchema = z.object({
  /** PROXMOX_* variables are set in .env. */
  configured: z.boolean(),
  node: proxmoxNodeSchema.nullable(),
  guests: z.array(proxmoxGuestSchema),
  /** Italian explanation when the API could not be read. */
  error: z.string().nullable(),
  fetchedAt: z.iso.datetime().nullable(),
});
export type ProxmoxStatus = z.infer<typeof proxmoxStatusSchema>;

export const homelabSchema = z.object({
  services: z.array(serviceSchema),
  proxmox: proxmoxStatusSchema,
});
export type Homelab = z.infer<typeof homelabSchema>;
