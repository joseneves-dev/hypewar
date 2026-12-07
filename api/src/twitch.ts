// Minimal Twitch Helix client using an app access token (client credentials).
// Public data only: users, live streams (viewer_count), follower totals.
import { config } from "./config.js";

const HELIX = "https://api.twitch.tv/helix";
let token: { value: string; expiresAt: number } | null = null;

async function appToken(): Promise<string> {
  if (token && Date.now() < token.expiresAt - 60_000) return token.value;
  if (!config.twitchClientId || !config.twitchClientSecret) throw new Error("TWITCH_CLIENT_ID / TWITCH_CLIENT_SECRET missing in .env");
  const res = await fetch("https://id.twitch.tv/oauth2/token", {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ client_id: config.twitchClientId, client_secret: config.twitchClientSecret, grant_type: "client_credentials" }),
    signal: AbortSignal.timeout(10_000),
  });
  if (!res.ok) throw new Error(`Twitch token ${res.status}: ${await res.text()}`);
  const j = (await res.json()) as { access_token: string; expires_in: number };
  token = { value: j.access_token, expiresAt: Date.now() + j.expires_in * 1000 };
  return token.value;
}

/** GET a Helix endpoint. Returns the parsed body and the raw text (kept as evidence). */
async function helix<T>(path: string, params: Record<string, string | string[]>): Promise<{ body: T; raw: string; url: string }> {
  const qs = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) for (const x of Array.isArray(v) ? v : [v]) qs.append(k, x);
  const url = `${HELIX}${path}?${qs}`;
  // 10 s cap per request: a hung Twitch call must not stall every other battle's snapshots.
  const get = async () => fetch(url, { headers: { "Client-Id": config.twitchClientId, Authorization: `Bearer ${await appToken()}` }, signal: AbortSignal.timeout(10_000) });
  let res = await get();
  if (res.status === 401) {
    token = null; // expired/revoked: retry once with a fresh token
    res = await get();
  }
  const raw = await res.text();
  if (!res.ok) throw new Error(`Helix ${path} ${res.status}: ${raw.slice(0, 200)}`);
  return { body: JSON.parse(raw) as T, raw, url };
}

export interface TwitchUser { id: string; login: string; display_name: string; description: string; profile_image_url: string }
export interface TwitchStream { user_id: string; user_login: string; user_name: string; viewer_count: number; started_at: string; game_name: string; title: string }

export const getUsers = (logins: string[]) => helix<{ data: TwitchUser[] }>("/users", { login: logins });
export const getStreams = (logins: string[]) => helix<{ data: TwitchStream[] }>("/streams", { user_login: logins, first: "100" });
/** Live streams by channel id: unlike the login, the id survives a channel rename mid-battle. */
export const getStreamsById = (ids: string[]) => helix<{ data: TwitchStream[] }>("/streams", { user_id: ids, first: "100" });
export const getTopStreams = (first = 20, language?: string) => helix<{ data: TwitchStream[] }>("/streams", { first: String(first), ...(language ? { language } : {}) });
/** Follower total. With an app token Helix returns `total` (the follower list itself needs a moderator user token). */
export const getFollowerTotal = (broadcasterId: string) => helix<{ total: number }>("/channels/followers", { broadcaster_id: broadcasterId, first: "1" });
