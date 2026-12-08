import { test, afterEach } from "node:test";
import assert from "node:assert/strict";
import { Hono } from "hono";
import { clientIp, sameSecret, siteOnly } from "../src/access.ts";

const SECRET = "s".repeat(40);
const ADMIN = "a".repeat(40);
const app = new Hono();
app.use("*", siteOnly());
app.get("/health", (c) => c.json({ ok: true }));
app.get("/battles", (c) => c.json({ ip: clientIp(c) }));
app.post("/faucet", (c) => c.json({ ip: clientIp(c) }));

const env = (vars: Record<string, string | undefined>) => {
  for (const [k, v] of Object.entries(vars)) v === undefined ? delete process.env[k] : (process.env[k] = v);
};
afterEach(() => env({ API_PROXY_SECRET: undefined, ADMIN_TOKEN: undefined, TRUST_PROXY: undefined }));

test("no API_PROXY_SECRET: the API answers everyone, as before", async () => {
  const r = await app.request("/battles");
  assert.equal(r.status, 200);
});

test("with API_PROXY_SECRET: direct calls get 403 and no data; the website and admin get through", async () => {
  env({ API_PROXY_SECRET: SECRET, ADMIN_TOKEN: ADMIN });
  const direct = await app.request("/battles");
  assert.equal(direct.status, 403);
  assert.deepEqual(await direct.json(), { error: "forbidden" });
  assert.equal((await app.request("/battles", { headers: { "x-hw-proxy": "wrong" } })).status, 403);
  assert.equal((await app.request("/faucet", { method: "POST", headers: { "x-hw-proxy": SECRET.slice(0, -1) } })).status, 403);
  assert.equal((await app.request("/battles", { headers: { "x-hw-proxy": SECRET } })).status, 200);
  assert.equal((await app.request("/faucet", { method: "POST", headers: { "x-hw-proxy": SECRET } })).status, 200);
  assert.equal((await app.request("/battles", { headers: { "x-admin-token": ADMIN } })).status, 200);
  assert.equal((await app.request("/battles", { headers: { "x-admin-token": "nope" } })).status, 403);
});

test("Railway's health check stays open", async () => {
  env({ API_PROXY_SECRET: SECRET });
  assert.equal((await app.request("/health")).status, 200);
});

test("a secret under 16 characters never matches (the website is refused too, and the API warns at start)", async () => {
  env({ API_PROXY_SECRET: "short" });
  assert.equal((await app.request("/battles", { headers: { "x-hw-proxy": "short" } })).status, 403);
  assert.equal(sameSecret("short", "short"), false);
  assert.equal(sameSecret(SECRET, SECRET), true);
  assert.equal(sameSecret(undefined, SECRET), false);
});

test("visitor address: taken from the website's call, never from a header anyone can send", async () => {
  env({ API_PROXY_SECRET: SECRET, TRUST_PROXY: "railway", ADMIN_TOKEN: ADMIN });
  const viaSite = await app.request("/faucet", { method: "POST", headers: { "x-hw-proxy": SECRET, "x-hw-client-ip": "203.0.113.7", "x-real-ip": "10.0.0.1" } });
  assert.deepEqual(await viaSite.json(), { ip: "203.0.113.7" });
  // admin call with a made-up visitor address: ignored, Railway's address is used
  const forged = await app.request("/battles", { headers: { "x-admin-token": ADMIN, "x-hw-client-ip": "198.51.100.1", "x-real-ip": "10.0.0.2" } });
  assert.deepEqual(await forged.json(), { ip: "10.0.0.2" });
  // the website's call without a visitor address falls back to Railway's
  const noVisitor = await app.request("/battles", { headers: { "x-hw-proxy": SECRET, "x-real-ip": "10.0.0.3" } });
  assert.deepEqual(await noVisitor.json(), { ip: "10.0.0.3" });
});

test("without the lock, a sent visitor address is still ignored", async () => {
  env({ TRUST_PROXY: "railway" });
  const r = await app.request("/battles", { headers: { "x-hw-proxy": "anything", "x-hw-client-ip": "198.51.100.9", "x-real-ip": "10.0.0.4" } });
  assert.deepEqual(await r.json(), { ip: "10.0.0.4" });
});
