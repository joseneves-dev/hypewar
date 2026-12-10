import type { Metadata } from 'next';
import { notFound, redirect } from 'next/navigation';
import { BattleDetail } from '../../../../../src/screens/hypewar/BattleDetail';
import { battleExists, getBattleSummary } from '../../../../../src/hypewar/battleSummary';
import { battleQuestion, FREE_LINE } from '../../../../../src/hypewar/seo';
import { CHALLENGE, callHeadline, callLabel, callPath, callStatus, parseCall } from '../../../../../src/hypewar/callShare';

/*
 * "I called it" share page: /battles/<id>/call?side=a&at=34&x=2.9. Crawlers read its own preview tags (the player's
 * call on the card); people get the battle itself with that side picked in the slip (BattleDetail reads ?side=).
 * Not for search: noindex, canonical to the battle page, not in the sitemap.
 */

type Props = { params: Promise<{ id: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> };

const isRealId = (id: string) => /^tw-\d+$/.test(id);

export async function generateMetadata({ params, searchParams }: Props): Promise<Metadata> {
  const { id } = await params;
  const call = parseCall(await searchParams);
  const robots = { index: false, follow: true };
  if (!isRealId(id)) return { title: 'Battle not found', robots };
  if (!call) return { robots }; // redirected to the battle page
  const battle = `/battles/${id}`;
  const s = await getBattleSummary(id, { fresh: true }); // fresh: a win shows as soon as the API has the result
  const path = callPath(id, call);
  const headline = s ? callHeadline(callLabel(s, call.side), call, callStatus(s, call.side)) : 'My pick on Hypewar';
  const description = `${s ? `${battleQuestion(s)} ` : ''}${CHALLENGE} ${FREE_LINE}`;
  const image = { url: path.replace('/call?', '/call/image?'), width: 1200, height: 630, alt: headline };
  return {
    title: headline,
    description,
    robots,
    alternates: { canonical: battle },
    openGraph: { siteName: 'Hypewar', locale: 'en_US', title: `${headline} · Hypewar`, description, url: path, type: 'website', images: [image] },
    twitter: { card: 'summary_large_image', site: '@hypewarfun', title: `${headline} · Hypewar`, description, images: [image] },
  };
}

export default async function Page({ params, searchParams }: Props) {
  const { id } = await params;
  if (!isRealId(id)) notFound();
  const call = parseCall(await searchParams);
  if (!call) redirect(`/battles/${id}`);
  const s = await getBattleSummary(id, { fresh: true });
  if (!s && (await battleExists(id)) === 'no') notFound();
  const status = s ? callStatus(s, call.side) : null;
  const headline = s ? callHeadline(callLabel(s, call.side), call, status!) : null;
  // What to do next depends on the battle: pick while it's open, see how it went once it's over.
  const next = !s || status === 'open' ? 'Pick your side below.' : s.state === 'settled' ? 'See how it ended below.' : 'The result is being checked — see the battle below.';
  return (
    <>
      {headline && (
        <p className="hx-callout" role="note">
          A friend shared their call: <b>{headline}</b>. {status === 'open' ? `${CHALLENGE} ` : ''}{next}
        </p>
      )}
      <BattleDetail id={id} fallback={s ? <h1 className="hx-seo-title">{battleQuestion(s)}</h1> : undefined} />
    </>
  );
}
