import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { z } from 'zod';
import {
  notificationSettingsSchema,
  notificationTestResultSchema,
  pushDeviceListSchema,
  vapidKeySchema,
  type NotificationSettingsUpdate,
} from '@qg/shared';
import { ApiError, apiRequest } from '@/lib/api';
import { isStandalone } from '@/lib/user-agent-platform';

const ok = z.object({ ok: z.literal(true) });

export const notificationKeys = {
  all: ['notifications'] as const,
  settings: ['notifications', 'settings'] as const,
  devices: ['notifications', 'devices'] as const,
  thisDevice: ['notifications', 'this-device'] as const,
};

// --- This browser's push subscription -------------------------------------------------------

export type PushState =
  | 'unsupported'
  /** iPhone/iPad: Web Push works only in the app added to the Home screen. */
  | 'needs-install'
  | 'denied'
  | 'off'
  | 'on';

function isAppleMobile(): boolean {
  return (
    /iPhone|iPad|iPod/.test(navigator.userAgent) ||
    (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)
  );
}

/** The service worker registration, or null if none shows up quickly (e.g. in development). */
async function registration(): Promise<ServiceWorkerRegistration | null> {
  if (!('serviceWorker' in navigator)) return null;
  const timeout = new Promise<null>((resolve) => setTimeout(() => resolve(null), 4000));
  return Promise.race([navigator.serviceWorker.ready, timeout]);
}

async function currentSubscription(): Promise<PushSubscription | null> {
  const reg = await registration();
  return reg ? reg.pushManager.getSubscription() : null;
}

async function readPushState(): Promise<{ state: PushState; endpoint: string | null }> {
  const supported =
    'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
  if (!supported) {
    return {
      state: isAppleMobile() && !isStandalone() ? 'needs-install' : 'unsupported',
      endpoint: null,
    };
  }
  if (Notification.permission === 'denied') return { state: 'denied', endpoint: null };
  const subscription = await currentSubscription();
  return subscription
    ? { state: 'on', endpoint: subscription.endpoint }
    : { state: 'off', endpoint: null };
}

export function usePushState() {
  return useQuery({ queryKey: notificationKeys.thisDevice, queryFn: readPushState, staleTime: 0 });
}

/** VAPID public key (base64url) → the bytes PushManager.subscribe expects. */
function keyBytes(base64url: string): Uint8Array<ArrayBuffer> {
  const padded = base64url
    .replace(/-/g, '+')
    .replace(/_/g, '/')
    .padEnd(Math.ceil(base64url.length / 4) * 4, '=');
  const binary = atob(padded);
  const bytes = new Uint8Array(new ArrayBuffer(binary.length));
  for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

export function useTogglePush() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (enable: boolean) => {
      if (!enable) {
        const subscription = await currentSubscription();
        if (subscription) {
          await apiRequest('/api/notifications/subscriptions/remove', ok, {
            method: 'POST',
            body: { endpoint: subscription.endpoint },
          });
          await subscription.unsubscribe();
        }
        return;
      }
      const permission = await Notification.requestPermission();
      if (permission !== 'granted') {
        throw new ApiError(
          0,
          'BAD_REQUEST',
          'Il browser non ha concesso il permesso: abilita le notifiche per questo sito nelle sue impostazioni.',
        );
      }
      const reg = await registration();
      if (!reg) {
        throw new ApiError(
          0,
          'BAD_REQUEST',
          'Service worker non attivo: ricarica la pagina e riprova.',
        );
      }
      const { publicKey } = await apiRequest('/api/notifications/vapid-key', vapidKeySchema);
      const existing = await reg.pushManager.getSubscription();
      const subscription =
        existing ??
        (await reg.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: keyBytes(publicKey),
        }));
      const json = subscription.toJSON();
      await apiRequest('/api/notifications/subscriptions', ok, {
        method: 'POST',
        body: { endpoint: json.endpoint, keys: json.keys },
      });
    },
    onSettled: () => queryClient.invalidateQueries({ queryKey: notificationKeys.all }),
  });
}

// --- Server side settings -------------------------------------------------------------------

export function useNotificationSettings() {
  return useQuery({
    queryKey: notificationKeys.settings,
    queryFn: ({ signal }) =>
      apiRequest('/api/notifications/settings', notificationSettingsSchema, { signal }),
  });
}

export function useUpdateNotificationSettings() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (body: NotificationSettingsUpdate) =>
      apiRequest('/api/notifications/settings', notificationSettingsSchema, {
        method: 'PUT',
        body,
      }),
    onSuccess: (data) => queryClient.setQueryData(notificationKeys.settings, data),
  });
}

export function usePushDevices(endpoint: string | null) {
  return useQuery({
    queryKey: [...notificationKeys.devices, endpoint],
    queryFn: ({ signal }) =>
      apiRequest(
        `/api/notifications/devices${endpoint ? `?endpoint=${encodeURIComponent(endpoint)}` : ''}`,
        pushDeviceListSchema,
        { signal },
      ),
    select: (data) => data.devices,
  });
}

export function useRemovePushDevice() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: number) =>
      apiRequest(`/api/notifications/devices/${String(id)}`, ok, { method: 'DELETE' }),
    onSettled: () => queryClient.invalidateQueries({ queryKey: notificationKeys.all }),
  });
}

export function useTestNotification() {
  return useMutation({
    mutationFn: () =>
      apiRequest('/api/notifications/test', notificationTestResultSchema, { method: 'POST' }),
  });
}
