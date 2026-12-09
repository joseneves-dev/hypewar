import type { Metadata } from 'next';

export const metadata: Metadata = { title: 'Terms', description: 'Hypewar is a beta on Solana devnet: test tokens with no cash value, not affiliated with Twitch.', alternates: { canonical: '/terms' } };

export { TermsPage as default } from '../../../src/screens/hypewar/Terms';
