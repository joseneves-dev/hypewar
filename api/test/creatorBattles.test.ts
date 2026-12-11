// Creator battles (src/creatorBattles.ts) against a real Postgres, with Solana and Twitch stubbed. Needs
// TEST_DATABASE_URL and --experimental-test-module-mocks (run: node --import tsx --experimental-test-module-mocks --test test/creatorBattles.test.ts).
import { after, before, mock, test } from "node:test";
import assert from "node:assert/strict";
import pg from "pg";
import { Keypair, PublicKey, SystemProgram } from "@solana/web3.js";
import { TEST_DB } from "./pgtest.ts";

const hasMocks = typeof (mock as { module?: unknown }).module === "function";
const skip = !TEST_DB ? "TEST_DATABASE_URL not set" : !hasMocks ? "needs --experimental-test-module-mocks" : false;

const dbName = `hw_creator_${process.pid}`;
let admin: pg.Client;
const house = Keypair.generate();
const onChain = new Set<string>();
const MINT = new PublicKey(process.env.COLLATERAL_MINT ?? "3WQ8hCqTNwjrh8WzE2XyoZoUrd1miPcwWfMkmFPUMEWZ");
/** Markets someone else created at a draft's address (their own authority/mint), keyed by PDA. */
const foreign = new Map<string, { authority: PublicKey; collateralMint: PublicKey }>();
const state = { houseSol: 10e9, sol: 1e9, musdc: 5000 };

// eslint-disable-next-line @typescript-eslint/no-explicit-any
let cb: any, db: any, battles: any;

const fakeClient = {
  marketPda: (id: number | bigint) => PublicKey.findProgramAddressSync([Buffer.from("m"), Buffer.from(String(id))], SystemProgram.programId)[0],
  walletPubkey: () => house.publicKey,
  ix: {
    initializeMarket: async () => SystemProgram.transfer({ fromPubkey: house.publicKey, toPubkey: house.publicKey, lamports: 1 }),
    depositLiquidity: async ({ signer }: { signer: PublicKey }) => SystemProgram.transfer({ fromPubkey: signer, toPubkey: signer, lamports: 1 }),
  },
  fetchMarket: async (pda: PublicKey) =>
    foreign.get(pda.toBase58()) ?? (onChain.has(pda.toBase58()) ? { authority: house.publicKey, collateralMint: MINT } : null),
};

before(async () => {
  if (skip) return;
  admin = new pg.Client({ connectionString: TEST_DB });
  await admin.connect();
  await admin.query(`CREATE DATABASE ${dbName}`);
  const u = new URL(TEST_DB!);
  u.pathname = `/${dbName}`;
  process.env.DATABASE_URL = u.toString();

  const delay = (ms: number) => new Promise((r) => setTimeout(r, ms));
  mock.module(new URL("../src/solana.ts", import.meta.url).href, {
    namedExports: {
      connection: {
        getBalance: async (pk: PublicKey) => (pk.equals(house.publicKey) ? state.houseSol : state.sol),
        getTokenAccountBalance: async () => ({ value: { uiAmount: state.musdc } }),
        getLatestBlockhash: async () => ({ blockhash: Keypair.generate().publicKey.toBase58(), lastValidBlockHeight: 100 }),
      },
      resolverClient: async () => ({ client: fakeClient, kp: house }),
      withTimeout: <T>(p: Promise<T>) => p,
      loadFaucetPayer: async () => house,
      faucetMusdc: async () => {},
    },
  });
  const user = (l: string) => ({ id: `id_${l}`, login: l, display_name: l.toUpperCase(), description: "", profile_image_url: "" });
  mock.module(new URL("../src/twitch.ts", import.meta.url).href, {
    namedExports: {
      getUsers: async (logins: string[]) => { await delay(Math.random() * 20); return { body: { data: logins.map((l) => user(l.toLowerCase())) } }; },
      getStreams: async (logins: string[]) => ({ body: { data: logins.map((l) => ({ user_id: `id_${l}`, user_login: l, viewer_count: 100, started_at: new Date().toISOString() })) } }),
      getStreamsById: async () => ({ body: { data: [] } }),
      getTopStreams: async () => ({ body: { data: [] } }),
      getFollowerTotal: async () => ({ body: { total: 50_000 } }),
    },
  });
  const { migrate } = await import("../src/migrate.ts");
  await migrate();
  cb = await import("../src/creatorBattles.ts");
  db = await import("../src/db.ts");
  battles = await import("../src/battles.ts");
});
after(async () => {
  if (skip) return;
  await battles?.stopWorker(15_000);
  await db?.pool.end();
  await admin.query(`DROP DATABASE IF EXISTS ${dbName} WITH (FORCE)`);
  await admin.end();
});

const body = (wallet: string, extra: object = {}) => ({ a: "alpha", b: "beta", metric: "peak_viewers", minutes: 60, creator: wallet, priceBps: 6000, liquidity: 50, ...extra });
const q = async (sql: string, p: unknown[] = []) => (await db.pool.query(sql, p)).rows;

test("quote: suggested odds and bad input", { skip }, async () => {
  const r = await cb.quoteCreatorBattle({ a: "alpha", b: "beta", metric: "peak_viewers", minutes: 60 });
  assert.equal(r.ok, true);
  assert.equal(typeof r.suggestedBps, "number");
  assert.equal((await cb.quoteCreatorBattle({ a: "alpha", minutes: 5 })).status, 400);
});

test("open: one wallet, 10 parallel requests from different networks → at most CREATOR_PER_WALLET drafts", { skip }, async () => {
  const w = Keypair.generate().publicKey.toBase58();
  const rs = await Promise.all(Array.from({ length: 10 }, (_, i) => cb.openCreatorBattle(body(w), `10.0.0.${i}`)));
  const ok = rs.filter((r) => r.ok).length;
  const [{ n }] = await q("SELECT count(*)::int AS n FROM markets WHERE creator = $1", [w]);
  console.log(`  parallel (distinct IPs): ok=${ok} drafts=${n} statuses=${rs.map((r) => r.ok ? 200 : r.status).join(",")}`);
  assert.ok(n <= 3, `expected ≤ 3 drafts, got ${n}`);
});

test("open: one wallet, 10 parallel requests with no IP → at most CREATOR_PER_WALLET drafts", { skip }, async () => {
  const w = Keypair.generate().publicKey.toBase58();
  const rs = await Promise.all(Array.from({ length: 10 }, () => cb.openCreatorBattle(body(w), null)));
  const [{ n }] = await q("SELECT count(*)::int AS n FROM markets WHERE creator = $1", [w]);
  console.log(`  parallel (no IP): ok=${rs.filter((r) => r.ok).length} drafts=${n}`);
  assert.ok(n <= 3, `expected ≤ 3 drafts, got ${n}`);
});

test("open: same race made deterministic — a slow INSERT (100 ms trigger) between the locked count and the draft", { skip }, async () => {
  await q(`CREATE FUNCTION slow_ins() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN PERFORM pg_sleep(0.1); RETURN NEW; END $$`);
  await q(`CREATE TRIGGER slow_ins BEFORE INSERT ON markets FOR EACH ROW EXECUTE FUNCTION slow_ins()`);
  try {
    const w = Keypair.generate().publicKey.toBase58();
    const rs = await Promise.all(Array.from({ length: 10 }, (_, i) => cb.openCreatorBattle(body(w), `10.1.0.${i}`)));
    const [{ n }] = await q("SELECT count(*)::int AS n FROM markets WHERE creator = $1", [w]);
    console.log(`  parallel + slow insert: ok=${rs.filter((r) => r.ok).length} drafts=${n}`);
    assert.ok(n <= 3, `expected ≤ 3 drafts, got ${n}`);
  } finally {
    await q("DROP TRIGGER slow_ins ON markets; DROP FUNCTION slow_ins()");
  }
});

test("open: sequential requests stop at the wallet and IP limits; draft row is filled in", { skip }, async () => {
  const w = Keypair.generate().publicKey.toBase58();
  const out = [];
  for (let i = 0; i < 4; i++) out.push(await cb.openCreatorBattle(body(w), "10.9.9.9"));
  assert.deepEqual(out.map((r) => r.ok), [true, true, true, false]);
  assert.equal(out[3].status, 429);
  const first = out[0];
  assert.equal(typeof first.tx, "string");
  const [row] = await q("SELECT * FROM markets WHERE id = $1", [first.id]);
  assert.equal(row.status, "draft");
  assert.equal(row.creator, w);
  assert.equal(row.creator_liquidity, 50);
  assert.equal(row.opening_p, 0.6);
  assert.equal(typeof row.suggested_p, "number");
  // Same IP, other wallets: 5 attempts / hour (3 recorded above).
  const w2 = Keypair.generate().publicKey.toBase58();
  const more = [];
  for (let i = 0; i < 3; i++) more.push(await cb.openCreatorBattle(body(w2), "10.9.9.9"));
  assert.deepEqual(more.map((r) => r.ok ? 200 : r.status), [200, 200, 429]);
});

test("open: balance checks", { skip }, async () => {
  const w = Keypair.generate().publicKey.toBase58();
  state.musdc = 10;
  assert.match((await cb.openCreatorBattle(body(w), null)).error, /not enough/);
  state.musdc = 5000; state.sol = 0;
  assert.match((await cb.openCreatorBattle(body(w), null)).error, /SOL/);
  state.sol = 1e9; state.houseSol = 0;
  assert.equal((await cb.openCreatorBattle(body(w), null)).status, 503);
  state.houseSol = 10e9;
  assert.equal((await cb.openCreatorBattle(body("nope"), null)).status, 400);
});

test("confirm: market on-chain → open; not there → still draft; bad ids", { skip }, async () => {
  const w = Keypair.generate().publicKey.toBase58();
  const a = await cb.openCreatorBattle(body(w), null);
  const b = await cb.openCreatorBattle(body(w), null);
  assert.ok(a.ok && b.ok);
  onChain.add(a.pda);
  assert.deepEqual(await cb.confirmCreatorBattle(a.id), { ok: true, status: "open" });
  assert.deepEqual(await cb.confirmCreatorBattle(a.id), { ok: true, status: "open" });
  assert.deepEqual(await cb.confirmCreatorBattle(b.id), { ok: true, status: "draft" });
  assert.equal((await cb.confirmCreatorBattle("abc")).status, 400);
  assert.equal((await cb.confirmCreatorBattle("999999999")).status, 404);
  assert.equal((await cb.confirmCreatorBattle("99999999999999999999999")).status, 400); // too long for a bigint: refused up front
  const [row] = await q("SELECT status FROM markets WHERE id = $1", [a.id]);
  assert.equal(row.status, "open");
});

test("reconcileDrafts (worker tick): creator drafts opened or dropped like house drafts", { skip }, async () => {
  const w = Keypair.generate().publicKey.toBase58();
  const land = await cb.openCreatorBattle(body(w), null);
  const lost = await cb.openCreatorBattle(body(w), null);
  const fresh = await cb.openCreatorBattle(body(w), null);
  const stolen = await cb.openCreatorBattle(body(Keypair.generate().publicKey.toBase58()), null);
  assert.ok(land.ok && lost.ok && fresh.ok && stolen.ok);
  onChain.add(land.pda);
  // Someone else created the market at this draft's address, as its authority: the worker must drop it, not open it.
  foreign.set(stolen.pda, { authority: Keypair.generate().publicKey, collateralMint: MINT });
  await q("UPDATE markets SET created_at = now() - interval '5 minutes' WHERE id = $1", [stolen.id]);
  await q("UPDATE markets SET created_at = now() - interval '5 minutes' WHERE id = $1", [land.id]);
  await q("UPDATE markets SET created_at = now() - interval '20 minutes' WHERE id = $1", [lost.id]);
  // Older drafts from earlier tests would be picked first (LIMIT 5): age them out of the way.
  await q("DELETE FROM markets WHERE status = 'draft' AND id NOT IN ($1, $2, $3, $4)", [land.id, lost.id, fresh.id, stolen.id]);
  battles.startWorker(3_600_000);
  await new Promise((r) => setTimeout(r, 300));
  await battles.stopWorker(20_000);
  const st = Object.fromEntries((await q("SELECT id, status FROM markets WHERE id = ANY($1::bigint[])", [[land.id, lost.id, fresh.id]])).map((r: { id: string; status: string }) => [r.id, r.status]));
  assert.equal(st[land.id], "open");
  assert.equal(st[lost.id], undefined); // dropped
  assert.equal(st[fresh.id], "draft"); // too new to decide
  assert.equal((await q("SELECT id FROM markets WHERE id = $1", [stolen.id])).length, 0); // not the house's market: dropped
});

test("confirm: a market someone else created at the draft's address is never opened", { skip }, async () => {
  const w = Keypair.generate();
  // The creator skips the house-signed transaction and creates the market themselves, as its authority.
  const own = await cb.openCreatorBattle(body(w.publicKey.toBase58()), null);
  // Same, with the house as authority but another collateral mint (can't happen without the house signing, but checked).
  const mint = await cb.openCreatorBattle(body(w.publicKey.toBase58()), null);
  assert.ok(own.ok && mint.ok);
  foreign.set(own.pda, { authority: w.publicKey, collateralMint: MINT });
  foreign.set(mint.pda, { authority: house.publicKey, collateralMint: Keypair.generate().publicKey });
  for (const d of [own, mint]) {
    const r = await cb.confirmCreatorBattle(d.id);
    assert.equal(r.ok, false);
    assert.equal(r.status, 400);
    assert.match(r.error, /wasn't created by Hypewar/);
  }
  assert.deepEqual(await q("SELECT id FROM markets WHERE id = ANY($1::bigint[])", [[own.id, mint.id]]), []); // dropped
});
