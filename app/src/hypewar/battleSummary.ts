/* Server-side battle summary for link previews, search metadata, the sitemap and the server-rendered battle text.
 * Uses the light /battles list. */
import { cache } from 'react';
import { API_TARGET as API, serverHeaders } from './apiProxy';

export interface Side { login: string; displayName: string; image?: string }
export interface ListBattle {
  id: string; title: string; metric: string; kind: string; side_a: Side; side_b: Side | null;
  rule: { threshold?: number } | null; start_ts: string; end_ts: string; status: string; outcome: 'yes' | 'no' | null;
  latest?: { a?: number | string; b?: number | string } | null;
  score?: Record<'a' | 'b', { max: number | string; first: number | string; last: number | string }> | null;
}
export interface BattleSummary {
  id: string; title: string; question: string; a: Side; b: Side | null; line?: number; peak: boolean;
  goLive: boolean; liveNow: boolean; groupOf?: number;
  scoreA: number | null; scoreB: number | null; unit: string; state: 'live' | 'upcoming' | 'settling' | 'settled'; winner: string | null; startsAt: Date; endsAt: Date;
  /** Group battles: every creator in the group (this one included). */
  names: string[];
  /** The side that won ('a' = the battle's "yes" outcome), once the battle is settled. */
  winSide?: 'a' | 'b';
}

/** The line under a battle's title in a link preview: an invitation until the battle ends (a battle decided early still
 *  reads as live, like its LIVE NOW image), the result once it's settled. */
export function previewLine(s: BattleSummary): string {
  if (s.state === 'live' || s.state === 'upcoming') return `${s.question} Pick a side.`;
  if (s.winner) return `${s.question} Result: ${s.winner}${s.goLive || s.groupOf || s.line !== undefined ? '' : ' won'}.`;
  return `${s.question} The result is being settled from the public evidence.`;
}

async function readList(fresh: boolean): Promise<ListBattle[] | null> {
  try {
    // X's crawler gives up after a few seconds: a slow API means the plain preview, not a hung request.
    const r = await fetch(`${API}/battles`, { ...(fresh ? { cache: 'no-store' as const } : { next: { revalidate: 60 } }), headers: serverHeaders(), signal: AbortSignal.timeout(5_000) });
    return r.ok ? ((await r.json()) as ListBattle[]) : null;
  } catch {
    return null;
  }
}
/** One uncached read per server render (metadata and page share it). */
const freshList = cache(() => readList(true));

/** Every battle on the site (newest first, hidden ones left out), or null when the API didn't answer. Cached 60 s and
 *  shared by everything that renders in one request (metadata, page, image). `fresh`: skip Next's 60 s cache — for the
 *  "I called it" card, whose win must show as soon as the API says the battle is settled (the API keeps it 20 s). */
export async function fetchBattleList(opts: { fresh?: boolean } = {}): Promise<ListBattle[] | null> {
  return opts.fresh ? freshList() : readList(false);
}

/**
 * The battles the home page puts in its first HTML: every one still running or waiting for a result first (the API
 * lists newest first), then the newest finished ones, `max` in all and in the API's order. The full list (up to 1000)
 * would make the page several hundred KB; the browser's first poll brings the rest a moment later.
 */
export function homeBattles<T extends Pick<ListBattle, 'status'>>(list: readonly T[] | null, max = 60): T[] {
  if (!list) return [];
  const finished = (b: T) => b.status === 'resolved';
  const keep = new Set(list.filter((b) => !finished(b)).slice(0, max));
  for (const b of list) { if (keep.size >= max) break; if (finished(b)) keep.add(b); }
  return list.filter((b) => keep.has(b));
}

/** Is there a battle with this id? 'unknown' when the API didn't answer: the page then renders as before (the browser
 *  retries) instead of telling search engines the battle is gone. */
export async function battleExists(id: string): Promise<'yes' | 'no' | 'unknown'> {
  const n = id.replace(/^tw-/, '');
  const list = await fetchBattleList();
  if (list?.some((x) => String(x.id) === n)) return 'yes';
  // The list holds the newest 1000: ask for this one battle before calling an older one missing.
  try {
    const r = await fetch(`${API}/battles/${encodeURIComponent(n)}`, { next: { revalidate: 60 }, headers: serverHeaders(), signal: AbortSignal.timeout(5_000) });
    return r.ok ? 'yes' : r.status === 404 ? 'no' : 'unknown';
  } catch {
    return 'unknown';
  }
}

export async function getBattleSummary(id: string, opts: { fresh?: boolean } = {}): Promise<BattleSummary | null> {
  const n = id.replace(/^tw-/, '');
  try {
    const list = await fetchBattleList(opts);
    const b = list?.find((x) => String(x.id) === n);
    if (!b) return null;
    const peak = b.metric === 'peak_viewers';
    const goLive = b.kind === 'go_live';
    const line = b.kind === 'over_under' && typeof b.rule?.threshold === 'number' ? b.rule.threshold : undefined;
    const val = (s: 'a' | 'b') => {
      const sc = b.score?.[s];
      if (sc) return peak ? Number(sc.max) : Number(sc.last) - Number(sc.first);
      const l = b.latest?.[s];
      return l === undefined ? null : Number(l);
    };
    const end = new Date(b.end_ts);
    const now = Date.now();
    const state = b.status === 'resolved' ? 'settled' : now < new Date(b.start_ts).getTime() ? 'upcoming' : now < end.getTime() ? 'live' : 'settling';
    const unit = goLive ? 'go-live' : peak ? 'peak viewers' : 'followers gained';
    const fmt = (x: number) => x.toLocaleString('en-US');
    const when = end.toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', timeZone: 'UTC' }) + ' UTC';
    const rule = b.rule as { names?: string[]; legs?: string[] } | null;
    const names = b.kind === 'group_leg' ? (rule?.names?.length ? rule.names : rule?.legs ?? ['?', '?']) : [];
    const question = names.length ? `Will ${b.side_a.displayName} hit the highest peak of ${names.length} creators before ${when}?` : goLive ? `Will ${b.side_a.displayName} go live before ${when}?` : line !== undefined
      ? `Will ${b.side_a.displayName} ${peak ? 'peak above' : 'gain more than'} ${fmt(line)} ${peak ? 'live viewers' : 'followers'} before ${when}?`
      : `Who ${peak ? 'hits the higher peak live viewers' : 'gains more followers'} before ${when}?`;
    const winner = b.outcome === null || (state !== 'settled' && b.status !== 'proposed') ? null
      : names.length ? (b.outcome === 'yes' ? 'Top peak' : 'Not the top peak')
      : goLive ? (b.outcome === 'yes' ? 'Went live' : 'Stayed offline')
      : line !== undefined ? (b.outcome === 'yes' ? 'Over' : 'Under')
      : b.outcome === 'yes' ? b.side_a.displayName : b.side_b?.displayName ?? null;
    return { id: b.id, title: b.title, question, goLive, groupOf: names.length || undefined, liveNow: goLive && state === 'live' && Number(b.latest?.a ?? 0) > 0, a: b.side_a, b: b.side_b, line, peak, scoreA: val('a'), scoreB: line !== undefined ? null : val('b'), unit, state, winner, startsAt: new Date(b.start_ts), endsAt: end, names, ...(state === 'settled' && b.outcome ? { winSide: b.outcome === 'yes' ? 'a' as const : 'b' as const } : {}) };
  } catch {
    return null;
  }
}
