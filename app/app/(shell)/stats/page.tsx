import type { Metadata } from 'next';

export const metadata: Metadata = {
  title: 'Stats',
  description: 'Hypewar in numbers: creator battles run, picks made and results settled from public evidence.',
  alternates: { canonical: '/stats' },
};

export { StatsPage as default } from '../../../src/screens/hypewar/Stats';
