import { useEffect } from 'react';
import { toast } from 'sonner';
import { useRegisterSW } from 'virtual:pwa-register/react';

const UPDATE_CHECK_INTERVAL_MS = 60 * 60 * 1000;
const TOAST_ID = 'qg-update';

/**
 * Registers the service worker and, when a new version has been deployed, asks before reloading
 * (an automatic reload could throw away a half-written diary entry).
 */
export function UpdatePrompt() {
  const {
    needRefresh: [needRefresh, setNeedRefresh],
    updateServiceWorker,
  } = useRegisterSW({
    onRegisteredSW(_url, registration) {
      // An installed PWA can stay open for days: look for new versions every hour.
      if (registration) {
        setInterval(() => {
          void registration.update();
        }, UPDATE_CHECK_INTERVAL_MS);
      }
    },
  });

  useEffect(() => {
    if (!needRefresh) return;
    if (window.location.pathname === '/schermo') {
      // A wall screen has nobody to ask, and nothing to lose.
      void updateServiceWorker(true);
      return;
    }
    toast('Nuova versione disponibile', {
      id: TOAST_ID,
      description: 'Aggiorna per usare l’ultima versione di QG · Quartier Generale.',
      duration: Number.POSITIVE_INFINITY,
      action: { label: 'Aggiorna', onClick: () => void updateServiceWorker(true) },
      cancel: { label: 'Più tardi', onClick: () => setNeedRefresh(false) },
    });
  }, [needRefresh, setNeedRefresh, updateServiceWorker]);

  return null;
}
