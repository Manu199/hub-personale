import { Eye, EyeOff } from 'lucide-react';
import { useEffect } from 'react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { getPrivacyState, togglePrivacy, usePrivacy } from '@/lib/privacy';
import {
  createShakeDetector,
  getMotionStatus,
  readMotion,
  requestMotionPermission,
  setMotionStatus,
  shakeSupport,
} from '@/lib/shake';
import { cn } from '@/lib/utils';
import { IconSwap } from '@/lib/motion';

/** Eye button of the app shell: hides or shows money and the other sensitive values. */
export function PrivacyToggle({ className }: { className?: string }) {
  const { hidden } = usePrivacy();
  const label = hidden ? 'Mostra i dati sensibili' : 'Nascondi i dati sensibili';
  return (
    <Button
      variant="ghost"
      size="icon"
      className={cn(hidden && 'text-primary', className)}
      aria-label={label}
      title={label}
      aria-pressed={hidden}
      onClick={togglePrivacy}
    >
      <IconSwap swapKey={hidden ? 'off' : 'on'}>
        {hidden ? <EyeOff aria-hidden /> : <Eye aria-hidden />}
      </IconSwap>
    </Button>
  );
}

/**
 * «Scuoti per nascondere»: while the setting is on, shaking the phone toggles privacy mode.
 * Renders nothing; lives in the app shell so it works on every page.
 */
export function ShakeToHide() {
  const { shake } = usePrivacy();

  useEffect(() => {
    if (!shake) return;
    const support = shakeSupport();
    if (support === 'unsupported' || support === 'insecure') return;

    const detect = createShakeDetector();
    const onMotion = (event: DeviceMotionEvent) => {
      const motion = readMotion(event);
      if (!motion) return;
      setMotionStatus('receiving');
      if (!detect(motion.acceleration, motion.includesGravity, event.timeStamp)) return;
      togglePrivacy();
      const hidden = getPrivacyState().hidden;
      toast(hidden ? 'Dati sensibili nascosti.' : 'Dati sensibili visibili.', {
        id: 'privacy-shake',
        duration: 1500,
      });
      if ('vibrate' in navigator) navigator.vibrate(hidden ? 40 : [20, 60, 20]);
    };
    window.addEventListener('devicemotion', onMotion);

    // iOS asks again for the sensor after the app is reopened, and only from a tap: the first
    // tap anywhere asks (silently, if it was already allowed).
    const onFirstTap = () => {
      if (getMotionStatus() === 'unknown') void requestMotionPermission();
    };
    if (support === 'needs-permission')
      document.addEventListener('click', onFirstTap, { once: true });

    return () => {
      window.removeEventListener('devicemotion', onMotion);
      document.removeEventListener('click', onFirstTap);
    };
  }, [shake]);

  return null;
}
