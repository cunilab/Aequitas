import { useEffect, useState } from 'react';

/** The month (`YYYY-MM`) of an instant on Jakarta time: the books run there, not in UTC. */
export function jakartaMonth(now: Date) {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Jakarta', year: 'numeric', month: '2-digit' }).format(now);
}

/**
 * The current Jakarta month. A tab left open across midnight on the 1st moves on: it is checked every
 * minute, and again when the tab becomes visible or regains focus (browsers slow timers in a hidden tab).
 */
export function useJakartaMonth() {
  const [month, setMonth] = useState(() => jakartaMonth(new Date()));
  useEffect(() => {
    const refresh = () => setMonth(jakartaMonth(new Date()));
    const timer = setInterval(refresh, 60_000);
    const onVisible = () => {
      if (document.visibilityState === 'visible') refresh();
    };
    document.addEventListener('visibilitychange', onVisible);
    window.addEventListener('focus', refresh);
    refresh();
    return () => {
      clearInterval(timer);
      document.removeEventListener('visibilitychange', onVisible);
      window.removeEventListener('focus', refresh);
    };
  }, []);
  return month;
}
