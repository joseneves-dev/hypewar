/* Server only. The pages never call the API directly: they call this site's /api/hw/..., and its server forwards the
 * call with the shared secret API_PROXY_SECRET and the visitor's address (the API refuses calls without the secret, see
 * api/src/access.ts). Only what the pages need is forwarded: reads, the test-money request and a creator's own battle. Admin actions never. */

/** Where the server reaches the API (Docker dev: API_URL_INTERNAL=http://api:8787). */
export const API_TARGET = process.env.API_URL_INTERNAL || process.env.NEXT_PUBLIC_API_URL || 'http://localhost:8787';

/** Headers for the site's own server-side calls (link previews). */
export const serverHeaders = (): Record<string, string> =>
  process.env.API_PROXY_SECRET ? { 'x-hw-proxy': process.env.API_PROXY_SECRET } : {};

const READS = [
  /^battles$/, /^battles\/removed$/, /^battles\/[A-Za-z0-9-]+$/, /^markets\/\d+\/snapshots$/,
  /^stats$/, /^prices$/, /^twitch\/live$/, /^evidence\/\d+\/[A-Za-z0-9_-][A-Za-z0-9_.-]*$/,
];

export function allowed(method: string, path: string): boolean {
  if (method === 'GET' || method === 'HEAD') return READS.some((r) => r.test(path));
  return method === 'POST' && WRITES.some((r) => r.test(path));
}
/** The test-money request, and a creator's battle (quote, open, confirm — the creator signs it in their wallet). */
const WRITES = [/^faucet$/, /^create\/quote$/, /^create\/open$/, /^create\/\d+\/confirm$/];

/** Whether a proxy in front of this server sets the address headers: on Vercel (VERCEL=1, which overwrites any
 *  x-real-ip / x-forwarded-for the visitor sends) or when TRUST_PROXY=1 says so. Anywhere else (Docker, a bare
 *  `next start`) a visitor could write them and pick their own address for the API's per-address limits. */
export const proxyTrusted = () => Boolean(process.env.VERCEL) || process.env.TRUST_PROXY === '1';

/** The visitor's address as the trusted proxy reports it; '' when there is none (the API then uses this server's). */
export const visitorIp = (h: Headers, trusted = proxyTrusted()) =>
  trusted ? h.get('x-real-ip') || h.get('x-forwarded-for')?.split(',')[0]?.trim() || '' : '';

/** Query parameters the API reads, per path. The CDN keys its cache on the full URL, so a random `?x=…` would make every
 *  request a miss that reaches the API (see cacheFor): a request with anything else is redirected to the clean URL. */
const QUERY: Record<string, string[]> = { prices: ['addrs'], 'twitch/live': ['first', 'language'] };

/** The query string forwarded for `path`: only the parameters the API reads, first value each, in a fixed order. */
export function forwardedQuery(path: string, search: string): string {
  const keep = QUERY[path];
  if (!keep) return '';
  const params = new URLSearchParams(search);
  // Commas stay as they are: the pages send ?addrs=a,b,c, and the clean URL must be the one they already use.
  const q = keep.flatMap((k) => { const v = params.get(k); return v === null ? [] : [`${k}=${encodeURIComponent(v).replace(/%2C/gi, ',')}`]; }).join('&');
  return q ? `?${q}` : '';
}

const MAX_BODY = 4 * 1024;
const PASS_BACK = ['content-type', 'cache-control', 'retry-after', 'etag', 'last-modified'];

/**
 * Every read forwarded here is the same for every visitor, so Vercel's CDN may keep a successful answer briefly: 100
 * visitors polling then cost a handful of function calls a minute, not thousands (free-plan limits, and a script
 * looping on a read is answered from the cache). Proof files change rarely (a day's readings file grows by a line a
 * minute). Never for errors (a 429 is one visitor's) or the test-money request.
 */
export function cacheFor(method: string, path: string, status: number): string | null {
  if ((method !== 'GET' && method !== 'HEAD') || status !== 200) return null;
  return path.startsWith('evidence/')
    ? 'public, max-age=60, s-maxage=300, stale-while-revalidate=600'
    : 'public, max-age=0, s-maxage=10, stale-while-revalidate=30';
}

export async function forward(
  req: Request,
  parts: string[],
  opts: { target?: string; secret?: string; fetch?: typeof fetch; trustProxy?: boolean } = {},
): Promise<Response> {
  const path = parts.join('/');
  if (!allowed(req.method, path)) return Response.json({ error: 'not found' }, { status: 404 });
  const headers: Record<string, string> = { 'x-hw-client-ip': visitorIp(req.headers, opts.trustProxy) };
  const secret = opts.secret ?? process.env.API_PROXY_SECRET;
  if (secret) headers['x-hw-proxy'] = secret;
  let body: string | undefined;
  if (req.method === 'POST') {
    if (Number(req.headers.get('content-length') ?? 0) > MAX_BODY) return Response.json({ error: 'request too large' }, { status: 413 });
    body = await req.text();
    if (body.length > MAX_BODY) return Response.json({ error: 'request too large' }, { status: 413 });
    headers['content-type'] = 'application/json';
  }
  const incoming = new URL(req.url);
  const query = forwardedQuery(path, incoming.search);
  // A comma may reach us encoded (%2C) however the page sent it — the platform can normalise the URL. Redirecting
  // that to the comma form looped forever (the browser asks again, arrives as %2C again), so every multi-market
  // /prices call failed and the home page showed every card at 50/50 (tw-29). Treat both spellings as the clean URL.
  if (incoming.search.replace(/%2C/gi, ',') !== query) {
    // Not the clean URL (extra or repeated parameters): send the visitor there instead of past the cache to the API.
    return new Response(null, { status: 308, headers: { location: `${incoming.pathname}${query}`, 'cache-control': 'public, max-age=3600' } });
  }
  const url = `${opts.target ?? API_TARGET}/${parts.map(encodeURIComponent).join('/')}${query}`;
  // Reads answer in well under a second; a hung API must not keep a visitor (and a function) waiting the full minute.
  // The test-money request can take ~40 s (a Solana transfer), so it keeps the long wait.
  const wait = req.method === 'POST' ? 55_000 : 20_000;
  const r = await (opts.fetch ?? fetch)(url, { method: req.method, headers, body, cache: 'no-store', signal: AbortSignal.timeout(wait) })
    .catch(() => null);
  if (!r) return Response.json({ error: 'the server didn’t answer — try again in a moment' }, { status: 502 });
  const out = new Headers();
  for (const h of PASS_BACK) { const v = r.headers.get(h); if (v) out.set(h, v); }
  const cache = cacheFor(req.method, path, r.status);
  if (cache) out.set('cache-control', cache);
  return new Response(req.method === 'HEAD' ? null : r.body, { status: r.status, headers: out });
}
