// Pure part of /health (no DB, no RPC) — unit-tested. Warnings never change the status code: Railway restarts the
// service on a non-200 healthcheck, and a restart can't fix a low balance or a battle waiting for an admin.

/** Below this much SOL the resolver may soon fail to post memos or resolve (create-batch stops at 0.9). Env HEALTH_SOL_WARN. */
export const SOL_WARN_DEFAULT = 1;
/** A proposed battle this long past the moment it could resolve (dispute window and on-chain end both over) is late. */
export const PROPOSED_OVERDUE_MIN = 30;
/** A battle in review this long is waiting on an admin decision. */
export const REVIEW_OVERDUE_MIN = 60;

export interface HealthFacts {
  resolverSol: number | null;
  resolverSolError?: string;
  /** null = the count couldn't be read (DB error). */
  overdue: { proposed: number; review: number } | null;
  /** Why the count is missing (e.g. it timed out): reported instead of the generic warning. */
  overdueError?: string;
  solWarnBelow?: number;
}

export function healthWarnings(f: HealthFacts): string[] {
  const w: string[] = [];
  const floor = f.solWarnBelow ?? SOL_WARN_DEFAULT;
  if (f.resolverSol === null) w.push(f.resolverSolError ?? "resolver SOL balance unknown");
  else if (f.resolverSol < floor) w.push(`resolver SOL low: ${f.resolverSol.toFixed(3)} (warn below ${floor})`);
  if (!f.overdue) w.push(f.overdueError ?? "could not count overdue battles");
  else {
    if (f.overdue.proposed > 0) w.push(`${f.overdue.proposed} battle(s) proposed but not resolved on-chain ${PROPOSED_OVERDUE_MIN}+ min after they could be`);
    if (f.overdue.review > 0) w.push(`${f.overdue.review} battle(s) in review for ${REVIEW_OVERDUE_MIN}+ min — need an admin decision`);
  }
  return w;
}
