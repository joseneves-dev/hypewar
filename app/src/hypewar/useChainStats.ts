'use client';
import { useEffect, useState } from 'react';
import { API_URL } from './chain';

export interface ApiStats { totals: { volume: number; wallets: number }; markets: { id: string; volume: number; wallets: number }[] }

/** GET /stats, shared by every caller on the page for 60 s (the API recomputes it every 5 min).
 *  null = unavailable (warming up / down); not kept, so the next call retries. */
let req: { at: number; p: Promise<ApiStats | null> } | null = null;
export function fetchStats(): Promise<ApiStats | null> {
  if (!req || Date.now() - req.at > 60_000) {
    const p = fetch(`${API_URL}/stats`).then((r) => (r.ok ? (r.json() as Promise<ApiStats>) : null)).catch(() => null);
    const mine = (req = { at: Date.now(), p });
    p.then((s) => { if (!s && req === mine) req = null; });
  }
  return req.p;
}

/** Headline traction counted from Solana by the API (GET /stats): bet volume and wallets that bet. */
export function useChainStats() {
  const [s, setS] = useState<{ volume: number; wallets: number } | null>(null);
  useEffect(() => {
    let off = false;
    fetchStats().then((j) => { if (!off && j?.totals) setS({ volume: j.totals.volume, wallets: j.totals.wallets }); });
    return () => { off = true; };
  }, []);
  return s;
}
