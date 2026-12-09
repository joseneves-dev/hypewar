import type { Metadata } from 'next';

export const metadata: Metadata = { title: 'Contact', description: 'Questions, bugs, or a battle you want removed: how to reach Hypewar.', alternates: { canonical: '/contact' } };

export { ContactPage as default } from '../../../src/screens/hypewar/Contact';
