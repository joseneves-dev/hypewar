'use client';
import '../../styles/hypewar-screens.css';
/*
 * Hypewar — /stats: traction read from Solana (the API classifies every transaction on each real
 * battle's pm-AMM market by the signer's mUSDC change). Every row links to Explorer so it can be checked.
 */
import { useEffect, useState } from 'react';
import Link from 'next/link';
import { API_URL, explorerAddr, explorerTx } from '../../hypewar/config';
import { musdc } from '../../hypewar/format';
import { IconCoins, IconFlame, IconTrophy, IconUsers } from '../../hypewar/icons';
import { WhyPmAmm } from '../../components/hypewar/WhyPmAmm';
import { startPoll } from '../../hypewar/poll';

/** Winner from the title: "A vs B" → A (yes) / B (no); "X over N …" → Over / Under. */
const winnerOf = (title: string, outcome: string, kind?: string) => {
  if (kind === 'go_live') return outcome === 'yes' ? 'Went live' : 'Stayed offline';
  if (kind === 'group_leg') return outcome === 'yes' ? 'Top peak' : 'Not the top peak';
  const vs = title.split(' vs '); return vs.length === 2 ? (outcome === 'yes' ? vs[0] : vs[1]) : outcome === 'yes' ? 'Over' : 'Under'; };

interface MarketStats { id: string; kind?: string; title: string; market: string; status: string; outcome: string | null; resolveSig: string | null; trades: number; wallets: number; volume: number; claims: number; paidOut: number; lp?: { deposited: number; returned: number; net: number; recovered: boolean; pulled?: boolean } }
interface Stats {
  updatedAt: string; programId: string; mint: string;
  totals: { battles: number; settled: number; live: number; trades: number; wallets: number; volume: number; feesEst: number; claims: number; paidOut: number; faucetWallets: number; lpDeposited?: number; lpReturned?: number; lpNetSettled?: number; lpSettledBattles?: number };
  markets: MarketStats[];
}

const STATUS: Record<string, string> = { open: 'Live', proposed: 'Dispute window', review: 'In review', resolved: 'Settled' };

export function StatsPage() {
  const [s, setS] = useState<Stats | null>(null);
  const [err, setErr] = useState<string | null>(null);
  useEffect(() => {
    let off = false;
    const load = () => fetch(`${API_URL}/stats`).then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))))
      .then((j: Stats) => { if (!off) { setS(j); setErr(null); } })
      .catch((e: Error) => { if (!off) setErr(e.message === '503' ? 'Counting every market from Solana — this takes about a minute after an update. Retrying…' : 'Couldn’t load stats right now — the API reads Solana and may be busy. Retrying…'); });
    const stop = startPoll(() => { void load(); }, 60_000); // the API recomputes every 5 min (1 min while catching up)
    return () => { off = true; stop(); };
  }, []);

  const t = s?.totals;
  const tiles = t ? [
    { label: 'Real battles', value: String(t.battles), sub: `${t.live} live · ${t.settled} settled on-chain`, icon: <IconFlame size={16} /> },
    { label: 'Wallets that picked', value: String(t.wallets), sub: `${t.faucetWallets} wallets took test funds`, icon: <IconUsers size={16} /> },
    { label: 'Picks & sales', value: String(t.trades), sub: 'pm-AMM swaps by users', icon: <IconCoins size={16} /> },
    { label: 'Picked (test mUSDC)', value: musdc(t.volume), sub: `≈ ${musdc(t.feesEst)} fees (2%)`, icon: <IconCoins size={16} /> },
    { label: 'Paid to winners', value: musdc(t.paidOut), sub: `${t.claims} claims`, icon: <IconTrophy size={16} /> },
  ] : [];

  return (
    <div className="hx-page">
      <header className="hx-pagehead">
        <span className="hx-pagehead__eyebrow"><IconCoins size={14} /> Read from Solana devnet</span>
        <h1 className="hx-pagehead__title">Stats</h1>
        <p className="hx-pagehead__sub">
          Every number below is counted from the transactions on each real battle’s pm-AMM market — not from our database.
          The market creator / resolver wallet is excluded. Devnet test mUSDC.
        </p>
      </header>

      {err && !s && <p role="status" className="hx-slip__disclaimer">{err}</p>}
      {!s && !err && <p role="status" className="hx-slip__disclaimer">Reading the markets on Solana… (first load can take a minute)</p>}

      {t && (
        <>
          <section aria-label="Totals" style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(170px, 1fr))', gap: 'var(--ax-space-3)', marginBlock: 'var(--ax-space-4)' }}>
            {tiles.map((x) => (
              <div key={x.label} className="ax-card" style={{ margin: 0 }}>
                <div className="ax-card__body" style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                  <span style={{ fontSize: 'var(--ax-text-xs)', color: 'var(--ax-text-subtle)', textTransform: 'uppercase', letterSpacing: '.06em', display: 'flex', gap: 6, alignItems: 'center' }}>{x.icon} {x.label}</span>
                  <b className="ax-num" style={{ fontFamily: 'var(--ax-font-display)', fontSize: 'var(--ax-text-2xl)', color: 'var(--ax-text-strong)' }}>{x.value}</b>
                  <span style={{ fontSize: 'var(--ax-text-xs)', color: 'var(--ax-text-muted)' }}>{x.sub}</span>
                </div>
              </div>
            ))}
          </section>

          <section className="ax-card" aria-labelledby="hw-stats-markets" style={{ margin: 0 }}>
            <div className="ax-card__header"><div className="ax-card__titles"><h2 className="ax-card__title" id="hw-stats-markets">Per battle</h2></div></div>
            <div className="ax-card__body" style={{ overflowX: 'auto' }}>
              <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 'var(--ax-text-sm)' }}>
                <thead>
                  <tr style={{ textAlign: 'start', color: 'var(--ax-text-subtle)' }}>
                    {['Battle', 'Status', 'Wallets', 'Picks', 'Volume', 'Paid out', 'Market maker net', 'On-chain'].map((h) => <th key={h} scope="col" style={{ textAlign: 'start', padding: '6px 8px', fontWeight: 600 }}>{h}</th>)}
                  </tr>
                </thead>
                <tbody>
                  {s!.markets.map((m) => (
                    <tr key={m.id} style={{ borderTop: '1px solid var(--ax-border-subtle)' }}>
                      <td style={{ padding: '8px' }}><Link href={`/battles/tw-${m.id}`}>{m.title}</Link></td>
                      <td style={{ padding: '8px' }}>{STATUS[m.status] ?? m.status}{m.outcome && m.status === 'resolved' ? ` · ${winnerOf(m.title, m.outcome, m.kind)}${m.kind === 'go_live' || m.kind === 'group_leg' ? '' : ' won'}` : ''}</td>
                      <td className="ax-num" style={{ padding: '8px' }}>{m.wallets}</td>
                      <td className="ax-num" style={{ padding: '8px' }}>{m.trades}</td>
                      <td className="ax-num" style={{ padding: '8px' }}>{musdc(m.volume)}</td>
                      <td className="ax-num" style={{ padding: '8px' }}>{musdc(m.paidOut)}</td>
                      <td className="ax-num" style={{ padding: '8px' }} title={m.lp ? `in ${m.lp.deposited} · back ${m.lp.returned}` : ''}>{!m.lp ? '—' : m.lp.recovered ? `${m.lp.net >= 0 ? '+' : ''}${m.lp.net.toFixed(2)}` : m.status === 'resolved' ? 'recovering…' : m.lp.pulled ? 'taken out (decided)' : `${Math.max(0, m.lp.deposited - m.lp.returned).toFixed(0)} in pool`}</td>
                      <td style={{ padding: '8px', whiteSpace: 'nowrap' }}>
                        <a href={explorerAddr(m.market)} target="_blank" rel="noreferrer">market</a>
                        {m.resolveSig && <> · <a href={explorerTx(m.resolveSig)} target="_blank" rel="noreferrer">resolve tx</a></>}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>

          <div style={{ marginTop: 'var(--ax-space-4)' }}>
            <WhyPmAmm lp={t.lpDeposited !== undefined ? { deposited: t.lpDeposited, returned: t.lpReturned ?? 0, net: (t.lpReturned ?? 0) - t.lpDeposited, settledNet: t.lpNetSettled ?? 0, battles: t.lpSettledBattles } : undefined} />
          </div>

          <p className="hx-slip__disclaimer" style={{ marginTop: 'var(--ax-space-3)' }}>
            Updated {new Date(s!.updatedAt).toLocaleString('en-GB')} (refreshes every 5 min). pm-AMM program{' '}
            <a href={explorerAddr(s!.programId)} target="_blank" rel="noreferrer">{s!.programId.slice(0, 6)}…</a>, collateral{' '}
            <a href={explorerAddr(s!.mint)} target="_blank" rel="noreferrer">mUSDC {s!.mint.slice(0, 6)}…</a>. Raw data: <a href={`${API_URL}/stats`} target="_blank" rel="noreferrer">GET /stats</a>.
          </p>
        </>
      )}
    </div>
  );
}
