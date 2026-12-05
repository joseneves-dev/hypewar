'use client';
import { useEffect, useState } from 'react';
import { API_URL } from './chain';

/** Headline traction counted from Solana by the API (GET /stats): bet volume and wallets that bet. */
export function useChainStats() {
  const [s, setS] = useState<{ volume: number; wallets: number } | null>(null);
  useEffect(() => {
    let off = false;
    fetch(`${API_URL}/stats`).then((r) => (r.ok ? r.json() : null))
      .then((j) => { if (!off && j?.totals) setS({ volume: j.totals.volume, wallets: j.totals.wallets }); })
      .catch(() => {});
    return () => { off = true; };
  }, []);
  return s;
}
