/**
 * Backtest the odds model on our own Twitch readings (public API data), so the numbers in the README can be
 * re-run by anyone: npm run model:backtest   (API defaults to production; set BACKTEST_API to change it)
 *
 * 1. Over/under: how often a channel's peak reaches k × its current audience within 1 h / 2 h, measured vs
 *    peakOverProbability().
 * 2. Head-to-head peaks: pairs of channels live at the same time, a simulated battle starting every 15 min;
 *    the model's opening odds (one reading) and mid-battle odds (readings so far) vs who actually peaked higher.
 */
import { fairProbability, peakOverProbability } from "../model.js";

const API = process.env.BACKTEST_API ?? "https://www.hypewar.fun/api/hw"; // reads go through the site (the API itself only answers it)
type Battle = { id: string; metric: string; side_a: { login: string }; side_b: { login: string } | null };
type Snap = { side: "a" | "b"; value: string; taken_at: string };

const battles = (await (await fetch(`${API}/battles`)).json()) as Battle[];
const series = new Map<string, Map<number, number>>(); // login → minute → viewers
for (const b of battles.filter((x) => x.metric === "peak_viewers")) {
  const snaps = (await (await fetch(`${API}/markets/${b.id}/snapshots`)).json()) as Snap[];
  for (const r of snaps) {
    const login = r.side === "a" ? b.side_a.login : b.side_b?.login;
    if (!login) continue;
    if (!series.has(login)) series.set(login, new Map());
    series.get(login)!.set(Math.round(new Date(r.taken_at).getTime() / 60_000), Number(r.value));
  }
  await new Promise((r) => setTimeout(r, 200));
}
const pct = (x: number) => `${Math.round(x * 100)}%`;
console.log(`${series.size} channels`);

// 1. Over/under
for (const h of [60, 120]) {
  const ratios: number[] = [];
  for (const m of series.values()) {
    const ts = [...m.keys()].sort((a, b) => a - b);
    for (const t0 of ts) {
      const v0 = m.get(t0)!;
      if (!(v0 > 0)) continue;
      const win = ts.filter((t) => t > t0 && t <= t0 + h);
      if (!win.length || win[win.length - 1] < t0 + h - 3) continue;
      ratios.push(Math.max(...win.map((t) => m.get(t)!)) / v0);
    }
  }
  const row = [1.1, 1.25, 1.5, 2].map((k) => `${k}×: measured ${pct(ratios.filter((x) => x >= k).length / ratios.length)} / model ${pct(peakOverProbability(1000, 1000 * k, h * 60, true))}`);
  console.log(`over/under within ${h / 60} h (n=${ratios.length}): ${row.join(" · ")}`);
}

// 2. Head-to-head peaks
const logins = [...series.keys()];
for (const [label, at] of [["opening", 0], ["mid-battle", 0.5]] as const) {
  for (const h of [60, 120]) {
    let ll = 0, n = 0;
    const buckets = Array.from({ length: 5 }, () => ({ n: 0, p: 0, won: 0 }));
    for (let i = 0; i < logins.length; i++) for (let j = i + 1; j < logins.length; j++) {
      const A = series.get(logins[i])!, B = series.get(logins[j])!;
      const common = [...A.keys()].filter((t) => B.has(t)).sort((x, y) => x - y);
      for (let k = 0; k < common.length; k += 15) {
        const t0 = common[k], a0 = A.get(t0)!, b0 = B.get(t0)!;
        if (!(a0 > 0 && b0 > 0) || a0 / b0 > 3 || b0 / a0 > 3) continue; // battles pair similar audiences
        const win = common.filter((t) => t >= t0 && t <= t0 + h);
        if (win[win.length - 1] < t0 + h - 3) continue;
        const now = t0 + h * at;
        const seen = win.filter((t) => t <= now);
        const m = fairProbability(seen.map((t) => ({ t: t * 60_000, a: A.get(t)!, b: B.get(t)! })), "peak_viewers", (t0 + h) * 60_000, now * 60_000);
        if (!m) continue;
        const won = Math.max(...win.map((t) => A.get(t)!)) > Math.max(...win.map((t) => B.get(t)!)) ? 1 : 0;
        ll -= Math.log(won ? m.p : 1 - m.p);
        n++;
        const bk = buckets[Math.min(4, Math.floor(m.p * 5))];
        bk.n++; bk.p += m.p; bk.won += won;
      }
    }
    const cal = buckets.filter((b) => b.n).map((b) => `said ${pct(b.p / b.n)} → won ${pct(b.won / b.n)} (n=${b.n})`).join(" · ");
    console.log(`head-to-head ${label}, ${h / 60} h battles (n=${n}): log-loss ${(ll / n).toFixed(3)} · ${cal}`);
  }
}
process.exit(0);
