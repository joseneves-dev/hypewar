/*
 * Contact — email and X only (no form: nothing to store, nothing to spam).
 * Streamers get their own line: a battle about them can be taken off the site on request.
 */
import type { ReactNode } from 'react';
import { IconInfo } from '../../hypewar/icons';
import { CONTACT_EMAIL, X_HANDLE, X_URL, mailto } from '../../hypewar/contact';
import '../../styles/hypewar-screens.css';

const SECTIONS: { title: string; body: ReactNode }[] = [
  {
    title: 'Questions and bugs',
    body: <>
      Something not working, or a question about how a battle was settled? Email{' '}
      <a href={mailto()}>{CONTACT_EMAIL}</a>. If it’s about one battle, include its link.
    </>,
  },
  {
    title: 'Streamers',
    body: <>
      Want a battle about you removed? Email <a href={mailto('Remove a battle')}>{CONTACT_EMAIL}</a> with your channel name
      and we’ll take it down. Every battle page also has a “Report this battle” link at the bottom.
    </>,
  },
  {
    title: 'On X',
    body: <>
      New battles and results: <a href={X_URL} target="_blank" rel="noreferrer">@{X_HANDLE}</a>.
    </>,
  },
];

export function ContactPage() {
  return (
    <div className="hx-page">
      <header className="hx-pagehead">
        <span className="hx-pagehead__eyebrow"><IconInfo size={14} /> Get in touch</span>
        <h1 className="hx-pagehead__title">Contact</h1>
        <p className="hx-pagehead__sub">Questions, bugs, or a battle you want removed: email is the best way to reach us.</p>
      </header>
      <div className="ax-card">
        <div className="ax-card__body hw-terms">
          {SECTIONS.map((s) => (
            <section key={s.title}>
              <h2>{s.title}</h2>
              <p>{s.body}</p>
            </section>
          ))}
        </div>
      </div>
    </div>
  );
}
