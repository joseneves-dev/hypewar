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

/* Hypewar home: the battles arena. The server reads the battle list so the cards are in the first HTML (search engines,
 * link previews, slow phones); an API that doesn't answer (build, outage) gives the page without them, which then loads
 * the list in the browser as before — never a failed build or page. */
export default async function Home() {
  const rows = homeBattles(await fetchBattleList()) as unknown as ApiBattle[];
  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLdHtml(siteJsonLd()) }} />
      <Battles initial={rows.length ? { rows, at: Date.now() } : null} />
    </>
  );
}
