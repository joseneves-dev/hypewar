/* Server-side battle summary for link previews (metadata + Open Graph image). Uses the light /battles list. */
import { API_TARGET as API, serverHeaders } from './apiProxy';

interface Side { login: string; displayName: string; image?: string }
interface ListBattle {
  id: string; title: string; metric: string; kind: string; side_a: Side; side_b: Side | null;
  rule: { threshold?: number } | null; start_ts: string; end_ts: string; status: string; outcome: 'yes' | 'no' | null;
  latest?: { a?: number | string; b?: number | string } | null;
  score?: Record<'a' | 'b', { max: number | string; first: number | string; last: number | string }> | null;
}
interface BattleSummary {
  id: string; title: string; question: string; a: Side; b: Side | null; line?: number; peak: boolean;
  goLive: boolean; liveNow: boolean; groupOf?: number;
  scoreA: number | null; scoreB: number | null; unit: string; state: 'live' | 'upcoming' | 'settling' | 'settled'; winner: string | null; endsAt: Date;
}

/** The line under a battle's title in a link preview: an invitation until the battle ends (a battle decided early still
 *  reads as live, like its LIVE NOW image), the result once it's settled. */
export function previewLine(s: BattleSummary): string {
  if (s.state === 'live' || s.state === 'upcoming') return `${s.question} Pick a side.`;
  if (s.winner) return `${s.question} Result: ${s.winner}${s.goLive || s.groupOf || s.line !== undefined ? '' : ' won'}.`;
  return `${s.question} The result is being settled from the Twitch evidence.`;
}

export async function getBattleSummary(id: string): Promise<BattleSummary | null> {
  const n = id.replace(/^tw-/, '');
  try {
    // X's crawler gives up after a few seconds: a slow API means the plain preview, not a hung request.
    const r = await fetch(`${API}/battles`, { next: { revalidate: 60 }, headers: serverHeaders(), signal: AbortSignal.timeout(5_000) });
    if (!r.ok) return null;
    const b = ((await r.json()) as ListBattle[]).find((x) => x.id === n);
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
    const question = names.length ? `Will ${b.side_a.displayName} hit the highest peak of ${names.length} creators before ${when}?` : goLive ? `Will ${b.side_a.displayName} go live on Twitch before ${when}?` : line !== undefined
      ? `Will ${b.side_a.displayName} ${peak ? 'peak above' : 'gain more than'} ${fmt(line)} ${peak ? 'live viewers' : 'followers'} before ${when}?`
      : `Who ${peak ? 'hits the higher peak live viewers' : 'gains more followers'} on Twitch before ${when}?`;
    const winner = b.outcome === null || (state !== 'settled' && b.status !== 'proposed') ? null
      : names.length ? (b.outcome === 'yes' ? 'Top peak' : 'Not the top peak')
      : goLive ? (b.outcome === 'yes' ? 'Went live' : 'Stayed offline')
      : line !== undefined ? (b.outcome === 'yes' ? 'Over' : 'Under')
      : b.outcome === 'yes' ? b.side_a.displayName : b.side_b?.displayName ?? null;
    return { id: b.id, title: b.title, question, goLive, groupOf: names.length || undefined, liveNow: goLive && state === 'live' && Number(b.latest?.a ?? 0) > 0, a: b.side_a, b: b.side_b, line, peak, scoreA: val('a'), scoreB: line !== undefined ? null : val('b'), unit, state, winner, endsAt: end };
  } catch {
    return null;
  }
}
