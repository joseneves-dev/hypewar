/* Share links: X (Twitter) intent with the battle URL — the battle's Open Graph image does the rest. */
const SITE = 'https://www.hypewar.fun';
export const battleUrl = (id: string) => `${SITE}/battles/${id}`;
export const xShareUrl = (text: string, url: string) =>
  `https://x.com/intent/post?text=${encodeURIComponent(text)}&url=${encodeURIComponent(url)}&via=hypewarfun`;
