'use client';
/* Live on-chain prices for every market on a page, in one API call (GET /prices), refreshed every 30 s. */
import { useEffect, useMemo, useState } from 'react';
import { API_URL, ONCHAIN } from './chain';
import type { Market } from './types';

const addressOf = (m: Market) => ONCHAIN[m.id] ?? (m.real ? m.marketPda : undefined);

/** Returns the markets with priceA replaced by the on-chain price where one exists. */
export function useChainPrices(markets: Market[], ms = 30_000): Market[] {
  const key = markets.map(addressOf).filter(Boolean).sort().join(',');
  const [prices, setPrices] = useState<Record<string, { p: number | null }>>({});
  useEffect(() => {
    if (!key) return;
    let alive = true;
    const load = () =>
      fetch(`${API_URL}/prices?addrs=${key}`, { cache: 'no-store' })
        .then((r) => (r.ok ? r.json() : {}))
        .then((j) => alive && setPrices(j))
        .catch(() => {});
    load();
    const t = setInterval(load, ms);
    return () => { alive = false; clearInterval(t); };
  }, [key, ms]);
  return useMemo(() => markets.map((m) => {
    const a = addressOf(m);
    const p = a ? prices[a]?.p : null;
    return typeof p === 'number' ? { ...m, priceA: p } : m;
  }), [markets, prices]);
}
