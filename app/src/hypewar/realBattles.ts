'use client';
/*
 * Real Twitch battles from the API (GET /battles, /battles/:id) mapped onto the
 * UI's Market shape, so the existing cards, arena and bet slip render them.
 * Over/under markets (kind over_under) have one channel and a line (rule.threshold).
 * Ids are "tw-<db id>". Live price comes from the chain (useChainMarket).
 */
import { useEffect, useMemo, useState } from 'react';
import { dayTime } from './format';
import { API_URL } from './config';
import type { Creator, Market, MarketStatus, MetricPoint } from './types';
import { startPoll } from './poll';
import { fetchStats } from './useChainStats';
import { useNow } from './useNow';

interface ApiSide { login: string; id: string; displayName: string; image: string }
/** raw_path / sha256 / memo_sig only on memo-anchored readings (the API slims the rest; all are at /markets/:id/snapshots). */
interface ApiSnapshot { side: 'a' | 'b'; value: string; taken_at: string; raw_path?: string; sha256?: string; memo_sig?: string | null }
export interface ApiBattle {
  id: string; market_pda: string; title: string; metric: 'peak_viewers' | 'follower_gain' | 'goes_live';
  kind?: string; rule?: { threshold?: number; group_pda?: string; leg?: number; legs?: string[]; names?: string[] } | null;
  side_a: ApiSide; side_b: ApiSide | null; start_ts: string; end_ts: string; status: string;
  outcome: 'yes' | 'no' | null; dispute_until: string | null; end_memo_sig: string | null; resolve_sig: string | null;
  override_reason: string | null; picks_closed_at?: string | null; picks_closed_p?: number | null; house_repriced_at?: string | null; house_repriced_p?: number | null; latest?: { a?: string; b?: string } | null; snapshots?: ApiSnapshot[];
  score?: Partial<Record<'a' | 'b', { max: number | string; first: number | string; last: number | string }>> | null;
  model?: { p: number; lead: number; tLeftSec: number } | null;
  live_since?: string | number | null; // go-live list view: first stream start ≤ deadline (unix s)
  creator?: string | null; creator_liquidity?: number | null; opening_p?: number | null; suggested_p?: number | null;
}

const COLORS = ['var(--ax-viz-violet)', 'var(--ax-viz-cyan)'];
const creator = (s: ApiSide, i: number): Creator => ({ handle: s.login, displayName: s.displayName, platform: 'twitch', verified: false, followers: 0, color: COLORS[i], image: s.image });

/** `now` and `utc` pin the clock and the time zone: the home page's server-rendered list and the browser's first render
 *  of it must produce the same text (see initialBattles). */
export function toMarket(b: ApiBattle, { now = Date.now(), utc = false }: { now?: number; utc?: boolean } = {}): Market {
  const end = new Date(b.end_ts).getTime();
  const status: MarketStatus = b.status === 'resolved' ? 'settled' : b.status === 'review' ? 'review' : b.status === 'proposed' ? 'disputing' : now < new Date(b.start_ts).getTime() ? 'upcoming' : now < end ? 'live' : 'disputing';
  const snaps = b.snapshots ?? [];
  const line = b.kind === 'over_under' && typeof b.rule?.threshold === 'number' ? b.rule.threshold : undefined;
  const goLive = b.kind === 'go_live';
  const grp = b.kind === 'group_leg' && b.rule?.group_pda ? { pda: b.rule.group_pda, leg: b.rule.leg ?? 0, logins: b.rule.legs ?? [], names: b.rule.names ?? [] } : undefined;
  const ou = line !== undefined || !b.side_b;
  const byTime = new Map<string, MetricPoint>();
  for (const s of snaps) {
    const p: MetricPoint = byTime.get(s.taken_at) ?? (ou ? { t: new Date(s.taken_at).getTime(), a: 0 } : { t: new Date(s.taken_at).getTime(), a: 0, b: 0 });
    if (s.side === 'a') p.a = Number(s.value); else p.b = Number(s.value);
    byTime.set(s.taken_at, p);
  }
  let series = [...byTime.values()].sort((x, y) => x.t - y.t);
  // Go-live readings are stream start times (0 = offline): keep the start, chart a 0/1 live flag.
  // First stream start at or before the deadline (a stream after it doesn't count — settlement says NO).
  const starts = series.map((p) => p.a * 1000).filter((t) => t > 0 && t <= end);
  const liveSince = !goLive ? undefined : starts.length ? Math.min(...starts) : b.live_since ? Number(b.live_since) * 1000 : undefined;
  if (goLive) series = series.map((p) => ({ t: p.t, a: p.a > 0 ? 1 : 0 }));
  // Follower gain (battles and over/under): chart followers gained since the start, not totals.
  if (b.metric === 'follower_gain' && series.length) { const a0 = series[0].a, b0 = series[0].b; series = series.map((p) => (p.b !== undefined && b0 !== undefined ? { ...p, a: p.a - a0, b: p.b - b0 } : { ...p, a: p.a - a0 })); }
  if (!series.length && (b.score || b.latest)) {
    // List view (no snapshots): one point with the real score. Peak markets → the peak so far (not the latest
    // reading, which is 0 once a channel goes offline); follower over/under → followers gained (the line is a gain).
    // Timestamped inside the scoring window so scoreOf() keeps it after the end.
    const t = Math.min(now, end);
    const val = (s: 'a' | 'b') => {
      const sc = b.score?.[s];
      if (goLive) return b.live_since ? 1 : 0;
      if (sc && b.metric === 'peak_viewers') return Number(sc.max);
      if (sc) return Number(sc.last) - Number(sc.first); // follower gain: gained since the start
      return Number(b.latest?.[s] ?? 0);
    };
    series = [ou ? { t, a: val('a') } : { t, a: val('a'), b: val('b') }];
  }
  const memos = snaps.filter((s) => s.memo_sig && s.side === 'a');
  // The end reading counts up to 3 min after the end (api outcome.ts endReadingLate), so the score must too.
  const endSnap = b.end_memo_sig ? memos.find((s) => s.memo_sig === b.end_memo_sig) : undefined;
  const endReadingAt = endSnap && new Date(endSnap.taken_at).getTime() <= end + 180_000 ? new Date(endSnap.taken_at).getTime() : undefined;
  const metric = goLive ? 'Goes live' : b.metric === 'peak_viewers' ? 'Peak live viewers' : 'Followers gained';
  const at = dayTime(end, utc);
  const lineTxt = (line ?? 0).toLocaleString('en-US');
  return {
    id: `tw-${b.id}`,
    kind: grp ? 'group_leg' : goLive ? 'go_live' : ou ? 'over_under' : 'live_battle',
    group: grp,
    liveSince,
    title: b.title,
    question: grp
      ? `Will ${b.side_a.displayName} hit the highest peak live viewers of ${(grp.names.length ? grp.names : grp.logins).filter((_, i) => i !== grp.leg).join(', ').replace(/, ([^,]*)$/, ' and $1')} before ${at}?`
      : goLive
      ? `Will ${b.side_a.displayName} go live on Twitch before ${at}?`
      : ou
      ? b.metric === 'peak_viewers'
        ? `Will ${b.side_a.displayName} peak above ${lineTxt} live viewers on Twitch before ${at}?`
        : `Will ${b.side_a.displayName} gain more than ${lineTxt} Twitch followers before ${at}?`
      : b.metric === 'peak_viewers'
        ? `Who hits the higher peak live viewers on Twitch before ${at}?`
        : `Who gains more Twitch followers before ${at}?`,
    platform: 'twitch',
    metric,
    metricUnit: goLive ? 'live' : b.metric === 'peak_viewers' ? 'viewers' : 'followers',
    a: creator(b.side_a, 0),
    b: b.side_b && !ou ? creator(b.side_b, 1) : undefined,
    threshold: line,
    startTs: new Date(b.start_ts).getTime(),
    endTs: end,
    endReadingAt,
    status,
    // Picks closed early: the pool is empty, so show Hypewar's live estimate (else the on-chain price replaces 0.5).
    priceA: b.picks_closed_at && typeof b.picks_closed_p === 'number' ? (typeof b.model?.p === 'number' ? b.model.p : b.picks_closed_p) : typeof b.opening_p === 'number' ? b.opening_p : 0.5,
    picksClosed: b.picks_closed_at && typeof b.picks_closed_p === 'number' ? { at: new Date(b.picks_closed_at).getTime(), p: b.picks_closed_p } : undefined,
    houseRepriced: b.house_repriced_at && typeof b.house_repriced_p === 'number' ? { at: new Date(b.house_repriced_at).getTime(), p: b.house_repriced_p } : undefined,
    volume: 0,
    traders: 0,
    liquidity: 0,
    series,
    trades: [],
    affiliated: false,
    real: true,
    model: b.model ?? null,
    winner: b.status === 'resolved' || b.status === 'proposed' ? (b.outcome === 'yes' ? 'a' : b.outcome === 'no' ? 'b' : undefined) : undefined,
    payoutAt: b.status === 'proposed' && b.dispute_until ? new Date(b.dispute_until).getTime() : undefined,
    marketPda: b.market_pda,
    creator: b.creator ? { wallet: b.creator, pool: Number(b.creator_liquidity ?? 0), openingP: b.opening_p ?? null, suggestedP: b.suggested_p ?? null } : undefined,
    evidence: [
      ...memos.filter((s, i, all) => new Date(s.taken_at).getTime() < end || !all.slice(i + 1).some((x) => new Date(x.taken_at).getTime() >= end)).map((s) => ({ label: new Date(s.taken_at).getTime() >= end ? 'End snapshot' : new Date(s.taken_at).getTime() - new Date(b.start_ts).getTime() < 5 * 60_000 ? 'Start snapshot' : 'End snapshot (line crossed)', sha256: `${(s.sha256 ?? "").slice(0, 6)}…${(s.sha256 ?? "").slice(-4)}`, memoSig: s.memo_sig ?? undefined, t: new Date(s.taken_at).getTime(), file: s.raw_path /* /evidence/..., served by this site (next.config rewrites) */ })),
      ...(b.resolve_sig ? [{ label: `Resolved ${b.outcome?.toUpperCase()} on-chain`, sha256: '—', memoSig: b.resolve_sig, t: now }] : []),
    ],
  };
}

/**
 * A battle's status by the clock: toMarket works out upcoming / live / ended from the time of the fetch, and the next
 * fetch can be 30 s away. A status the API decided (settled, review, result proposed) is left alone.
 */
export function onClock(m: Market, now: number): Market {
  if (m.status !== 'upcoming' && m.status !== 'live') return m;
  const status = now < m.startTs ? 'upcoming' : now < m.endTs ? 'live' : 'disputing';
  return status === m.status ? m : { ...m, status };
}

/** How many starts and ends have passed: changes only when some battle's clock status does, so lists re-map then. */
const boundaries = (list: Market[], now: number) => list.reduce((n, m) => n + Number(now >= m.startTs) + Number(now >= m.endTs), 0);

/** Battles read by the server for the first HTML (home page): the API rows and the time they were mapped at. */
export interface InitialBattles { rows: ApiBattle[]; at: number }

/** The server-read list as markets, the same on the server and in the browser's first render (same clock, times in UTC);
 *  the browser's first poll replaces it at once (local times, live pots). Not "loaded" without rows: the page then
 *  says "Loading…" as before rather than "no battles". */
export function initialBattles(initial?: InitialBattles | null): Market[] & { loaded?: boolean; failed?: boolean } {
  if (!initial?.rows.length) return [];
  return Object.assign(initial.rows.map((b) => toMarket(b, { now: initial.at, utc: true })), { loaded: true });
}

let cache: Market[] = [];
/** ms = null hooks retry this often until one read succeeds. */
const RETRY_MS = 30_000;
/** Extra reads of a settled battle whose pot or resolve link is still missing (≈ 5 min at 15 s). */
const SETTLED_READS = 20;
/** Any real battle by id (from the last API fetch). */
export const findMarket = (id: string): Market | undefined => cache.find((m) => m.id === id);

/** Pot and fans per battle, counted from Solana by GET /stats (one shared fetch, see fetchStats). */
function chainFlows() {
  const f = fetchStats().then((j) => Object.fromEntries((j?.markets ?? []).map((x) => [`tw-${x.id}`, { volume: x.volume, wallets: x.wallets }])));
  // Never hold up the battle list: no numbers after 1.5 s → show the battles now, pots on the next refresh.
  return Promise.race([f, new Promise<Record<string, { volume: number; wallets: number }>>((r) => setTimeout(() => r({}), 1500))]);
}
const withFlows = (m: Market, f: Record<string, { volume: number; wallets: number }>): Market =>
  f[m.id] ? { ...m, volume: f[m.id].volume, traders: f[m.id].wallets, picksKnown: true } : Object.keys(f).length ? { ...m, picksKnown: true } : m;

/** GET /battles, shared for 5 s (the arena and a group's standings can ask at the same moment). */
let listReq: { at: number; p: Promise<ApiBattle[]> } | null = null;
function battleList(): Promise<ApiBattle[]> {
  if (!listReq || Date.now() - listReq.at > 5_000) {
    const p = fetch(`${API_URL}/battles`, { cache: 'no-store' }).then((r) => {
      if (!r.ok) throw new Error(`API ${r.status}`);
      return r.json() as Promise<ApiBattle[]>;
    });
    const mine = (listReq = { at: Date.now(), p });
    p.catch(() => { if (listReq === mine) listReq = null; });
  }
  return listReq.p;
}

export async function fetchRealBattles(): Promise<Market[]> {
  const rows = await battleList();
  const f = await chainFlows();
  const list = rows.map((b) => withFlows(toMarket(b), f));
  cache = [...list, ...cache.filter((m) => !list.some((x) => x.id === m.id))];
  return list;
}

interface ApiRemoved {
  id: string; market_pda: string; kind: string; metric: ApiBattle['metric']; two_sided: boolean; start_ts: string; end_ts: string;
  status: string; outcome: 'yes' | 'no' | null; resolve_sig: string | null;
}
/** Battles taken off the site, for My bets only (never listed): no names, but a ticket bought before stays visible and claimable. */
export async function fetchRemovedBattles(): Promise<Market[]> {
  const r = await fetch(`${API_URL}/battles/removed`, { cache: 'no-store' }).catch(() => null);
  if (!r?.ok) return [];
  const rows = (await r.json()) as ApiRemoved[];
  const side = (name: string): ApiSide => ({ login: '', id: '', displayName: name, image: '' });
  const list = rows.map((x) => ({
    ...toMarket({
      ...x, title: 'Removed battle', kind: x.two_sided ? 'live_battle' : 'over_under', rule: null,
      side_a: side(x.two_sided ? 'Side A' : 'Removed battle'), side_b: x.two_sided ? side('Side B') : null,
      dispute_until: null, end_memo_sig: null, override_reason: null,
    }),
    question: 'This battle was taken off the site. Your ticket still counts and can be claimed once it settles.',
    removed: true,
  }));
  cache = [...cache.filter((m) => !list.some((x) => x.id === m.id)), ...list];
  return list;
}

/** One battle, with `complete` = its pot/fans (from /stats) and resolve link are in, so a settled battle has nothing left to update. */
async function fetchRealBattle(id: string): Promise<{ m: Market; complete: boolean } | null> {
  const r = await fetch(`${API_URL}/battles/${id.replace(/^tw-/, '')}`, { cache: 'no-store' });
  if (r.status === 404) return null;
  if (!r.ok) throw new Error(`API ${r.status}`); // a blip (429/502) keeps the last market on screen
  const b = (await r.json()) as ApiBattle;
  const f = await chainFlows();
  const m = withFlows(toMarket(b), f);
  cache = [m, ...cache.filter((x) => x.id !== m.id)];
  return { m, complete: Boolean(f[m.id]) && Boolean(b.resolve_sig) };
}

/** Real battles list, refreshed every `ms` while the tab is visible (null = until one read works). A failed read keeps the
 *  last list on screen and sets `failed` (until the next read works): with nothing loaded yet, the page says the server
 *  can't be reached instead of "no battles". */
export function useRealBattles(ms: number | null = 30_000, initial?: InitialBattles | null): Market[] & { loaded?: boolean; failed?: boolean } {
  const [list, setList] = useState<Market[] & { loaded?: boolean; failed?: boolean }>(() => initialBattles(initial));
  useEffect(() => {
    let alive = true;
    const stop = startPoll((stopPoll) => {
      fetchRealBattles().then((l) => { if (!alive) return; setList(Object.assign(l, { loaded: true, failed: false })); if (ms === null) stopPoll(); })
        .catch(() => alive && setList((p) => Object.assign([...p], { loaded: true, failed: true })));
    }, ms ?? RETRY_MS);
    return () => { alive = false; stop(); };
  }, [ms]);
  const now = useNow(5_000);
  const tick = now === null ? -1 : boundaries(list, now);
  return useMemo(() => (now === null ? list : Object.assign(list.map((m) => onClock(m, now)), { loaded: list.loaded, failed: list.failed })),
    [list, tick]); // eslint-disable-line react-hooks/exhaustive-deps
}

/** One real battle with its snapshot series, refreshed every `ms` while the tab is visible, until settled with its
 *  pot and resolve link in (or SETTLED_READS more reads: /stats warms up after an API restart, group resolve links fill in later). */
export function useRealBattle(id: string, ms = 20_000): { market: Market | null; loading: boolean; unreachable: boolean } {
  const [market, setMarket] = useState<Market | null>(null);
  const [loading, setLoading] = useState(true);
  // The API couldn't be read (a blip, not a 404): keep polling and say so, rather than "doesn't exist".
  const [unreachable, setUnreachable] = useState(false);
  useEffect(() => {
    if (!id) { setLoading(false); return; }
    let alive = true;
    let settledReads = 0;
    const stop = startPoll((stopPoll) => {
      fetchRealBattle(id).then((r) => {
        if (!alive) return;
        setMarket(r?.m ?? null);
        setLoading(false);
        setUnreachable(false);
        if (!r) return stopPoll(); // gone
        if (r.m.status === 'settled' && (r.complete || ++settledReads >= SETTLED_READS)) stopPoll(); // final
      }).catch(() => alive && setUnreachable(true));
    }, ms);
    return () => { alive = false; stop(); };
  }, [id, ms]);
  const now = useNow(5_000);
  const tick = now === null || !market ? -1 : boundaries([market], now);
  const shown = useMemo(() => (market && now !== null ? onClock(market, now) : market), [market, tick]); // eslint-disable-line react-hooks/exhaustive-deps
  return { market: shown, loading, unreachable };
}
