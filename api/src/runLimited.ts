/** Runs every job, at most `limit` at a time, in order. A job that fails is reported to `onError` and the rest still run. */
export async function runLimited(jobs: (() => Promise<unknown>)[], limit: number, onError: (e: unknown, i: number) => void): Promise<void> {
  let next = 0;
  await Promise.all(Array.from({ length: Math.min(limit, jobs.length) }, async () => {
    while (next < jobs.length) {
      const i = next++;
      await jobs[i]().catch((e) => onError(e, i));
    }
  }));
}
