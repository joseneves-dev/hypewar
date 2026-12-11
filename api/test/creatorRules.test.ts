import { test } from "node:test";
import assert from "node:assert/strict";
import { Keypair, PublicKey } from "@solana/web3.js";
import { CREATOR_LIMITS, checkCreatorLimits, marketIsHouses, validateCreator } from "../src/creatorRules.ts";

const wallet = Keypair.generate().publicKey.toBase58();

test("creator input: wallet, odds and pool within bounds", () => {
  const ok = validateCreator({ creator: wallet, priceBps: 6200, liquidity: 50, minutes: 120 });
  assert.deepEqual(ok, { wallet, priceBps: 6200, liquidity: 50 });
  assert.throws(() => validateCreator({ creator: "nope", priceBps: 5000, liquidity: 50 }), /Connect a wallet/);
  assert.throws(() => validateCreator({ creator: wallet, priceBps: 400, liquidity: 50 }), /5–95%/);
  assert.throws(() => validateCreator({ creator: wallet, priceBps: 9600, liquidity: 50 }), /5–95%/);
  assert.throws(() => validateCreator({ creator: wallet, priceBps: 50.5, liquidity: 50 }), /5–95%/);
  assert.throws(() => validateCreator({ creator: wallet, priceBps: 5000, liquidity: CREATOR_LIMITS.minLiquidity - 1 }), /Back the pool/);
  assert.throws(() => validateCreator({ creator: wallet, priceBps: 5000, liquidity: CREATOR_LIMITS.maxLiquidity + 1 }), /Back the pool/);
  assert.throws(() => validateCreator({ creator: wallet, priceBps: 5000, liquidity: 50, minutes: 10 }), /30 minutes to 7 days/);
});

test("creator input: an off-curve address (a program account) is refused", () => {
  // A PDA-like address can't sign, so it could never send the transaction.
  const [pda] = PublicKey.findProgramAddressSync([Buffer.from("market")], Keypair.generate().publicKey);
  assert.throws(() => validateCreator({ creator: pda.toBase58(), priceBps: 5000, liquidity: 50 }), /Connect a wallet/);
});

test("creator limits: per wallet, per network, overall", () => {
  const L = CREATOR_LIMITS;
  assert.equal(checkCreatorLimits({ walletOpen: 0, ipHour: 0, allOpen: 0 }, true), null);
  assert.match(checkCreatorLimits({ walletOpen: L.perWallet, ipHour: 0, allOpen: 0 }, true)!.error, /battles running/);
  assert.match(checkCreatorLimits({ walletOpen: 0, ipHour: L.perIpHour, allOpen: 0 }, true)!.error, /your network/);
  assert.equal(checkCreatorLimits({ walletOpen: 0, ipHour: L.perIpHour, allOpen: 0 }, false), null); // no address known
  assert.equal(checkCreatorLimits({ walletOpen: 0, ipHour: 0, allOpen: L.openCap }, true)!.status, 503);
});

test("marketIsHouses: only a market with the house as authority and mUSDC as collateral", () => {
  const house = Keypair.generate().publicKey;
  const mint = Keypair.generate().publicKey;
  const other = Keypair.generate().publicKey;
  assert.equal(marketIsHouses({ authority: house, collateralMint: mint }, house, mint), true);
  assert.equal(marketIsHouses({ authority: other, collateralMint: mint }, house, mint), false); // a creator made it themselves
  assert.equal(marketIsHouses({ authority: house, collateralMint: other }, house, mint), false);
  assert.equal(marketIsHouses({ authority: new PublicKey(house.toBytes()), collateralMint: new PublicKey(mint.toBytes()) }, house, mint), true);
  assert.equal(marketIsHouses(null, house, mint), false);
  assert.equal(marketIsHouses({}, house, mint), false);
});
