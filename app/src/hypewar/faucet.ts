/* Test-funds request. The API serves one claim at a time and answers "busy" to the rest, so two visitors
 * tapping "Play now" together would see an error: wait a few seconds and ask again instead (up to ~45 s). */
import { API_URL } from './config';

export type FaucetReply = { ok: boolean; status: number; body: { error?: string; musdc?: boolean; amount?: number; sol?: boolean; notes?: string[] } };

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export async function requestTestFunds(wallet: string, tries = 12): Promise<FaucetReply> {
  for (let i = 0; ; i++) {
    const r = await fetch(`${API_URL}/faucet`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ wallet }) });
    const body = await r.json().catch(() => ({}));
    if (r.status === 429 && /busy/i.test(body.error ?? '') && i < tries - 1) {
      await sleep(2500 + Math.random() * 1500);
      continue;
    }
    return { ok: r.ok, status: r.status, body };
  }
}

/** What a successful request sent, for the wallet panel: the API says how much mUSDC (1,000 from pm-AMM's faucet, less
 *  from Hypewar's own when that faucet is down), and a note when part of it couldn't be sent. */
export function fundsMessage(j: FaucetReply['body']): string {
  const sent = [
    j.musdc ? `${(j.amount ?? 1000).toLocaleString('en-US')} mUSDC` : '',
    j.sol ? '0.02 SOL for fees' : '',
  ].filter(Boolean);
  const missed = (j.notes ?? []).filter((n) => /unavailable|failed|low|on its way/i.test(n));
  return [sent.length ? `Sent ${sent.join(' + ')}` : '', ...missed].filter(Boolean).join('. ');
}
