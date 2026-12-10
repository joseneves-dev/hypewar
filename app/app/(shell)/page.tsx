import type { Metadata } from 'next';
import { Battles } from '../../src/screens/hypewar/Battles';
import { fetchBattleList, homeBattles } from '../../src/hypewar/battleSummary';
import type { ApiBattle } from '../../src/hypewar/realBattles';
import { jsonLdHtml, siteJsonLd } from '../../src/hypewar/seo';

export const metadata: Metadata = {
  title: { absolute: 'Hypewar — creator battles: who will outhype who?' },
  alternates: { canonical: '/' },
};

/* Rebuilt at most once a minute (the battle list is cached as long): the cards are in the HTML, the browser keeps them live. */
export const revalidate = 60;

/** A production server regenerating the page, not `next build` (NEXT_PHASE, set by Next while it builds) or dev. */
const keepLastGood = () => process.env.NODE_ENV === 'production' && process.env.NEXT_PHASE !== 'phase-production-build';

/* Hypewar home: the battles arena. The server reads the battle list so the cards are in the first HTML (search engines,
 * link previews, slow phones). An API that doesn't answer during the build (or in dev) gives the page without them,
 * which then loads the list in the browser as before — never a failed build. On a live server a failed read throws
 * instead: Next then keeps serving the last good copy (and tries again on the next request) rather than caching an
 * empty page for a minute. */
export default async function Home() {
  const list = await fetchBattleList();
  if (!list && keepLastGood()) throw new Error('Hypewar API did not answer: keeping the previous home page');
  const rows = homeBattles(list) as unknown as ApiBattle[];
  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLdHtml(siteJsonLd()) }} />
      <Battles initial={rows.length ? { rows, at: Date.now() } : null} />
    </>
  );
}
