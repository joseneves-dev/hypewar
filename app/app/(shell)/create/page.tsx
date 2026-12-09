import type { Metadata } from 'next';

export const metadata: Metadata = { title: 'Start a battle (preview)', robots: { index: false, follow: false } };

export { CreateBattle as default } from '../../../src/screens/hypewar/CreateBattle';
