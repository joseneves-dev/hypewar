'use client';
/* Hypewar — creator verification: connect wallet → get code → put it in your bio → verify. */
import { useState } from 'react';
import { PageHead } from '../../components/shell/PageHead';
import { IconCheck, IconShield, IconTwitch, IconWallet, IconYouTube } from '../../hypewar/icons';
import type { Platform } from '../../hypewar/types';

export function Verify() {
  const [step, setStep] = useState(1);
  const [platform, setPlatform] = useState<Platform>('twitch');
  const [handle, setHandle] = useState('');
  const code = 'hypewar-7F3K';

  const steps = ['Connect wallet', 'Add code to your bio', 'Verify'];

  return (
    <>
      <PageHead title="Creator verification" subtitle="Prove you own the channel. Verified creators can launch battles and earn half of the trading fees on them." />
      <div className="ax-dash-grid">
        <section className="ax-card ax-col--8" role="region" aria-label="Verification steps">
          <div className="ax-card__body" style={{ display: 'flex', flexDirection: 'column', gap: 'var(--ax-space-5)' }}>
            <ol style={{ display: 'flex', gap: 'var(--ax-space-3)', listStyle: 'none', padding: 0, margin: 0, flexWrap: 'wrap' }}>
              {steps.map((s, i) => {
                const n = i + 1;
                const done = step > n;
                const on = step === n;
                return (
                  <li key={s} className="ax-cluster" style={{ gap: 8, color: on ? 'var(--ax-text-strong)' : 'var(--ax-text-muted)', fontWeight: on ? 600 : 500 }}>
                    <span style={{ width: 26, height: 26, borderRadius: '50%', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', fontSize: 'var(--ax-text-xs)', background: done || on ? 'var(--ax-accent)' : 'var(--ax-surface-subtle)', color: done || on ? 'var(--ax-on-accent)' : 'var(--ax-text-muted)' }}>
                      {done ? <IconCheck size={14} /> : n}
                    </span>
                    {s}
                  </li>
                );
              })}
            </ol>

            {step === 1 && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--ax-space-3)', alignItems: 'flex-start' }}>
                <p style={{ margin: 0, color: 'var(--ax-text-muted)' }}>Your wallet receives your share of trading fees and identifies you as the creator.</p>
                <button type="button" className="ax-btn ax-btn--primary" onClick={() => setStep(2)}>
                  <IconWallet className="ax-btn__icon" /><span className="ax-btn__label">Connect wallet</span>
                </button>
              </div>
            )}

            {step === 2 && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--ax-space-4)' }}>
                <div className="ax-btn-group ax-btn-group--segmented" role="group" aria-label="Platform">
                  <button type="button" className={`ax-btn ax-btn--sm ${platform === 'twitch' ? 'is-selected' : ''}`} onClick={() => setPlatform('twitch')}><IconTwitch size={14} /> Twitch</button>
                  <button type="button" className={`ax-btn ax-btn--sm ${platform === 'youtube' ? 'is-selected' : ''}`} onClick={() => setPlatform('youtube')}><IconYouTube size={14} /> YouTube</button>
                </div>
                <div className="ax-field">
                  <label className="ax-label" htmlFor="vf-handle">{platform === 'twitch' ? 'Twitch username' : 'YouTube channel (@handle)'}</label>
                  <input id="vf-handle" className="ax-input" value={handle} onChange={(e) => setHandle(e.target.value.trim())} placeholder={platform === 'twitch' ? 'yourname' : '@yourchannel'} />
                </div>
                <div style={{ padding: 'var(--ax-space-4)', borderRadius: 'var(--ax-radius-md)', background: 'var(--ax-surface-subtle)', display: 'flex', flexDirection: 'column', gap: 'var(--ax-space-2)' }}>
                  <span style={{ fontSize: 'var(--ax-text-sm)', color: 'var(--ax-text-muted)' }}>Paste this code anywhere in your {platform === 'twitch' ? 'Twitch bio' : 'YouTube channel description'}:</span>
                  <div className="ax-cluster" style={{ gap: 'var(--ax-space-2)' }}>
                    <code style={{ fontFamily: 'var(--ax-font-mono)', fontSize: 'var(--ax-text-lg)', fontWeight: 600, color: 'var(--ax-text-strong)', padding: '6px 12px', borderRadius: 'var(--ax-radius-sm)', background: 'var(--ax-surface-solid)', border: '1px dashed var(--ax-border-strong, var(--ax-border))' }}>{code}</code>
                    <button type="button" className="ax-btn ax-btn--secondary ax-btn--sm" onClick={() => navigator.clipboard?.writeText(code)}>Copy</button>
                  </div>
                  <span style={{ fontSize: 'var(--ax-text-xs)', color: 'var(--ax-text-subtle)' }}>You can remove it once you’re verified.</span>
                </div>
                <button type="button" className="ax-btn ax-btn--primary" disabled={!handle} onClick={() => setStep(3)} style={{ alignSelf: 'flex-start' }}>
                  <span className="ax-btn__label">I’ve added it</span>
                </button>
              </div>
            )}

            {step === 3 && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--ax-space-3)', alignItems: 'flex-start' }}>
                <span className="ax-badge ax-badge--soft ax-badge--success ax-badge--pill"><IconCheck size={12} /> Verified</span>
                <p style={{ margin: 0 }}>
                  <b>@{handle.replace(/^@/, '')}</b> on {platform === 'twitch' ? 'Twitch' : 'YouTube'} is now linked to your wallet. The proof is recorded on Solana.
                </p>
                <a className="ax-btn ax-btn--primary" href="/create"><span className="ax-btn__label">Start your first battle</span></a>
              </div>
            )}
          </div>
        </section>

        <section className="ax-card ax-col--4" role="region" aria-label="Why verify">
          <div className="ax-card__header"><div className="ax-card__titles"><h2 className="ax-card__title">Why verify?</h2></div></div>
          <div className="ax-card__body" style={{ display: 'flex', flexDirection: 'column', gap: 'var(--ax-space-3)', fontSize: 'var(--ax-text-sm)', color: 'var(--ax-text-muted)' }}>
            <span className="ax-cluster" style={{ gap: 8, flexWrap: 'nowrap', alignItems: 'flex-start' }}><IconShield size={16} style={{ flex: 'none', marginTop: 2, color: 'var(--ax-accent)' }} />Only verified creators are listed — nobody can open a market on you without your consent.</span>
            <span className="ax-cluster" style={{ gap: 8, flexWrap: 'nowrap', alignItems: 'flex-start' }}><IconCheck size={16} style={{ flex: 'none', marginTop: 2, color: 'var(--ax-accent)' }} />Earn half of the 2% fee on every trade in your battles.</span>
            <span className="ax-cluster" style={{ gap: 8, flexWrap: 'nowrap', alignItems: 'flex-start' }}><IconCheck size={16} style={{ flex: 'none', marginTop: 2, color: 'var(--ax-accent)' }} />Give your chat something to play for during the stream.</span>
            <span className="ax-cluster" style={{ gap: 8, flexWrap: 'nowrap', alignItems: 'flex-start' }}><IconCheck size={16} style={{ flex: 'none', marginTop: 2, color: 'var(--ax-accent)' }} />You and your linked wallets can’t bet on your own battles — keeps it fair.</span>
          </div>
        </section>
      </div>
    </>
  );
}

export default Verify;
