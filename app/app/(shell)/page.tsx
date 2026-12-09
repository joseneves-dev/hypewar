import type { Metadata } from 'next';
import { Battles } from '../../src/screens/hypewar/Battles';
import { jsonLdHtml, siteJsonLd } from '../../src/hypewar/seo';

export const metadata: Metadata = {
  title: { absolute: 'Hypewar — creator battles: who will outhype who?' },
  alternates: { canonical: '/' },
};

/* Hypewar home: the battles arena. */
export default function Home() {
  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLdHtml(siteJsonLd()) }} />
      <Battles />
    </>
  );
}
