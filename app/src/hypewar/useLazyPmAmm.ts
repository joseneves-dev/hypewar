'use client';
/* The pm-AMM SDK (and Anchor) as a separate chunk, fetched after the page is up: battle pages render and hydrate
 * without it, and the slip's quote and signing client appear once it has loaded (a second or so). */
import { useCallback, useEffect, useState } from 'react';

export type PmAmmLib = typeof import('./pmAmmLib');

let lib: PmAmmLib | null = null;
let req: Promise<PmAmmLib> | null = null;
/** Load the SDK chunk once per page (a failed load — offline — is retried on the next call). */
export function loadPmAmm(): Promise<PmAmmLib> {
  if (lib) return Promise.resolve(lib);
  req ??= import('./pmAmmLib').then((m) => (lib = m), (e) => { req = null; throw e; });
  return req;
}

/** Wait before trying a failed load again by itself (sooner when the browser comes back online or the tab is focused). */
export const RETRY_MS = 15_000;

/** The SDK module once loaded (null before), starting the load when `enabled`. A failed load (`failed`) is tried again
 *  when the browser comes back online, the tab gets focus, or after RETRY_MS. `load()` waits for it. */
export function useLazyPmAmm(enabled = true): { lib: PmAmmLib | null; failed: boolean; load: () => Promise<PmAmmLib> } {
  const [mod, setMod] = useState<PmAmmLib | null>(lib);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    if (!enabled || mod) return;
    let alive = true;
    loadPmAmm().then((m) => { if (alive) { setMod(m); setFailed(false); } }, () => { if (alive) setFailed(true); });
    return () => { alive = false; };
  }, [enabled, mod, attempt]);
  useEffect(() => {
    if (!enabled || mod || !failed) return;
    const retry = () => setAttempt((n) => n + 1);
    const t = setTimeout(retry, RETRY_MS);
    window.addEventListener('online', retry);
    window.addEventListener('focus', retry);
    return () => { clearTimeout(t); window.removeEventListener('online', retry); window.removeEventListener('focus', retry); };
  }, [enabled, mod, failed, attempt]);
  const load = useCallback(() => loadPmAmm().then((m) => { setMod(m); setFailed(false); return m; }, (e) => { setFailed(true); throw e; }), []);
  return { lib: mod, failed, load };
}
