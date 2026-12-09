import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { BattleDetail } from '../../../../src/screens/hypewar/BattleDetail';
import { battleExists, getBattleSummary } from '../../../../src/hypewar/battleSummary';
import { battleAbout, battleJsonLd, battleQuestion, battleSeoDescription, battleSeoTitle, jsonLdHtml } from '../../../../src/hypewar/seo';

/** Real battles are "tw-<number>". */
const isRealId = (id: string) => /^tw-\d+$/.test(id);

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }): Promise<Metadata> {
  const { id } = await params;
  if (!isRealId(id)) return { title: 'Battle not found', robots: { index: false } };
  const s = await getBattleSummary(id);
  const path = `/battles/${id}`;
  const title = s ? battleSeoTitle(s) : 'Creator battle';
  const description = s ? battleSeoDescription(s) : 'A real creator battle on Hypewar. Free to play with test tokens, no real money.';
  return {
    title,
    description,
    alternates: { canonical: path },
    openGraph: { siteName: 'Hypewar', locale: 'en_US', title: `${title} · Hypewar`, description, url: path, type: 'website' },
    twitter: { card: 'summary_large_image', site: '@hypewarfun', title: `${title} · Hypewar`, description },
  };
}

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!isRealId(id)) notFound();
  const s = await getBattleSummary(id);
  // A battle that doesn't exist (or was taken down) answers 404, so search engines drop it. Not when the API is down.
  if (!s && (await battleExists(id)) === 'no') notFound();
  if (!s) return <BattleDetail id={id} />;

  const [what, status, how] = battleAbout(s);
  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLdHtml(battleJsonLd(s, `/battles/${id}`)) }} />
      <BattleDetail
        id={id}
        // Server-rendered while the live battle loads in the browser: the question is in the page's first HTML.
        fallback={<h1 className="hx-seo-title">{battleQuestion(s)}</h1>}
        about={
          <section className="hx-about" aria-labelledby="hx-about-title">
            <h2 id="hx-about-title" className="hx-about__title">About this battle</h2>
            <p>{what}</p>
            <p>{status}</p>
            <p>{how}</p>
            <p><Link className="hw-link" href="/">See more creator battles</Link></p>
          </section>
        }
      />
    </>
  );
}
