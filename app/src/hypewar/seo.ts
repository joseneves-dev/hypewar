/*
 * Search copy for battle pages: titles, descriptions, the server-rendered "About this battle" text and structured data.
 * Written for searches like "ibai vs auronplay": the creators' names come first. Platform-neutral (creators, streamers)
 * and no betting words: Hypewar is free, with test tokens and no real money.
 */
import type { BattleSummary } from './battleSummary';

export const SITE_URL = 'https://www.hypewar.fun';
export const FREE_LINE = 'Free to play with test tokens, no real money.';

const num = (x: number) => x.toLocaleString('en-US');
const day = (d: Date) => d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
const when = (d: Date) =>
  d.toLocaleString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', timeZone: 'UTC' }) + ' UTC';

/** The other creators in a group battle. */
const rivals = (s: BattleSummary) => s.names.filter((n) => n !== s.a.displayName);

/** What the battle measures, as a noun phrase: "the higher live viewer peak", "more new followers". */
function measure(s: BattleSummary): string {
  return s.peak ? 'the higher peak of live viewers' : 'more new followers';
}

/** The page title, names first. The layout adds " · Hypewar". */
export function battleSeoTitle(s: BattleSummary): string {
  const A = s.a.displayName;
  if (s.groupOf) return `${[A, ...rivals(s)].join(' vs ')}: will ${A} peak highest?`;
  if (s.goLive) return `Will ${A} go live by ${day(s.endsAt)}?`;
  if (s.line !== undefined) return `${A}: over or under ${num(s.line)} ${s.peak ? 'live viewers' : 'new followers'}?`;
  if (s.b) return `${A} vs ${s.b.displayName}: who gets ${s.peak ? 'more live viewers' : 'more followers'}?`;
  return `${A} creator battle`;
}

/** The result in one sentence, or null while the battle is open. */
export function resultSentence(s: BattleSummary): string | null {
  if (s.state !== 'settled' || !s.winner) return null;
  const A = s.a.displayName;
  if (s.groupOf) return s.winner === 'Top peak' ? `${A} hit the highest peak of the group.` : `${A} didn't hit the highest peak of the group.`;
  if (s.goLive) return s.winner === 'Went live' ? `${A} went live in time.` : `${A} stayed offline.`;
  if (s.line !== undefined) {
    const got = s.scoreA === null ? '' : ` with ${num(s.scoreA)}`;
    return `${A} finished ${s.winner.toLowerCase()} the line of ${num(s.line)}${got}.`;
  }
  const [won, lost] = s.winner === A ? [s.scoreA, s.scoreB] : [s.scoreB, s.scoreA];
  const score = won !== null && lost !== null ? ` (${num(won)} to ${num(lost)})` : '';
  return `${s.winner} won with ${measure(s)}${score}.`;
}

/** The question the battle asks, platform-neutral. */
export function battleQuestion(s: BattleSummary): string {
  const A = s.a.displayName;
  const by = when(s.endsAt);
  if (s.groupOf) return `Will ${A} hit the highest live viewer peak of ${s.groupOf} creators by ${by}?`;
  if (s.goLive) return `Will ${A} go live by ${by}?`;
  if (s.line !== undefined) return `Will ${A} ${s.peak ? 'peak above' : 'gain more than'} ${num(s.line)} ${s.peak ? 'live viewers' : 'followers'} by ${by}?`;
  if (s.b) return `Who gets ${measure(s)}, ${A} or ${s.b.displayName}, by ${by}?`;
  return `${A} creator battle, ends ${by}.`;
}

/** Meta description (about 160 characters): the matchup, then the result or an invitation, then that it's free. */
export function battleSeoDescription(s: BattleSummary): string {
  const A = s.a.displayName;
  const lead = s.b ? `${A} vs ${s.b.displayName} creator battle.` : s.groupOf ? `${[A, ...rivals(s)].join(' vs ')} creator battle.` : `${A} creator battle.`;
  const result = resultSentence(s);
  const middle = result
    ? `${result} See the final score and public evidence.`
    : s.state === 'settling'
      ? `${battleQuestion(s)} The result is being checked.`
      : `${battleQuestion(s)} Follow the live score and pick a side.`;
  return `${lead} ${middle} ${FREE_LINE}`;
}

/** Paragraphs for the server-rendered "About this battle" section: readable without JavaScript, and by crawlers. */
export function battleAbout(s: BattleSummary): string[] {
  const A = s.a.displayName;
  const span = `from ${when(s.startsAt)} to ${when(s.endsAt)}`;
  const what = s.groupOf
    ? `${A} is up against ${rivals(s).join(', ')} in a ${s.groupOf}-creator battle on Hypewar: whoever hits the highest peak of live viewers ${span} wins the group.`
    : s.goLive
      ? `This Hypewar battle asks whether ${A} starts a live stream ${span}.`
      : s.line !== undefined
        ? `This Hypewar battle asks whether ${A} ${s.peak ? 'peaks above' : 'gains more than'} ${num(s.line)} ${s.peak ? 'live viewers' : 'new followers'} ${span}.`
        : s.b
          ? `${A} and ${s.b.displayName} go head to head on Hypewar: the creator with ${measure(s)} ${span} wins.`
          : `A Hypewar creator battle with ${A}, ${span}.`;
  const status =
    resultSentence(s) ??
    (s.state === 'upcoming' ? 'The battle hasn’t started yet. Pick a side before it does.'
      : s.state === 'live' ? 'The battle is live now: follow the score as it updates and pick a side.'
      : 'The battle has ended and the final readings are being checked.');
  const how =
    'Hypewar reads each creator’s public channel numbers through the battle and saves every reading as public evidence, so anyone can check the result. ' +
    `${FREE_LINE} Hypewar isn’t affiliated with the creators.`;
  return [what, status, how];
}

/** schema.org structured data: the battle page, who it's about, and where it sits on the site. */
export function battleJsonLd(s: BattleSummary, path: string): object {
  const url = `${SITE_URL}${path}`;
  const people = [s.a, ...(s.b ? [s.b] : [])].map((p) => ({ '@type': 'Person', name: p.displayName, ...(p.image ? { image: p.image } : {}) }));
  for (const n of rivals(s)) if (!people.some((p) => p.name === n)) people.push({ '@type': 'Person', name: n });
  return {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'WebPage',
        '@id': url,
        url,
        name: battleSeoTitle(s),
        description: battleSeoDescription(s),
        inLanguage: 'en',
        isPartOf: { '@id': `${SITE_URL}/#website` },
        about: people,
        dateModified: new Date(Math.min(Date.now(), s.endsAt.getTime())).toISOString(),
        breadcrumb: { '@id': `${url}#breadcrumb` },
      },
      {
        '@type': 'BreadcrumbList',
        '@id': `${url}#breadcrumb`,
        itemListElement: [
          { '@type': 'ListItem', position: 1, name: 'Battles', item: `${SITE_URL}/` },
          { '@type': 'ListItem', position: 2, name: battleSeoTitle(s), item: url },
        ],
      },
    ],
  };
}

/** schema.org data for the home page: the site and who runs it. */
export function siteJsonLd(): object {
  return {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'WebSite',
        '@id': `${SITE_URL}/#website`,
        url: `${SITE_URL}/`,
        name: 'Hypewar',
        description: 'Creator battles: pick a side in streamer and influencer rivalries. ' + FREE_LINE,
        inLanguage: 'en',
        publisher: { '@id': `${SITE_URL}/#org` },
      },
      {
        '@type': 'Organization',
        '@id': `${SITE_URL}/#org`,
        name: 'Hypewar',
        url: `${SITE_URL}/`,
        logo: `${SITE_URL}/favicon.svg`,
        sameAs: ['https://x.com/hypewarfun'],
      },
    ],
  };
}

/** JSON for a <script type="application/ld+json">, safe inside HTML (no "</script>" breakout). */
export const jsonLdHtml = (data: object) => JSON.stringify(data).replace(/</g, '\\u003c');
