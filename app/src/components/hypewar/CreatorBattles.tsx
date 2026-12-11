'use client';
/* My picks: battles this wallet created (backed the pool of). Once settled, the creator collects what the pool returns. */
import { useState } from 'react';
import Link from 'next/link';
import { PublicKey } from '@solana/web3.js';
import type { PmAmmClient } from '@pm-amm/sdk';
import { useRealBattles } from '../../hypewar/realBattles';
import { collectPool, markCollected, wasCollected } from '../../hypewar/creatorCollect';
import { musdc, pct } from '../../hypewar/format';
import { refreshBalances } from './WalletBar';
import { refreshPositions } from '../../hypewar/usePositions';

export function CreatorBattles({ wallet, pmamm }: { wallet: string; pmamm: PmAmmClient | null }) {
  const all = useRealBattles(60_000);
  const mine = all.filter((m) => m.creator?.wallet === wallet).sort((x, y) => y.startTs - x.startTs);
  const [busy, setBusy] = useState<string | null>(null);
  const [msg, setMsg] = useState<{ id: string; text: string; error?: boolean } | null>(null);
  const [, bump] = useState(0);
  if (!mine.length) return null;

  const collect = async (id: string, market: string) => {
    if (!pmamm) return;
    setBusy(id);
    setMsg(null);
    try {
      const pk = new PublicKey(market);
      const sent = await collectPool([() => pmamm.send.claimLpResiduals(pk), () => pmamm.send.claimWinnings(pk)]);
      markCollected(wallet, market);
      setMsg({ id, text: sent ? 'Collected — the mUSDC is in your wallet.' : 'Nothing left to collect: it’s already in your wallet.' });
    } catch (e) {
      const m = String((e as Error).message ?? e);
      setMsg({ id, error: true, text: /reject|denied|cancel/i.test(m) ? 'Cancelled in your wallet.' : 'That didn’t go through — try again in a moment.' });
    } finally {
      setBusy(null);
      bump((n) => n + 1);
      refreshBalances();
      refreshPositions();
    }
  };

  return (
    <section className="ax-card hx-mybattles" role="region" aria-label="Battles you created">
      <h2 className="hx-mybattles__title">Battles you created</h2>
      <ul className="hx-mybattles__list">
        {mine.map((m) => {
          const settled = m.status === 'settled';
          const done = settled && m.marketPda ? wasCollected(wallet, m.marketPda) : false;
          return (
            <li key={m.id} className="hx-mybattles__row">
              <span className="hx-mybattles__main">
                <Link href={`/battles/${m.id}`}><b>{m.title}</b></Link>
                <small>
                  Your pool {musdc(m.creator!.pool, 0)}
                  {m.creator!.openingP !== null && <> · opened at {pct(m.creator!.openingP!)}</>}
                  {' · '}{settled ? 'settled' : m.status === 'live' || m.status === 'upcoming' ? 'running' : 'waiting for the result'}
                </small>
                {msg?.id === m.id && <small role={msg.error ? 'alert' : 'status'} style={{ color: msg.error ? 'var(--ax-danger-500)' : 'var(--ax-success-500)' }}>{msg.text}</small>}
              </span>
              {settled && m.marketPda && (
                <button type="button" className="ax-btn ax-btn--secondary ax-btn--sm" disabled={busy !== null || !pmamm} onClick={() => collect(m.id, m.marketPda!)}>
                  {busy === m.id ? 'Confirm in wallet…' : done ? 'Collect again' : 'Collect pool'}
                </button>
              )}
            </li>
          );
        })}
      </ul>
      <p className="hx-mybattles__foot">After a battle settles, collect what its pool returns. It can be more or less than you put in, depending on how people picked.</p>
    </section>
  );
}
