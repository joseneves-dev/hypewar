/* Server only. The pages never call the API directly: they call this site's /api/hw/..., and its server forwards the
 * call with the shared secret API_PROXY_SECRET and the visitor's address (the API refuses calls without the secret, see
 * api/src/access.ts). Only what the pages need is forwarded: reads, and the test-money request. Admin actions never. */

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
  return method === 'POST' && path === 'faucet';
}

/** The visitor's address as Vercel reports it (Vercel overwrites any x-forwarded-for the visitor sends). */
export const visitorIp = (h: Headers) => h.get('x-real-ip') || h.get('x-forwarded-for')?.split(',')[0]?.trim() || '';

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
  opts: { target?: string; secret?: string; fetch?: typeof fetch } = {},
): Promise<Response> {
  const path = parts.join('/');
  if (!allowed(req.method, path)) return Response.json({ error: 'not found' }, { status: 404 });
  const headers: Record<string, string> = { 'x-hw-client-ip': visitorIp(req.headers) };
  const secret = opts.secret ?? process.env.API_PROXY_SECRET;
  if (secret) headers['x-hw-proxy'] = secret;
  let body: string | undefined;
  if (req.method === 'POST') {
    if (Number(req.headers.get('content-length') ?? 0) > MAX_BODY) return Response.json({ error: 'request too large' }, { status: 413 });
    body = await req.text();
    if (body.length > MAX_BODY) return Response.json({ error: 'request too large' }, { status: 413 });
    headers['content-type'] = 'application/json';
  }
  const url = `${opts.target ?? API_TARGET}/${parts.map(encodeURIComponent).join('/')}${new URL(req.url).search}`;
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
