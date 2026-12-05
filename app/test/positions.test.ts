// "My bets" positions: RPC cost must not grow with the number of markets, and a read failure must surface
// as an error — never as an empty list (2026-12-05: per-market reads got rate-limited at 130+ markets and
// the page silently showed "No tickets here" for a wallet holding a winning ticket).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Keypair, PublicKey } from '@solana/web3.js';
import { deriveNoMint, deriveYesMint } from '@pm-amm/sdk';
import { readPositions, type PositionInput, type PositionReaders } from '../src/hypewar/positions';
import type { MarketAccount } from '../src/hypewar/chain';

const PROGRAM = new PublicKey('GV1FMGHRYBjQLaghE5fnGuYCuCcpdt3GD5xEX3TwN16y');
const markets: Record<string, string> = Object.fromEntries(
  Array.from({ length: 300 }, (_, i) => [`tw-${i}`, Keypair.generate().publicKey.toBase58()]));
const yes = (id: string) => deriveYesMint(PROGRAM, new PublicKey(markets[id])).toBase58();
const no = (id: string) => deriveNoMint(PROGRAM, new PublicKey(markets[id])).toBase58();
const account = (o: { resolved?: boolean; winningSide?: number } = {}) =>
  ({ resolved: o.resolved ?? false, winningSide: o.winningSide ?? 0, endTs: { toString: () => '2000000000' } }) as unknown as MarketAccount;

function setup(held: [string, number][], accounts: Record<string, MarketAccount | null>, staked: [string, 'a' | 'b'][] = []) {
  const calls = { held: 0, fetch: [] as string[][], recover: 0 };
  const rpc: PositionReaders = {
    async heldTokens() { calls.held++; return new Map(held); },
    async fetchMarkets(addrs) { calls.fetch.push(addrs); return Object.fromEntries(addrs.map((a) => [a, accounts[a] ?? null])); },
    async recoverPaid() { calls.recover++; return 34.78; },
    price: () => 0.6,
  };
  const input: PositionInput = { programId: PROGRAM, markets, staked, cost: () => null, paid: () => null };
  return { rpc, input, calls };
}

test('reads stay constant with 300 markets: one token listing, market accounts only where the wallet holds shares', async () => {
  const { rpc, input, calls } = setup([[yes('tw-10'), 59.49], ['someOtherMint', 5]], { [markets['tw-10']]: account({ resolved: true, winningSide: 1 }) });
  const out = await readPositions(input, rpc);
  assert.equal(calls.held, 1);
  assert.deepEqual(calls.fetch, [[markets['tw-10']]]);
  assert.equal(out.length, 1);
  assert.deepEqual({ id: out[0].marketId, side: out[0].side, shares: out[0].shares, won: out[0].won }, { id: 'tw-10', side: 'a', shares: 59.49, won: true });
});

test('an RPC failure is an error, not "no bets"', async () => {
  const { rpc, input } = setup([[yes('tw-3'), 10]], {});
  rpc.fetchMarkets = async () => { throw new Error('429 Too Many Requests'); };
  await assert.rejects(readPositions(input, rpc), /429/);
  const broken = setup([], {});
  broken.rpc.heldTokens = async () => { throw new Error('429 Too Many Requests'); };
  await assert.rejects(readPositions(broken.input, broken.rpc), /429/);
});

test('no holdings and no bets from this browser → no market reads at all', async () => {
  const { rpc, input, calls } = setup([], {});
  assert.deepEqual(await readPositions(input, rpc), []);
  assert.equal(calls.fetch.length, 0);
});

test('live ticket on NO is priced at 1 − YES price', async () => {
  const { rpc, input } = setup([[no('tw-7'), 12]], { [markets['tw-7']]: account() });
  const [p] = await readPositions(input, rpc);
  assert.equal(p.side, 'b');
  assert.equal(p.won, null);
  assert.ok(Math.abs((p.priceSide ?? 0) - 0.4) < 1e-9);
});

test('claimed winner (tokens gone) shows as paid, with shares recovered once; a staked loser shows as lost', async () => {
  const { rpc, input, calls } = setup([], {
    [markets['tw-20']]: account({ resolved: true, winningSide: 0 }), // NO won
  }, [[markets['tw-20'], 'b'], [markets['tw-20'], 'a']]);
  const out = await readPositions(input, rpc);
  const paid = out.find((p) => p.side === 'b')!;
  const lost = out.find((p) => p.side === 'a')!;
  assert.deepEqual({ paid: paid.paid, won: paid.won, shares: paid.shares }, { paid: true, won: true, shares: 34.78 });
  assert.deepEqual({ paid: lost.paid, won: lost.won }, { paid: false, won: false });
  assert.equal(calls.recover, 1);
});

test('a ticket on a market that no longer exists is skipped, not a crash', async () => {
  const { rpc, input } = setup([[yes('tw-1'), 3]], { [markets['tw-1']]: null });
  assert.deepEqual(await readPositions(input, rpc), []);
});

test('claimed winner whose payout can\'t be recovered is marked unknown (shown as "—"), never a 0 payout / loss', async () => {
  const { rpc, input } = setup([], { [markets['tw-30']]: account({ resolved: true, winningSide: 1 }) }, [[markets['tw-30'], 'a']]);
  rpc.recoverPaid = async () => null;
  const [p] = await readPositions(input, rpc);
  assert.deepEqual({ paid: p.paid, won: p.won, unknown: p.paidUnknown }, { paid: true, won: true, unknown: true });
});

test('an RPC error while recovering a payout is an error, not a silent 0', async () => {
  const { rpc, input } = setup([], { [markets['tw-31']]: account({ resolved: true, winningSide: 1 }) }, [[markets['tw-31'], 'a']]);
  rpc.recoverPaid = async () => { throw new Error('429 Too Many Requests'); };
  await assert.rejects(readPositions(input, rpc), /429/);
});
