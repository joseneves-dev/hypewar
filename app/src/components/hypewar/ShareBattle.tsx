'use client';
/* "Challenge a friend" on a battle page: post it on X, or copy the link for Discord / WhatsApp / a DM.
 * The link unfurls with the battle's preview image (opengraph-image.tsx). */
import { useEffect, useState } from 'react';
import type { Market } from '../../hypewar/types';
import { battleUrl, xShareUrl } from '../../hypewar/share';
import { resultText } from './ArenaKit';

/** Like the link preview: an invitation until the battle ends, the result once it's settled (not "Pick a side" on a finished battle). */
const shareText = (m: Market) =>
  m.status === 'settled' && m.winner ? `${m.question} ${resultText(m, m.winner)}.`
  : Date.now() < m.endTs ? `${m.question} Pick a side.`
  : m.question;

export function ShareBattle({ m }: { m: Market }) {
  const [state, setState] = useState<'idle' | 'copied' | 'failed'>('idle');
  useEffect(() => {
    if (state !== 'copied') return;
    const t = setTimeout(() => setState('idle'), 2000);
    return () => clearTimeout(t);
  }, [state]);
  const url = battleUrl(m.id);
  const copy = () => navigator.clipboard.writeText(url).then(() => setState('copied'), () => setState('failed'));
  return (
    <div className="hx-share" role="group" aria-label="Challenge a friend">
      <span className="hx-share__cap">Challenge a friend</span>
      <a className="ax-btn ax-btn--secondary ax-btn--sm" href={xShareUrl(shareText(m), url)} target="_blank" rel="noreferrer">Post on X</a>
      {state === 'failed'
        ? <input className="ax-input hx-share__url" readOnly value={url} aria-label="Battle link" onFocus={(e) => e.currentTarget.select()} />
        : <button type="button" className="ax-btn ax-btn--secondary ax-btn--sm" onClick={copy}><span aria-live="polite">{state === 'copied' ? 'Link copied' : 'Copy link'}</span></button>}
    </div>
  );
}
