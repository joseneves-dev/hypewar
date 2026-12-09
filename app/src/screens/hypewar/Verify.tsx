'use client';
/* Hypewar — creator verification: connect wallet → claim channel → code in bio → verified (with celebration). */
import '../../styles/hypewar-screens.css';
import { useCallback, useState, type CSSProperties } from 'react';
import Link from 'next/link';
import { IconCheck, IconCoins, IconShield, IconTwitch, IconUsers, IconWallet, IconYouTube } from '../../hypewar/icons';
import { PLATFORM } from '../../hypewar/format';
import type { Platform } from '../../hypewar/types';
import { Burst, HwToast, IconArrowLeft, IconArrowRight, IconCopy, IconLink, IconLock, IconRocket, IconSparkles, Stepper } from '../../components/hypewar/ArenaKit';

const CODE = 'HYPEWAR-7F3K';
const STEPS = [
  { label: 'Wallet', hint: 'Where fees land', icon: <IconWallet size={18} /> },
  { label: 'Channel', hint: 'Which one is yours', icon: <IconLink size={18} /> },
  { label: 'Bio code', hint: 'Prove it', icon: <IconShield size={18} /> },
];
const DEMO_WALLET = '9fWc…Pm4D';

export function Verify() {
  const [step, setStep] = useState(0);
  const [platform, setPlatform] = useState<'twitch' | 'youtube'>('twitch');
  const [handle, setHandle] = useState('');
  const [busy, setBusy] = useState<null | 'wallet' | 'check'>(null);
  const [verified, setVerified] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const closeToast = useCallback(() => setToast(null), []);
  const clean = handle.replace(/^@/, '');
  const okHandle = /^[a-z0-9_.]{3,30}$/i.test(clean);
  const pc = PLATFORM[platform as Platform].color;

  const connect = () => { setBusy('wallet'); setTimeout(() => { setBusy(null); setStep(1); setToast('Wallet connected'); }, 900); };
  const check = () => { setBusy('check'); setTimeout(() => { setBusy(null); setVerified(true); }, 1400); };
  const copy = () => { navigator.clipboard?.writeText(CODE).catch(() => {}); setToast('Code copied — paste it in your bio'); };

  return (
    <div className="hx-page">
      <header className="hx-pagehead">
        <span className="hx-pagehead__eyebrow"><IconShield size={14} /> Creator verification · preview, not live yet</span>
        <h1 className="hx-pagehead__title">Get verified, get paid</h1>
        <p className="hx-pagehead__sub">Planned: prove the channel is yours in about a minute, then launch battles and earn half of their trading fees.</p>
      <div className="ax-alert ax-alert--info" role="note" style={{ margin: 0 }}>
        <b>Preview.</b> This is the creator opt-in flow (code in your bio, checked through the official Twitch API). It is simulated in this build: the wallet shown is a placeholder, nothing is checked or written on-chain, and no fees are paid yet.
      </div>

      </header>

      <div className="hx-verify">
        <section className="ax-card hx-vcard" role="region" aria-label="Verification steps" style={{ '--pc': pc } as CSSProperties}>
          {verified ? (
            <div className="hx-verified">
              <Burst colors={[pc, 'var(--ax-accent)', 'var(--ax-warning-500)', 'var(--ax-viz-pink)', 'var(--ax-viz-cyan)']} count={40} seed={5} />
              <span className="hx-verified__badge" aria-hidden="true">
                <svg viewBox="0 0 24 24" width={56} height={56} fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round"><path d="M5 7.2a2.2 2.2 0 0 1 2.2 -2.2h1a2.2 2.2 0 0 0 1.55 -.64l.7 -.7a2.2 2.2 0 0 1 3.12 0l.7 .7c.412 .41 .97 .64 1.55 .64h1a2.2 2.2 0 0 1 2.2 2.2v1c0 .58 .23 1.138 .64 1.55l.7 .7a2.2 2.2 0 0 1 0 3.12l-.7 .7a2.2 2.2 0 0 0 -.64 1.55v1a2.2 2.2 0 0 1 -2.2 2.2h-1a2.2 2.2 0 0 0 -1.55 .64l-.7 .7a2.2 2.2 0 0 1 -3.12 0l-.7 -.7a2.2 2.2 0 0 0 -1.55 -.64h-1a2.2 2.2 0 0 1 -2.2 -2.2v-1a2.2 2.2 0 0 0 -.64 -1.55l-.7 -.7a2.2 2.2 0 0 1 0 -3.12l.7 -.7a2.2 2.2 0 0 0 .64 -1.55v-1" /><path d="M9 12l2 2l4 -4" /></svg>
              </span>
              <span className="hx-verified__eyebrow">You’re verified</span>
              <h2 className="hx-verified__title">Welcome to the arena, @{clean}</h2>
              <p className="hx-verified__sub">
                Your {platform === 'twitch' ? 'Twitch' : 'YouTube'} channel is linked to <span className="ax-num" style={{ fontFamily: 'var(--ax-font-mono)' }}>{DEMO_WALLET}</span>. (Preview — in the live version the API checks your bio via the Twitch API and records the link on Solana.)
              </p>
              <div className="hx-verified__perks">
                <span><IconRocket size={18} /> Launch battles</span>
                <span><IconCoins size={18} /> Earn 1% per trade</span>
                <span><IconUsers size={18} /> Listed for fans</span>
              </div>
              <Link href="/create" className="hx-cta hx-cta--auto" style={{ '--sc': 'var(--ax-accent)' } as CSSProperties}><IconRocket size={18} /> Start your first battle</Link>
            </div>
          ) : (
            <>
              <div className="hx-builder__stepper"><Stepper steps={STEPS} current={step} /></div>
              <div className="hx-builder__body">
                {step === 0 && (
                  <div className="hx-vstep">
                    <span className="hx-vstep__art" aria-hidden="true"><IconWallet size={40} /></span>
                    <h2 className="hx-vstep__title">Connect the wallet that gets paid</h2>
                    <p className="hx-vstep__sub">Your share of trading fees lands here, and it’s how Hypewar knows the battles are yours. Devnet for now.</p>
                    <button type="button" className="hx-cta hx-cta--auto" style={{ '--sc': 'var(--ax-accent)' } as CSSProperties} onClick={connect} disabled={busy === 'wallet'} aria-busy={busy === 'wallet'}>
                      {busy === 'wallet' ? <><span className="ax-spinner ax-spinner--sm" aria-hidden="true" /> Waiting for wallet…</> : <><IconWallet size={18} /> Connect wallet</>}
                    </button>
                  </div>
                )}

                {step === 1 && (
                  <form className="hx-vstep hx-vstep--form" onSubmit={(e) => { e.preventDefault(); if (okHandle) setStep(2); }}>
                    <span className="hx-wallet-ok"><IconCheck size={14} /> Wallet <span className="ax-num">{DEMO_WALLET}</span> connected</span>
                    <fieldset className="hx-fs">
                      <legend>Where do you stream?</legend>
                      <div className="hx-bigchips">
                        {(['twitch', 'youtube'] as const).map((p) => (
                          <label key={p} className={`hx-bigchip hx-bigchip--row${platform === p ? ' is-on' : ''}`} style={{ '--cc': PLATFORM[p].color } as CSSProperties}>
                            <input type="radio" name="vf-platform" value={p} checked={platform === p} onChange={() => setPlatform(p)} className="ax-visually-hidden" />
                            <span className="hx-bigchip__icon hx-bigchip__icon--brand">{p === 'twitch' ? <IconTwitch size={22} /> : <IconYouTube size={22} />}</span>
                            <span><b>{p === 'twitch' ? 'Twitch' : 'YouTube'}</b><small>{p === 'twitch' ? 'Code goes in your bio' : 'Code goes in your channel description'}</small></span>
                          </label>
                        ))}
                      </div>
                    </fieldset>
                    <div className="ax-field">
                      <label className="ax-label" htmlFor="vf-handle">{platform === 'twitch' ? 'Twitch username' : 'YouTube handle'}</label>
                      <div className="ax-input-group">
                        <span className="ax-input-group__addon">@</span>
                        <input id="vf-handle" className="ax-input ax-input--lg" value={handle} onChange={(e) => setHandle(e.target.value.trim())} placeholder={platform === 'twitch' ? 'yourname' : 'yourchannel'} autoComplete="off" aria-describedby="vf-handle-hint" />
                      </div>
                      <span id="vf-handle-hint" className="ax-help">3–30 letters, numbers, dots or underscores.</span>
                    </div>
                    <div className="hx-builder__nav">
                      <button type="button" className="ax-btn ax-btn--ghost" onClick={() => setStep(0)}><IconArrowLeft size={16} /> Back</button>
                      <button type="submit" className="ax-btn ax-btn--primary ax-btn--lg" disabled={!okHandle}>Get my code <IconArrowRight size={16} /></button>
                    </div>
                  </form>
                )}

                {step === 2 && (
                  <div className="hx-vstep hx-vstep--form">
                    <p className="hx-vstep__sub" style={{ textAlign: 'start' }}>
                      Paste this code anywhere in the {platform === 'twitch' ? 'bio' : 'description'} of <b style={{ color: 'var(--ax-text-strong)' }}>@{clean}</b>, save, then hit check.
                    </p>
                    <div className="hx-code">
                      <span className="hx-code__cap">Your one-time code</span>
                      <div className="hx-code__cells" aria-label={`Code ${CODE.split('').join(' ')}`} role="img">
                        {CODE.split('').map((ch, i) => (ch === '-' ? <span key={i} className="hx-code__dash" aria-hidden="true">–</span> : <span key={i} className="hx-code__cell" aria-hidden="true">{ch}</span>))}
                      </div>
                      <button type="button" className="ax-btn ax-btn--secondary" onClick={copy}><IconCopy size={16} /> Copy code</button>
                    </div>
                    <ol className="hx-howto">
                      <li><span>1</span>Open your {platform === 'twitch' ? 'Twitch profile settings' : 'YouTube Studio → Customisation'}</li>
                      <li><span>2</span>Paste <code>{CODE}</code> into the {platform === 'twitch' ? 'bio' : 'description'} and save</li>
                      <li><span>3</span>Come back and check — we read it from the official API</li>
                    </ol>
                    <div className="hx-builder__nav">
                      <button type="button" className="ax-btn ax-btn--ghost" onClick={() => setStep(1)}><IconArrowLeft size={16} /> Back</button>
                      <button type="button" className="hx-cta hx-cta--auto" style={{ '--sc': pc } as CSSProperties} onClick={check} disabled={busy === 'check'} aria-busy={busy === 'check'}>
                        {busy === 'check' ? <><span className="ax-spinner ax-spinner--sm" aria-hidden="true" /> Reading your {platform === 'twitch' ? 'bio' : 'description'}…</> : <><IconShield size={18} /> Check my {platform === 'twitch' ? 'bio' : 'channel'}</>}
                      </button>
                    </div>
                  </div>
                )}
              </div>
            </>
          )}
        </section>

        <aside className="hx-why" aria-label="Why verify">
          <div className="hx-why__hero">
            <IconSparkles size={22} />
            <h2>Why get verified?</h2>
          </div>
          <ul>
            <li><span className="hx-why__ic" style={{ '--i': 'var(--ax-viz-violet)' } as CSSProperties}><IconRocket size={18} /></span><span><b>Call out anyone</b>Launch battles against other verified creators — your chat picks the winner.</span></li>
            <li><span className="hx-why__ic" style={{ '--i': 'var(--ax-viz-emerald)' } as CSSProperties}><IconCoins size={18} /></span><span><b>Get paid on hype</b>Half of the 2% fee on every trade in your battles goes straight to your wallet.</span></li>
            <li><span className="hx-why__ic" style={{ '--i': 'var(--ax-viz-cyan)' } as CSSProperties}><IconShield size={18} /></span><span><b>Consent first</b>After launch, only verified creators get listed. Hackathon battles use public Twitch data and are marked “not affiliated”.</span></li>
            <li><span className="hx-why__ic" style={{ '--i': 'var(--ax-viz-amber)' } as CSSProperties}><IconLock size={18} /></span><span><b>Kept fair</b>You and your linked wallets can’t pick a side on your own battles.</span></li>
          </ul>
        </aside>
      </div>

      {toast && <HwToast title={toast} onClose={closeToast} />}
    </div>
  );
}
