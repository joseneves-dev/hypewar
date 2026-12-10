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

/** The SDK module once loaded (null before), starting the load when `enabled`. `load()` waits for it. */
export function useLazyPmAmm(enabled = true): { lib: PmAmmLib | null; load: () => Promise<PmAmmLib> } {
  const [mod, setMod] = useState<PmAmmLib | null>(lib);
  useEffect(() => {
    if (!enabled || mod) return;
    let alive = true;
    loadPmAmm().then((m) => { if (alive) setMod(m); }, () => {});
    return () => { alive = false; };
  }, [enabled, mod]);
  const load = useCallback(() => loadPmAmm().then((m) => { setMod(m); return m; }), []);
  return { lib: mod, load };
}
