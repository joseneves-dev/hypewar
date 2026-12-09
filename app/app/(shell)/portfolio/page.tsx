import type { Metadata } from 'next';

export const metadata: Metadata = { title: 'My picks', robots: { index: false, follow: true } };

export { Portfolio as default } from '../../../src/screens/hypewar/Portfolio';
