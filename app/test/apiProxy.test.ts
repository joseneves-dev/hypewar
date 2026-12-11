import { test } from 'node:test';
import assert from 'node:assert/strict';
import { allowed, forward, visitorIp } from '../src/hypewar/apiProxy';

const SECRET = 's'.repeat(40);
type Seen = { url: string; init: RequestInit };
const fakeApi = (res: () => Response) => {
  const seen: Seen[] = [];
  const f = (async (url: string, init: RequestInit) => { seen.push({ url, init }); return res(); }) as unknown as typeof fetch;
  return { seen, f };
};
const call = (path: string, init: RequestInit & { headers?: Record<string, string> } = {}) =>
  new Request(`https://www.hypewar.fun/api/hw/${path}`, init);
const parts = (path: string) => path.split('?')[0].split('/');

test('forwards only what the pages need', () => {
  for (const p of ['battles', 'battles/removed', 'battles/26', 'battles/Dm2rKKBn1111111111111111111111111', 'markets/26/snapshots',
    'stats', 'prices', 'twitch/live', 'evidence/2/1796420710591.json', 'evidence/26/readings-2026-12-08.txt']) {
    assert.ok(allowed('GET', p), p);
  }
  assert.ok(allowed('POST', 'faucet'));
  for (const p of ['create/quote', 'create/open', 'create/26/confirm']) assert.ok(allowed('POST', p), p);
  // admin actions, unknown paths, other methods, file names that could climb out of the folder
  for (const [m, p] of [['POST', 'battles'], ['POST', 'battles/26/hide'], ['POST', 'battles/26/outcome'], ['POST', 'groups'],
    ['POST', 'groups/x/winner'], ['GET', 'faucet'], ['GET', ''], ['GET', 'health'], ['DELETE', 'battles/26'], ['PUT', 'faucet'],
    ['GET', 'evidence/2/..'], ['GET', 'evidence/2/.env'], ['GET', 'evidence/x/1.json'], ['GET', 'markets/26/snapshots/x'], ['GET', 'battles/26/hide'], ['GET', 'create/quote'], ['POST', 'create/x/confirm'], ['POST', 'create/26/confirm/x'], ['POST', 'create']]) {
    assert.equal(allowed(m, p), false, `${m} ${p}`);
  }
});

test('a read goes to the API with the secret and the visitor address; the answer comes back as is', async () => {
  const api = fakeApi(() => new Response('{"a":1}', { status: 200, headers: { 'content-type': 'application/json', 'cache-control': 'max-age=20', 'set-cookie': 'x=1' } }));
  const r = await forward(call('prices?addrs=a,b', { headers: { 'x-real-ip': '203.0.113.7', 'x-hw-proxy': 'visitor-made-this-up' } }),
    parts('prices'), { target: 'https://api.example', secret: SECRET, fetch: api.f, trustProxy: true });
  assert.equal(r.status, 200);
  assert.equal(await r.text(), '{"a":1}');
  // the same for every visitor: Vercel's CDN may keep it a few seconds
  assert.equal(r.headers.get('cache-control'), 'public, max-age=0, s-maxage=10, stale-while-revalidate=30');
  assert.equal(r.headers.get('set-cookie'), null);
  assert.equal(api.seen[0].url, 'https://api.example/prices?addrs=a,b');
  const h = api.seen[0].init.headers as Record<string, string>;
  assert.equal(h['x-hw-proxy'], SECRET); // the site's secret, not what the visitor sent
  assert.equal(h['x-hw-client-ip'], '203.0.113.7');
});

test('the API never sees a refused path, and its errors pass through', async () => {
  const api = fakeApi(() => new Response('{"error":"too many requests — slow down"}', { status: 429, headers: { 'retry-after': '12' } }));
  const refused = await forward(call('battles/26/outcome', { method: 'POST', body: '{}' }), parts('battles/26/outcome'), { fetch: api.f, secret: SECRET });
  assert.equal(refused.status, 404);
  assert.equal(api.seen.length, 0);
  const slow = await forward(call('battles'), parts('battles'), { fetch: api.f, secret: SECRET });
  assert.equal(slow.status, 429);
  assert.equal(slow.headers.get('retry-after'), '12');
});

test('test-money request: body forwarded, oversized refused before reaching the API', async () => {
  const api = fakeApi(() => Response.json({ ok: true }));
  const ok = await forward(call('faucet', { method: 'POST', body: '{"wallet":"abc"}', headers: { 'content-type': 'text/plain' } }), ['faucet'], { fetch: api.f, secret: SECRET });
  assert.equal(ok.status, 200);
  assert.equal(api.seen[0].init.body, '{"wallet":"abc"}');
  assert.equal((api.seen[0].init.headers as Record<string, string>)['content-type'], 'application/json');
  const big = await forward(call('faucet', { method: 'POST', body: 'x'.repeat(5000) }), ['faucet'], { fetch: api.f, secret: SECRET });
  assert.equal(big.status, 413);
  assert.equal(api.seen.length, 1);
});

test('API down: a plain 502, no crash', async () => {
  const down = (async () => { throw new Error('ECONNREFUSED'); }) as unknown as typeof fetch;
  const r = await forward(call('battles'), ['battles'], { fetch: down, secret: SECRET });
  assert.equal(r.status, 502);
  assert.match((await r.json()).error, /try again/);
});

test('no secret configured (local dev): forwards without one', async () => {
  const api = fakeApi(() => Response.json([]));
  await forward(call('battles'), ['battles'], { fetch: api.f, secret: '' });
  assert.equal((api.seen[0].init.headers as Record<string, string>)['x-hw-proxy'], undefined);
});

test('visitor address: Vercel x-real-ip first, else the first x-forwarded-for hop', () => {
  assert.equal(visitorIp(new Headers({ 'x-real-ip': '1.1.1.1', 'x-forwarded-for': '2.2.2.2' }), true), '1.1.1.1');
  assert.equal(visitorIp(new Headers({ 'x-forwarded-for': '2.2.2.2, 10.0.0.1' }), true), '2.2.2.2');
  assert.equal(visitorIp(new Headers(), true), '');
});

test('visitor address: without a trusted proxy (not on Vercel, no TRUST_PROXY=1) the headers are ignored', async () => {
  assert.equal(visitorIp(new Headers({ 'x-real-ip': '1.1.1.1', 'x-forwarded-for': '2.2.2.2' }), false), '');
  const api = fakeApi(() => Response.json([]));
  await forward(call('battles', { headers: { 'x-real-ip': '6.6.6.6' } }), ['battles'], { fetch: api.f, secret: SECRET, trustProxy: false });
  assert.equal((api.seen[0].init.headers as Record<string, string>)['x-hw-client-ip'], '');
});

test('cache: successful reads only — proof files longer, errors and the test-money request never', async () => {
  const { cacheFor } = await import('../src/hypewar/apiProxy');
  assert.match(cacheFor('GET', 'battles', 200) ?? '', /s-maxage=10/);
  assert.match(cacheFor('HEAD', 'stats', 200) ?? '', /s-maxage=10/);
  assert.match(cacheFor('GET', 'evidence/2/1796420710591.json', 200) ?? '', /s-maxage=300/);
  assert.equal(cacheFor('GET', 'battles', 429), null); // one visitor's rate limit must not be served to everyone
  assert.equal(cacheFor('GET', 'battles/999', 404), null);
  assert.equal(cacheFor('GET', 'battles', 502), null);
  assert.equal(cacheFor('POST', 'faucet', 200), null);
  // an error from the API carries no cache header through the forwarder
  const api = fakeApi(() => new Response('{"error":"x"}', { status: 503 }));
  const r = await forward(call('stats'), ['stats'], { fetch: api.f, secret: SECRET });
  assert.equal(r.status, 503);
  assert.equal(r.headers.get('cache-control'), null);
});


test('cache bypass: extra query parameters are redirected to the clean URL, never sent to the API', async () => {
  const { forwardedQuery } = await import('../src/hypewar/apiProxy');
  assert.equal(forwardedQuery('prices', '?addrs=a,b&x=1'), '?addrs=a,b');
  assert.equal(forwardedQuery('twitch/live', '?language=en&first=5&cb=9'), '?first=5&language=en');
  assert.equal(forwardedQuery('battles', '?x=1'), '');
  const api = fakeApi(() => Response.json([]));
  for (const [path, to] of [['battles?x=123', '/api/hw/battles'], ['prices?addrs=a,b&r=7', '/api/hw/prices?addrs=a,b'], ['prices?addrs=a%2Cb&r=7', '/api/hw/prices?addrs=a,b']]) {
    const r = await forward(call(path), parts(path), { fetch: api.f, secret: SECRET });
    assert.equal(r.status, 308, path);
    assert.equal(r.headers.get('location'), to, path);
  }
  assert.equal(api.seen.length, 0);
  await forward(call('prices?addrs=a,b'), parts('prices'), { fetch: api.f, secret: SECRET });
  assert.equal(api.seen.length, 1); // the clean URL goes through
  // Commas that arrive encoded are the same clean URL: forwarded, not redirected (a redirect there loops forever).
  const enc = await forward(call('prices?addrs=a%2Cb'), parts('prices'), { fetch: api.f, secret: SECRET });
  assert.equal(enc.status, 200);
  assert.equal(api.seen.length, 2);
  assert.ok(api.seen[1].url.endsWith('/prices?addrs=a,b'), api.seen[1].url);
});
