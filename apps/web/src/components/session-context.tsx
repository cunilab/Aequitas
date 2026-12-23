'use client';

import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { useLocale } from 'next-intl';
import { useRouter } from 'next/navigation';
import { api, ApiError, type Session } from '@/lib/api';
// Imported here so that it listens for Back from the first load on, before the router does.
import { guardLeaving } from '@/lib/leave-guard';
import { writeLocaleCookie } from '@/i18n/locale-shared';
import { localeCookiePush } from '@/i18n/locale-sync';

export type SessionState =
  | { status: 'loading' }
  | { status: 'live'; session: Session }
  | { status: 'offline' }
  | { status: 'signed_out'; reason?: string };

type SessionApi = {
  state: SessionState;
  refresh: () => Promise<void>;
  adopt: (session: Session) => void;
  logout: () => Promise<void>;
};

const SessionContext = createContext<SessionApi | null>(null);

/** Document loads lose a client-only query. A hard navigation keeps `?reason=other-device`. */
export function goToLogin(router: { replace: (href: string) => void }, reason?: string) {
  if (reason === 'other_device') {
    window.location.replace('/login?reason=other-device');
    return;
  }
  router.replace('/login');
}

export function SessionProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<SessionState>({ status: 'loading' });
  const [tick, setTick] = useState(0);
  const generation = useRef(0);
  const refresh = useCallback(async () => {
    setTick((value) => value + 1);
  }, []);
  const logout = useCallback(async () => {
    generation.current += 1;
    await api('/api/logout', { method: 'POST' }).catch(() => undefined);
    // Whoever signs out was asked first (`mayLeave`): the browser must not ask again.
    guardLeaving(null);
    window.location.replace('/login');
  }, []);
  const adopt = useCallback((session: Session) => {
    generation.current += 1;
    setState({ status: 'live', session });
  }, []);

  const locale = useLocale();
  const router = useRouter();
  const seenLocale = useRef<string | null>(null);
  useEffect(() => {
    if (state.status !== 'live') return;
    const profile = state.session.identity.locale;
    const decision = localeCookiePush(seenLocale.current, profile, locale);
    seenLocale.current = decision.seen;
    if (decision.push) {
      writeLocaleCookie(decision.push);
      router.refresh();
    } else if (profile === locale) {
      // Written again on every session answer, so an active person's cookie keeps renewing.
      writeLocaleCookie(profile);
    }
  }, [state, locale, router]);

  useEffect(() => {
    const mine = generation.current + 1;
    generation.current = mine;
    (async () => {
      try {
        const session = await api<Session>('/api/session');
        if (generation.current === mine) setState({ status: 'live', session });
      } catch (error) {
        if (generation.current !== mine) return;
        if (error instanceof ApiError && error.status === 401) {
          setState({ status: 'signed_out', reason: error.code });
          return;
        }
        setState({ status: 'offline' });
      }
    })();
  }, [tick]);

  return <SessionContext.Provider value={{ state, refresh, adopt, logout }}>{children}</SessionContext.Provider>;
}

export function useSession() {
  const ctx = useContext(SessionContext);
  if (!ctx) throw new Error('useSession must be used inside SessionProvider');
  return ctx;
}
