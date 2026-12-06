import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { BattleDetail } from '../../../../src/screens/hypewar/BattleDetail';
import { getBattleSummary } from '../../../../src/hypewar/battleSummary';

/** Real Twitch battles are "tw-<number>". */
const isRealId = (id: string) => /^tw-\d+$/.test(id);

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }): Promise<Metadata> {
  const { id } = await params;
  if (!isRealId(id)) return { title: 'Battle not found' };
  const s = await getBattleSummary(id);
  const title = s ? s.title : 'Live Twitch battle';
  const description = s
    ? `${s.question} Pick a side.`
    : 'A real Twitch streamer battle on Hypewar.';
  return {
    title,
    description,
    openGraph: { title: `${title} · Hypewar`, description, url: `/battles/${id}`, type: 'website' },
    twitter: { card: 'summary_large_image', title: `${title} · Hypewar`, description },
  };
}

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!isRealId(id)) notFound();
  return <BattleDetail id={id} />;
}
