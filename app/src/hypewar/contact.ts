/** How anyone (streamers included, e.g. to remove a battle) reaches Hypewar. */
export const CONTACT_EMAIL = 'hello@hypewar.fun';
export const X_HANDLE = 'hypewarfun';
export const X_URL = `https://x.com/${X_HANDLE}`;

/** mailto: link to Hypewar, optionally with a subject and body filled in. */
export function mailto(subject?: string, body?: string): string {
  const q = [subject && `subject=${encodeURIComponent(subject)}`, body && `body=${encodeURIComponent(body)}`].filter(Boolean).join('&');
  return `mailto:${CONTACT_EMAIL}${q ? `?${q}` : ''}`;
}
