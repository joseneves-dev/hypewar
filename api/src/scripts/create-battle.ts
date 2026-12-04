// Create a real Twitch market (pm-AMM market on devnet + DB row + start snapshot/memo).
//   npx tsx src/scripts/create-battle.ts <loginA> <loginB> [peak_viewers|follower_gain] [minutes] [liquidity]       battle
//   npx tsx src/scripts/create-battle.ts <loginA> --line <n> [peak_viewers|follower_gain] [minutes] [liquidity]    over/under
//   npx tsx src/scripts/create-battle.ts --live        (list who is live right now)
import { createBattle, type Metric } from "../battles.js";
import { pool } from "../db.js";
import { getTopStreams } from "../twitch.js";

const args = process.argv.slice(2);
const USAGE = "usage: create-battle.ts <loginA> <loginB> | <loginA> --line <n>  [peak_viewers|follower_gain] [minutes] [liquidity]  |  --live";
if (args[0] === "--live") {
  const r = await getTopStreams(25);
  for (const s of r.body.data) console.log(`${s.user_login.padEnd(22)} ${String(s.viewer_count).padStart(7)} viewers  ${s.game_name}`);
} else {
  // Over/under only with an explicit --line (an all-digit second argument can be a real Twitch login).
  const ou = args[1] === "--line";
  const [a, second, metric = "peak_viewers", minutes = "60", liquidity = "100"] = ou ? [args[0], args[2], ...args.slice(3)] : args;
  if (!a || !second) {
    console.log(USAGE);
  } else {
    const r = await createBattle({ a, ...(ou ? { line: Number(second) } : { b: second }), metric: metric as Metric, minutes: Number(minutes), liquidity: Number(liquidity) });
    console.log(`created ${r.kind} #${r.id} ${r.title}
  market ${r.pda}
  ends ${r.end.toISOString()}`);
  }
}
await pool.end();
