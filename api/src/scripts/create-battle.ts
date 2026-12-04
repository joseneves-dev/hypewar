// Create a real Twitch battle (pm-AMM market on devnet + DB row + start snapshot/memo).
//   npx tsx src/scripts/create-battle.ts <loginA> <loginB> [peak_viewers|follower_gain] [minutes] [liquidity]
//   npx tsx src/scripts/create-battle.ts <loginA> <line> [peak_viewers|follower_gain] [minutes] [liquidity]   (over/under: a number instead of loginB)
//   npx tsx src/scripts/create-battle.ts --live        (list who is live right now)
import { createBattle, type Metric } from "../battles.js";
import { pool } from "../db.js";
import { getTopStreams } from "../twitch.js";

const [a, b, metric = "peak_viewers", minutes = "60", liquidity = "100"] = process.argv.slice(2);
if (a === "--live") {
  const r = await getTopStreams(25);
  for (const s of r.body.data) console.log(`${s.user_login.padEnd(22)} ${String(s.viewer_count).padStart(7)} viewers  ${s.game_name}`);
} else if (!a || !b) {
  console.log("usage: create-battle.ts <loginA> <loginB|line> [peak_viewers|follower_gain] [minutes] [liquidity]  |  --live");
} else {
  const ou = /^\d+$/.test(b);
  const r = await createBattle({ a, ...(ou ? { line: Number(b) } : { b }), metric: metric as Metric, minutes: Number(minutes), liquidity: Number(liquidity) });
  console.log(`created ${r.kind} #${r.id} ${r.title}\n  market ${r.pda}\n  ends ${r.end.toISOString()}`);
}
await pool.end();
