'use client';

import { useEffect, useRef, useState } from 'react';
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

/** `first` is the whole first answer, for a list whose answer carries figures of its own next to the rows. */
type PagedSlot<T> = { key: string; items: T[]; next: unknown; first?: unknown; error?: string; moreError?: string; busy: boolean };

/**
 * A cursor-paged list. The first page loads on its own. `more` appends the next page. The result is
 * keyed by company and search, so a company switch or a new search reads "loading" and never shows
 * the old rows. A failed page is reported as an error, never replaced by sample data.
 *
 * Every request carries a generation that moves on reload, company change, search change and when a
 * first page lands. A response or an error from an older generation is ignored, so a late "Load more" can never be
 * appended to a fresh list or move its cursor past rows that were not loaded.
 */
export function usePaged<T>(
  companyId: string | undefined,
  search: string,
  fetchPage: (company: string, next: unknown, search: string) => Promise<{ items: T[]; next: unknown }>,
) {
  const [slot, setSlot] = useState<PagedSlot<T> | null>(null);
  const [tick, setTick] = useState(0);
  const key = `${companyId}\n${search}`;
  const generation = useRef(0);
  useEffect(() => {
    if (!companyId) return;
    generation.current += 1;
    const mine = generation.current;
    fetchPage(companyId, null, search).then(
      (page) => {
        if (generation.current !== mine) return;
        // A Load more started before this page landed asked for the old list's next page: it is stale now.
        generation.current += 1;
        setSlot({ key, items: page.items, next: page.next ?? null, first: page, busy: false });
      },
      (error: unknown) => {
        if (generation.current !== mine) return;
        generation.current += 1;
        setSlot({ key, items: [], next: null, error: errorText(error), busy: false });
      },
    );
    return () => {
      generation.current += 1;
    };
    // `fetchPage` is a new function on every render; the company, the search and the reload counter decide.
  }, [companyId, search, tick]);
  const current = slot && slot.key === key ? slot : null;
  const more = () => {
    if (!companyId || !current || current.next === null || current.busy) return;
    const mine = generation.current;
    setSlot({ ...current, busy: true, moreError: undefined });
    fetchPage(companyId, current.next, search).then(
      (page) => {
        if (generation.current !== mine) return;
        setSlot((now) => (now && now.key === key ? { ...now, items: [...now.items, ...page.items], next: page.next ?? null, busy: false } : now));
      },
      (error: unknown) => {
        if (generation.current !== mine) return;
        setSlot((now) => (now && now.key === key ? { ...now, busy: false, moreError: errorText(error) } : now));
      },
    );
  };
  const status: 'loading' | 'error' | 'ready' = current === null ? 'loading' : current.error !== undefined ? 'error' : 'ready';
  return {
    status,
    data: current ?? undefined,
    error: current?.error,
    reload: () => {
      // A pending page is stale from this moment, not from the next render.
      generation.current += 1;
      setTick((value) => value + 1);
    },
    more,
  };
}
