import type { MetadataRoute } from 'next';
import { SITE_URL } from '../src/hypewar/seo';

/** robots.txt: everything public is crawlable except raw evidence files. /api/hw stays open: search engines that run
 *  the page's JavaScript need it to draw the live battle. Private or preview pages (My picks, /create, /verify) say
 *  noindex in their own metadata, which crawlers can only read if they may fetch them. */
export default function robots(): MetadataRoute.Robots {
  return {
    rules: [{ userAgent: '*', allow: '/', disallow: ['/evidence/'] }],
    sitemap: `${SITE_URL}/sitemap.xml`,
  };
}
