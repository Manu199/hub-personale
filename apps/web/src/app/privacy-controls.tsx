import { Eye, EyeOff } from 'lucide-react';
import { useEffect } from 'react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { listenTwoFingerTap } from '@/lib/page-touch';
import { getPrivacyState, togglePrivacy, usePrivacy } from '@/lib/privacy';
import { createShakeDetector, readMotion, setMotionStatus, shakeSupport } from '@/lib/shake';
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

function toggleByGesture() {
  togglePrivacy();
  const hidden = getPrivacyState().hidden;
  toast(hidden ? 'Dati sensibili nascosti.' : 'Dati sensibili visibili.', {
    id: 'privacy-gesture',
    duration: 1500,
  });
  if ('vibrate' in navigator) navigator.vibrate(hidden ? 40 : [20, 60, 20]);
}

/**
 * A tap with two fingers toggles privacy mode; so does shaking the phone, while «Scuoti per
 * nascondere» is on. Renders nothing; lives in the app shell so it works on every page.
 */
export function PrivacyGestures() {
  const { shake } = usePrivacy();

  // Needs no permission, unlike the motion sensor: it always works, also on iOS.
  useEffect(() => listenTwoFingerTap(toggleByGesture), []);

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
      toggleByGesture();
    };
    // iOS forgets the permission every time the installed app is reopened. It is never asked for
    // here (a question at every start is worse than no shaking): «Riattiva» in the settings does.
    window.addEventListener('devicemotion', onMotion);

    return () => {
      window.removeEventListener('devicemotion', onMotion);
    };
  }, [shake]);

  return null;
}
