import type { Metadata } from 'next';
import { BattleDetail } from '../../../../src/screens/hypewar/BattleDetail';
import { marketById } from '../../../../src/hypewar/mock';

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }): Promise<Metadata> {
  const { id } = await params;
  const m = marketById(id);
  return m ? { title: m.title, description: m.question } : { title: 'Battle' };
}

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <BattleDetail id={id} />;
}
