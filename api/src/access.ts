/* Who may call the API. The website's pages never call it directly: the site's server (app/app/api/hw) forwards their
 * calls with the shared secret API_PROXY_SECRET and the visitor's address. With that variable set, every other caller
 * gets 403, except Railway's health check and admin calls; deleting it opens the API again (no code change). */
import type { Context, MiddlewareHandler } from "hono";
import { getConnInfo } from "@hono/node-server/conninfo";
import { createHash, timingSafeEqual } from "node:crypto";

/** Constant-time secret check (compare digests so lengths never leak); a secret under 16 characters never matches. */
export function sameSecret(given: string | undefined, want: string | undefined): boolean {
  if (!want || want.length < 16 || !given) return false;
  const h = (s: string) => createHash("sha256").update(s).digest();
  return timingSafeEqual(h(given), h(want));
}

export const isAdmin = (given: string | undefined) => sameSecret(given, process.env.ADMIN_TOKEN);
/** A call forwarded by the website's server. */
export const fromSite = (c: Context) => sameSecret(c.req.header("x-hw-proxy"), process.env.API_PROXY_SECRET);

export const siteOnly = (): MiddlewareHandler => async (c, next) => {
  if (!process.env.API_PROXY_SECRET || c.req.path === "/health") return next();
  if (fromSite(c) || isAdmin(c.req.header("x-admin-token"))) return next();
  return c.json({ error: "forbidden" }, 403);
};

/** Client IP: a call forwarded by the website carries the visitor's address; otherwise TRUST_PROXY=railway → Railway
 *  edge's x-real-ip; =1 → last x-forwarded-for hop; else the socket (client-supplied headers are ignored otherwise, so
 *  they can't be spoofed). */
export function clientIp(c: Context): string | null {
  if (fromSite(c)) { const visitor = c.req.header("x-hw-client-ip"); if (visitor) return visitor; }
  const proxy = process.env.TRUST_PROXY;
  const socketIp = () => { try { return getConnInfo(c).remote.address ?? null; } catch { return null; } };
  return proxy === "railway" ? c.req.header("x-real-ip") || socketIp()
    : proxy === "1" ? c.req.header("x-forwarded-for")?.split(",").pop()?.trim() || socketIp()
    : socketIp();
}
