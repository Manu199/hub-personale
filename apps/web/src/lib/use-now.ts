import { useEffect, useState } from 'react';

/** The current time, refreshed at the start of every minute (for clocks and greetings). */
export function useNow(): Date {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>;
    const schedule = () => {
      const msToNextMinute = 60_000 - (Date.now() % 60_000);
      timer = setTimeout(() => {
        setNow(new Date());
        schedule();
      }, msToNextMinute);
    };
    schedule();
    return () => {
      clearTimeout(timer);
    };
  }, []);
  return now;
}
