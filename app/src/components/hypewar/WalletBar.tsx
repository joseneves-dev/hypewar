'use client';
/* Header wallet control: connect (Wallet Standard), mUSDC balance, devnet faucet, disconnect. */
import { useEffect, useRef, useState } from 'react';
import { useConnection, useWallet } from '@solana/wallet-adapter-react';
import { useWalletModal } from '@solana/wallet-adapter-react-ui';
import { getAssociatedTokenAddressSync } from '@solana/spl-token';
import { USDC_MINT } from '../../hypewar/config';
import { requestTestFunds } from '../../hypewar/faucet';
import { IconBolt, IconCoins, IconWallet } from '../../hypewar/icons';
import { isGuest, usePlayNow } from '../../hypewar/usePlayNow';
import { exportGuestKey, inAppBrowser } from '../../hypewar/guestWallet';
import { subscribeShared } from '../../hypewar/poll';

/** Fire after any action that changes balances (bets, claims, faucet). */
export const refreshBalances = () => window.dispatchEvent(new Event('hw:balance'));

/** The wallet's mUSDC balance: one read per 30 s however many components show it (header, bet slip), none
 *  while the tab is hidden, and a fresh read on `hw:balance` (after bets, claims, faucet). */
export function useMusdcBalance() {
  const { connection } = useConnection();
  const { publicKey } = useWallet();
  const [balance, setBalance] = useState<number | null>(null);
  useEffect(() => {
    if (!publicKey) { setBalance(null); return; }
    setBalance(null); // another wallet's number must not linger (the shared value, if known, arrives at once)
    const ata = getAssociatedTokenAddressSync(USDC_MINT, publicKey);
    const read = async (): Promise<number | undefined> => {
      try {
        return (await connection.getTokenAccountBalance(ata)).value.uiAmount ?? 0;
      } catch (e) {
        // No token account yet = 0; any other error (429, network) keeps the last known balance.
        return /could not find account|invalid param/i.test(String((e as Error).message)) ? 0 : undefined;
      }
    };
    return subscribeShared(`balance|${connection.rpcEndpoint}|${publicKey.toBase58()}`, read, 30_000, setBalance, { event: 'hw:balance' });
  }, [connection, publicKey]);
  return balance;
}

export function WalletBar() {
  const { publicKey, connected, connecting, disconnect, wallet } = useWallet();
  const playNow = usePlayNow();
  const { setVisible } = useWalletModal();
  const balance = useMusdcBalance();
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  // Shown when copying isn't possible (in-app browsers often have no clipboard access): the fan copies it by hand.
  const [keyShown, setKeyShown] = useState<string | null>(null);
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const toggle = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent) => { if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false); };
    // Escape closes it and puts focus back on the wallet button (keyboard users aren't left on a removed element).
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') { setOpen(false); toggle.current?.focus(); } };
    document.addEventListener('mousedown', close);
    document.addEventListener('keydown', esc);
    // Opening moves focus into the panel, to its first control.
    ref.current?.querySelector<HTMLElement>('[role="dialog"] button, [role="dialog"] a')?.focus();
    return () => { document.removeEventListener('mousedown', close); document.removeEventListener('keydown', esc); };
  }, [open]);

  const faucet = async () => {
    if (!publicKey) return;
    setBusy(true);
    setMsg(null);
    try {
      const { ok, body: j } = await requestTestFunds(publicKey.toBase58());
      setMsg(ok ? `Sent${j.musdc ? ' 1,000 mUSDC' : ''}${j.musdc && j.sol ? ' +' : ''}${j.sol ? ' 0.02 SOL for fees' : ''}` : j.error ?? 'Couldn’t get test money — try again later.');
      setTimeout(refreshBalances, 1500);
    } catch {
      setMsg('Couldn’t reach Hypewar for test money — try again in a moment.');
    } finally {
      setBusy(false);
    }
  };

  if (!connected || !publicKey) {
    return (
      <span className="ax-cluster" style={{ gap: 6, flexWrap: 'nowrap' }}>
        <button type="button" className="ax-btn ax-btn--primary ax-btn--sm" onClick={playNow} disabled={connecting} style={{ whiteSpace: 'nowrap' }} title="No wallet app needed">
          <IconBolt className="ax-btn__icon" />
          <span className="ax-btn__label">{connecting ? 'Connecting…' : 'Play now'}</span>
        </button>
        <button type="button" className="ax-btn ax-btn--secondary ax-btn--sm" onClick={() => setVisible(true)} disabled={connecting} aria-label="Connect a wallet (Phantom, Solflare)" title="Connect Phantom or Solflare (Devnet)">
          <IconWallet className="ax-btn__icon" />
        </button>
      </span>
    );
  }
  const guest = isGuest(wallet?.adapter.name);

  const addr = publicKey.toBase58();
  return (
    <div ref={ref} style={{ position: 'relative' }}>
      <button ref={toggle} type="button" className="ax-btn ax-btn--secondary ax-btn--sm" onClick={() => setOpen((v) => !v)} aria-expanded={open} aria-haspopup="dialog" style={{ whiteSpace: 'nowrap', gap: 8 }}>
        {wallet?.adapter.icon && <img src={wallet.adapter.icon} alt="" width={16} height={16} />}
        <span className="ax-num" style={{ fontFamily: 'var(--ax-font-mono)' }}>{balance === null ? '…' : balance.toLocaleString('en-US', { maximumFractionDigits: 2 })} mUSDC</span>
        <span style={{ opacity: 0.6 }}>{addr.slice(0, 4)}…{addr.slice(-4)}</span>
      </button>
      {open && (
        <div role="dialog" aria-label="Wallet" className="ax-card" style={{ position: 'absolute', insetInlineEnd: 0, top: 'calc(100% + 8px)', width: 300, zIndex: 60, margin: 0, boxShadow: 'var(--ax-shadow-lg)' }}>
          <div className="ax-card__body" style={{ display: 'flex', flexDirection: 'column', gap: 'var(--ax-space-3)' }}>
            <div>
              <div style={{ fontSize: 'var(--ax-text-xs)', color: 'var(--ax-text-subtle)', textTransform: 'uppercase', letterSpacing: '.06em' }}>Devnet balance</div>
              <div className="ax-num" style={{ fontFamily: 'var(--ax-font-display)', fontSize: 'var(--ax-text-2xl)', fontWeight: 700, color: 'var(--ax-text-strong)' }}>{balance === null ? '…' : balance.toLocaleString('en-US', { maximumFractionDigits: 2 })} <span style={{ fontSize: 'var(--ax-text-sm)', color: 'var(--ax-text-muted)' }}>mUSDC</span></div>
            </div>
            <button type="button" className="ax-btn ax-btn--primary ax-btn--sm" onClick={faucet} disabled={busy}>
              <IconCoins className="ax-btn__icon" />
              <span className="ax-btn__label">{busy ? 'Sending…' : 'Get test funds'}</span>
            </button>
            {msg && <p role="status" style={{ margin: 0, fontSize: 'var(--ax-text-xs)', color: 'var(--ax-text-muted)' }}>{msg}</p>}
            {guest ? (
              <p style={{ margin: 0, fontSize: 'var(--ax-text-xs)', color: 'var(--ax-text-subtle)' }}>
                <b>Guest wallet</b> — a test key kept in this browser (devnet only; clearing site data loses it).{' '}
                <button type="button" className="hw-link" style={{ background: 'none', border: 0, padding: 0, cursor: 'pointer', font: 'inherit' }} onClick={() => {
                  const k = exportGuestKey();
                  if (!k) return;
                  const show = () => setKeyShown(k);
                  if (!navigator.clipboard?.writeText) return show();
                  navigator.clipboard.writeText(k).then(() => setMsg('Key copied — Phantom/Solflare can import it (Devnet).'), show);
                }}>Copy key</button>
              </p>
            ) : null}
            {guest && keyShown && (
              <label style={{ display: 'grid', gap: 4, fontSize: 'var(--ax-text-xs)', color: 'var(--ax-text-subtle)' }}>
                Copy this key by hand (test key, devnet only):
                <textarea readOnly value={keyShown} rows={3} onFocus={(e) => e.currentTarget.select()} style={{ fontFamily: 'var(--ax-font-mono)', fontSize: 11, wordBreak: 'break-all', resize: 'none' }} />
              </label>
            )}
            {guest && inAppBrowser() && (
              <p style={{ margin: 0, fontSize: 'var(--ax-text-xs)', color: 'var(--ax-warning-400, var(--ax-text-muted))' }}>Opened from X or another app? Open hypewar.fun in Safari or Chrome to keep your picks — this browser may forget your test wallet.</p>
            )}
            {!guest && <p style={{ margin: 0, fontSize: 'var(--ax-text-xs)', color: 'var(--ax-text-subtle)' }}>Set your wallet to <b>Devnet</b> (Phantom: Settings → Developer settings → Testnet mode; Solflare: Settings → Network). MetaMask has no Solana Devnet yet — use Phantom or Solflare. Test tokens only.</p>}
            <div className="ax-cluster" style={{ justifyContent: 'space-between' }}>
              <a href={`https://explorer.solana.com/address/${addr}?cluster=devnet`} target="_blank" rel="noreferrer" style={{ fontSize: 'var(--ax-text-xs)' }}>View on explorer</a>
              <button type="button" className="ax-btn ax-btn--ghost ax-btn--sm" onClick={() => { disconnect(); setOpen(false); }}>Disconnect</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
