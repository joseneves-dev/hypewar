import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { BattleDetail } from '../../../../src/screens/hypewar/BattleDetail';
import { marketById } from '../../../../src/hypewar/mock';

/** Real Twitch battles are "tw-<number>"; anything else must be a known demo battle. */
const isRealId = (id: string) => /^tw-\d+$/.test(id);

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }): Promise<Metadata> {
  const { id } = await params;
  const m = marketById(id);
  if (m) return { title: m.title, description: m.question };
  return isRealId(id) ? { title: 'Live Twitch battle', description: 'A real streamer battle settled on Solana from official Twitch data.' } : { title: 'Battle not found' };
}

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!isRealId(id) && !marketById(id)) notFound();
  return <BattleDetail id={id} />;
}
