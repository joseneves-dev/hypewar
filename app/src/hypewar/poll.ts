/*
 * Polling that pauses while the tab is hidden (a background tab makes no requests) and catches up as soon
 * as it's visible again, plus a shared poller so several components showing the same value read it once.
 * No React here: hooks call these from useEffect; tests drive them with a fake document and mock timers.
 */
export interface VisibilityDoc {
  visibilityState: string;
  addEventListener(type: 'visibilitychange', f: () => void): void;
  removeEventListener(type: 'visibilitychange', f: () => void): void;
}
const pageDoc = (): VisibilityDoc | null => (typeof document === 'undefined' ? null : document);

/**
 * Runs `fn` now, then every `ms` while the tab is visible (`ms` null = once, no polling). Coming back to
 * the tab runs it at once if the last run is older than min(ms, 5 s). `fn` gets `stop` (e.g. a battle that
 * settled has nothing left to poll). Returns `stop`.
 */
export function startPoll(fn: (stop: () => void) => void, ms: number | null, doc: VisibilityDoc | null = pageDoc()): () => void {
  let timer: ReturnType<typeof setInterval> | undefined;
  let last = 0;
  let stopped = false;
  const run = () => { last = Date.now(); fn(stop); };
  const disarm = () => { if (timer !== undefined) { clearInterval(timer); timer = undefined; } };
  const arm = () => { if (timer === undefined && !stopped && ms !== null) timer = setInterval(run, ms); };
  const onVisibility = () => {
    if (stopped || ms === null) return;
    if (doc?.visibilityState === 'hidden') return disarm();
    if (Date.now() - last >= Math.min(ms, 5_000)) run();
    arm();
  };
  function stop() { stopped = true; disarm(); doc?.removeEventListener('visibilitychange', onVisibility); }
  run(); // first load even in a background tab, so the page has data when it's opened
  if (stopped || ms === null) return stop;
  if (doc?.visibilityState !== 'hidden') arm();
  doc?.addEventListener('visibilitychange', onVisibility);
  return stop;
}

const READ_TIMEOUT_MS = 15_000;
interface Shared { value: unknown; subs: Set<(v: unknown) => void>; load: () => void; stop?: () => void; off?: () => void }
const shared = new Map<string, Shared>();

/**
 * One poller per `key`, however many components subscribe: `read` runs once per tick (`undefined` = keep the
 * last value, e.g. after a 429). A subscriber gets the last value at once. `event` (a window event) forces a
 * read — one that arrives during a read runs another after it, so a balance refresh after a bet is never lost.
 * The first subscriber's `read` and `ms` are used. Returns unsubscribe; polling stops with the last one.
 */
export function subscribeShared<T>(key: string, read: () => Promise<T | undefined>, ms: number | null, cb: (v: T) => void,
  opts: { event?: string; target?: EventTarget | null; doc?: VisibilityDoc | null } = {}): () => void {
  let s = shared.get(key);
  if (!s) {
    let busy = false;
    let again = false;
    const st: Shared = { value: undefined, subs: new Set(), load: () => {} };
    st.load = () => {
      if (busy) { again = true; return; }
      busy = true;
      // A read that never settles (web3.js has no fetch timeout) must not block every later one.
      let timer: ReturnType<typeof setTimeout> | undefined;
      const timeout = new Promise<undefined>((r) => { timer = setTimeout(() => r(undefined), READ_TIMEOUT_MS); });
      Promise.race([read(), timeout]).then((v) => { if (v !== undefined) { st.value = v; st.subs.forEach((f) => f(v)); } }, () => {})
        .finally(() => { clearTimeout(timer); busy = false; if (again) { again = false; st.load(); } });
    };
    shared.set(key, (s = st));
  }
  const store = s;
  const sub = cb as (v: unknown) => void;
  store.subs.add(sub);
  if (store.value !== undefined) cb(store.value as T);
  if (store.subs.size === 1) {
    store.stop = startPoll(() => store.load(), ms, opts.doc === undefined ? pageDoc() : opts.doc);
    const target = opts.target === undefined ? (typeof window === 'undefined' ? null : window) : opts.target;
    if (opts.event && target) {
      const on = () => store.load();
      target.addEventListener(opts.event, on);
      store.off = () => target.removeEventListener(opts.event!, on);
    }
  }
  return () => {
    store.subs.delete(sub);
    if (store.subs.size) return;
    store.stop?.();
    store.off?.();
    store.stop = store.off = undefined; // value kept: the next page shows it at once while re-reading
  };
}
