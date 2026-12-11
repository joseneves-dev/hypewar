import type { Metadata } from 'next';

export const metadata: Metadata = { title: 'Start a battle', description: 'Open a battle between creators: set the opening odds and back the pool with free test tokens, no real money.' };

export { CreateBattle as default } from '../../../src/screens/hypewar/CreateBattle';
