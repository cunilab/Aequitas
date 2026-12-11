'use client';

import { useEffect, useState } from 'react';
import { ApiError } from './api';
import { apiErrorText } from './api-errors';

export function errorText(error: unknown) {
  return error instanceof ApiError ? error.message : apiErrorText('unavailable');
}

type Slot<T> = { company: string; data?: T; error?: string };

/**
 * Load company data for one screen. The result is keyed by company, so after a company switch the
 * old rows are never shown: the screen reads "loading" until the new company answers. A failure
 * is reported as an error, never replaced by sample data.
 */
export function useLoad<T>(companyId: string | undefined, load: (company: string) => Promise<T>) {
  const [slot, setSlot] = useState<Slot<T> | null>(null);
  const [tick, setTick] = useState(0);
  useEffect(() => {
    if (!companyId) return;
    let stale = false;
    load(companyId).then(
      (data) => {
        if (!stale) setSlot({ company: companyId, data });
      },
      (error: unknown) => {
        if (!stale) setSlot({ company: companyId, error: errorText(error) });
      },
    );
    return () => {
      stale = true;
    };
    // `load` is a new function on every render; the company and the reload counter decide.
  }, [companyId, tick]);
  const current = slot && slot.company === companyId ? slot : null;
  const status: 'loading' | 'error' | 'ready' = current === null ? 'loading' : current.error !== undefined ? 'error' : 'ready';
  return { status, data: current?.data, error: current?.error, reload: () => setTick((value) => value + 1) };
}
