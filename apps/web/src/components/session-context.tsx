'use client';

import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { api, ApiError, type Session } from '@/lib/api';

export type SessionState =
  | { status: 'loading' }
  | { status: 'live'; session: Session }
  | { status: 'offline' }
  | { status: 'signed_out'; reason?: string };

type SessionApi = {
  state: SessionState;
  refresh: () => Promise<void>;
  adopt: (session: Session) => void;
};

const SessionContext = createContext<SessionApi | null>(null);
const OTHER_DEVICE_MARK = 'aequitas-other-device';

function rememberOtherDevice(code: string) {
  if (code !== 'other_device') return;
  try {
    sessionStorage.setItem(OTHER_DEVICE_MARK, '1');
  } catch {
    // A private window can refuse storage. The live response still carries the reason.
  }
}

function otherDeviceMarked() {
  try {
    return sessionStorage.getItem(OTHER_DEVICE_MARK) === '1';
  } catch {
    return false;
  }
}

/** Document loads lose a client-only query. A hard navigation keeps `?reason=other-device`. */
export function goToLogin(router: { replace: (href: string) => void }, reason?: string) {
  if (reason === 'other_device' || otherDeviceMarked()) {
    try {
      sessionStorage.removeItem(OTHER_DEVICE_MARK);
    } catch {
      // The query on the next document is enough.
    }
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
  const adopt = useCallback((session: Session) => {
    generation.current += 1;
    setState({ status: 'live', session });
  }, []);

  useEffect(() => {
    const mine = generation.current + 1;
    generation.current = mine;
    (async () => {
      try {
        const session = await api<Session>('/api/session');
        if (generation.current === mine) setState({ status: 'live', session });
      } catch (error) {
        if (error instanceof ApiError && error.status === 401) rememberOtherDevice(error.code);
        if (generation.current !== mine) return;
        if (error instanceof ApiError && error.status === 401) {
          setState({ status: 'signed_out', reason: error.code });
          return;
        }
        setState({ status: 'offline' });
      }
    })();
  }, [tick]);

  return <SessionContext.Provider value={{ state, refresh, adopt }}>{children}</SessionContext.Provider>;
}

export function useSession() {
  const ctx = useContext(SessionContext);
  if (!ctx) throw new Error('useSession must be used inside SessionProvider');
  return ctx;
}
