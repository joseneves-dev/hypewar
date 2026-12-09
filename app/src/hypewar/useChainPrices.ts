'use client';
/* Live on-chain prices for every market on a page, in a few API calls (GET /prices, 60 per call), refreshed every 30 s while the tab is visible. */
import { useEffect, useMemo, useState } from 'react';
import { API_URL, ONCHAIN } from './chain';
import type { Market } from './types';
import { startPoll } from './poll';

const addressOf = (m: Market) => ONCHAIN[m.id] ?? (m.real ? m.marketPda : undefined);

/** Returns the markets with priceA replaced by the on-chain price where one exists. */
export function useChainPrices(markets: Market[]): Market[] {
  const key = markets.map(addressOf).filter(Boolean).sort().join(',');
  const [prices, setPrices] = useState<Record<string, { p: number | null }>>({});
  useEffect(() => {
    if (!key) return;
    let alive = true;
    // The API answers at most 60 markets per call: ask in chunks and merge.
    const all = key.split(',');
    const chunks = Array.from({ length: Math.ceil(all.length / 60) }, (_, i) => all.slice(i * 60, i * 60 + 60).join(','));
    const load = () => {
      Promise.all(chunks.map((c) => fetch(`${API_URL}/prices?addrs=${c}`, { cache: 'no-store' }).then((r) => (r.ok ? r.json() : {})).catch(() => ({}))))
        .then((parts) => alive && setPrices(Object.assign({}, ...parts)));
    };
    const stop = startPoll(load, 30_000); // paused while the tab is hidden
    return () => { alive = false; stop(); };
  }, [key]);
  return useMemo(() => markets.map((m) => {
    const a = addressOf(m);
    const p = a ? prices[a]?.p : null;
    return typeof p === 'number' && !m.picksClosed ? { ...m, priceA: p } : m;
  }), [markets, prices]);
}
