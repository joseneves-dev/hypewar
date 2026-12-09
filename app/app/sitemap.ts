import type { MetadataRoute } from 'next';
import { fetchBattleList } from '../src/hypewar/battleSummary';
import { SITE_URL } from '../src/hypewar/seo';

// Rebuilt with the battle list (cached 60 s, battleSummary.ts): new battles show up without a deploy.

/** sitemap.xml: the public pages and every battle on the site (hidden battles aren't in the API's list). */
export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const now = new Date();
  const pages: MetadataRoute.Sitemap = [
    { url: `${SITE_URL}/`, lastModified: now, changeFrequency: 'hourly', priority: 1 },
    { url: `${SITE_URL}/stats`, lastModified: now, changeFrequency: 'daily', priority: 0.5 },
    { url: `${SITE_URL}/terms`, changeFrequency: 'monthly', priority: 0.2 },
    { url: `${SITE_URL}/contact`, changeFrequency: 'monthly', priority: 0.2 },
  ];
  const battles = (await fetchBattleList()) ?? [];
  return [
    ...pages,
    ...battles.map((b) => {
      const open = b.status !== 'resolved';
      const end = new Date(b.end_ts);
      return {
        url: `${SITE_URL}/battles/tw-${b.id}`,
        // A settled battle stops changing once it's settled; a running one changes all the time.
        lastModified: open || Number.isNaN(end.getTime()) ? now : end,
        changeFrequency: open ? ('hourly' as const) : ('monthly' as const),
        priority: open ? 0.8 : 0.6,
      };
    }),
  ];
}
