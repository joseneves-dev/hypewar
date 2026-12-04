/*
 * Demo data for the design pass. Creators are fictional. Replaced by the API
 * (GET /markets) + pm-AMM reads once wired. Deterministic (seeded) so server
 * and client renders match.
 */
import type { Creator, Market, MetricPoint, Position, Trade } from './types';

const HOUR = 3_600_000;
// Anchor to the current hour so SSR and hydration agree.
const BASE = Math.floor(Date.now() / HOUR) * HOUR;

function rng(seed: number) {
  let s = seed >>> 0;
  return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
}

const C = {
  violet: 'var(--ax-viz-violet)',
  cyan: 'var(--ax-viz-cyan)',
  pink: 'var(--ax-viz-pink)',
  amber: 'var(--ax-viz-amber)',
  emerald: 'var(--ax-viz-emerald)',
};

const creators: Record<string, Creator> = {
  nova: { handle: 'novaplays', displayName: 'NovaPlays', platform: 'twitch', verified: true, followers: 412_000, color: C.violet },
  kairo: { handle: 'kairo_live', displayName: 'Kairo', platform: 'twitch', verified: true, followers: 388_500, color: C.cyan },
  mila: { handle: 'milabuilds', displayName: 'Mila Builds', platform: 'youtube', verified: false, followers: 1_240_000, color: C.pink },
  dex: { handle: 'dexterdoes', displayName: 'Dexter Does', platform: 'youtube', verified: false, followers: 1_180_000, color: C.amber },
  rook: { handle: 'rookierush', displayName: 'RookieRush', platform: 'twitch', verified: true, followers: 96_300, color: C.emerald },
  sable: { handle: 'sablestream', displayName: 'Sable', platform: 'twitch', verified: false, followers: 2_050_000, color: C.violet },
  juno: { handle: 'junoeats', displayName: 'Juno Eats', platform: 'youtube', verified: true, followers: 640_000, color: C.amber },
  // — extra fictional roster for the home arena (rails, leaderboard, ticker) —
  zed: { handle: 'zedzoom', displayName: 'ZedZoom', platform: 'twitch', verified: true, followers: 731_000, color: C.cyan },
  pandora: { handle: 'pixelpandora', displayName: 'Pixel Pandora', platform: 'tiktok', verified: true, followers: 3_400_000, color: C.pink },
  bruno: { handle: 'brunobytes', displayName: 'Bruno Bytes', platform: 'tiktok', verified: false, followers: 2_960_000, color: C.emerald },
  lumi: { handle: 'lumi.lux', displayName: 'Lumi Lux', platform: 'instagram', verified: true, followers: 968_000, color: C.amber },
  tavi: { handle: 'tavitunes', displayName: 'Tavi Tunes', platform: 'youtube', verified: false, followers: 1_510_000, color: C.violet },
};

/** The whole fictional roster (read-only; creators are invented for the demo). */
export const CREATORS: Readonly<Record<string, Creator>> = creators;

function series(seed: number, points: number, stepMs: number, startTs: number, a0: number, b0: number | null, drift: [number, number]): MetricPoint[] {
  const r = rng(seed);
  let a = a0;
  let b = b0 ?? 0;
  const out: MetricPoint[] = [];
  for (let i = 0; i < points; i++) {
    a = Math.max(0, a + a0 * (drift[0] + (r() - 0.5) * 0.08));
    if (b0 !== null) b = Math.max(0, b + b0 * (drift[1] + (r() - 0.5) * 0.08));
    out.push(b0 !== null ? { t: startTs + i * stepMs, a: Math.round(a), b: Math.round(b) } : { t: startTs + i * stepMs, a: Math.round(a) });
  }
  return out;
}

const WALLETS = ['7xKp…9QeR', '4a1N…Wor7', 'Bz3m…Lk2P', 'Hq8T…v1Ys', '9fWc…Pm4D', 'Ec2R…Jt7N', 'Mv5A…Gh0Q'];
function trades(seed: number, n: number, endT: number): Trade[] {
  const r = rng(seed);
  return Array.from({ length: n }, (_, i) => ({
    id: `${seed}-${i}`,
    wallet: WALLETS[Math.floor(r() * WALLETS.length)],
    side: r() > 0.45 ? 'a' : 'b',
    usdc: Math.round((2 + r() * 48) * 100) / 100,
    price: Math.round((0.3 + r() * 0.4) * 100) / 100,
    t: endT - i * (4 + Math.floor(r() * 20)) * 60_000,
  }));
}

export const MARKETS: Market[] = [
  {
    id: 'nova-vs-kairo-peak',
    kind: 'live_battle',
    title: 'NovaPlays vs Kairo',
    question: 'Who hits the higher peak live viewers on Twitch between 20:00 and 22:00 tonight?',
    platform: 'twitch',
    metric: 'Peak live viewers',
    metricUnit: 'viewers',
    a: creators.nova,
    b: creators.kairo,
    startTs: BASE - HOUR,
    endTs: BASE + HOUR + 23 * 60_000,
    status: 'live',
    priceA: 0.58,
    volume: 4_820,
    traders: 137,
    liquidity: 2_500,
    series: series(11, 24, 5 * 60_000, BASE - HOUR, 8_400, 7_900, [0.012, 0.009]),
    trades: trades(11, 12, BASE),
    affiliated: true,
    marketPda: 'BJbhn18uiFgaNtjuwM8hSGEkwrMPyMamsNHmiemAbPPP',
    evidence: [{ label: 'Start snapshot', sha256: '9c1e4f…a72b', memoSig: '3h8Ywu…Ff3i2', t: BASE - HOUR }],
  },
  {
    id: 'mila-vs-dex-week',
    kind: 'battle',
    title: 'Mila Builds vs Dexter Does',
    question: 'Whose YouTube channel gains more total views from Mon 7 Dec 00:00 to Sun 13 Dec 23:59 UTC?',
    platform: 'youtube',
    metric: 'Channel views gained',
    metricUnit: 'views',
    a: creators.mila,
    b: creators.dex,
    startTs: BASE - 30 * HOUR,
    endTs: BASE + 4 * 24 * HOUR,
    status: 'live',
    priceA: 0.44,
    volume: 12_310,
    traders: 402,
    liquidity: 6_000,
    series: series(22, 30, HOUR, BASE - 30 * HOUR, 52_000, 55_000, [0.03, 0.034]),
    trades: trades(22, 12, BASE),
    affiliated: false,
  },
  {
    id: 'sable-20k',
    kind: 'over_under',
    title: 'Sable over 20K peak viewers?',
    question: 'Will Sable reach more than 20,000 peak live viewers on Twitch in tonight’s stream (18:00–23:59 UTC)?',
    platform: 'twitch',
    metric: 'Peak live viewers',
    metricUnit: 'viewers',
    a: creators.sable,
    threshold: 20_000,
    startTs: BASE - 2 * HOUR,
    endTs: BASE + 4 * HOUR,
    status: 'live',
    priceA: 0.67,
    volume: 3_090,
    traders: 88,
    liquidity: 1_500,
    series: series(33, 26, 5 * 60_000, BASE - 2 * HOUR, 15_200, null, [0.009, 0]),
    trades: trades(33, 10, BASE),
    affiliated: false,
  },
  {
    id: 'rook-100k',
    kind: 'milestone',
    title: 'RookieRush to 100K followers?',
    question: 'Will RookieRush reach 100,000 Twitch followers before 31 Dec 23:59 UTC?',
    platform: 'twitch',
    metric: 'Followers',
    metricUnit: 'followers',
    a: creators.rook,
    threshold: 100_000,
    startTs: BASE - 48 * HOUR,
    endTs: BASE + 27 * 24 * HOUR,
    status: 'live',
    priceA: 0.31,
    volume: 1_120,
    traders: 41,
    liquidity: 1_000,
    series: series(44, 20, 2 * HOUR, BASE - 48 * HOUR, 95_400, null, [0.0018, 0]),
    trades: trades(44, 8, BASE),
    affiliated: true,
  },
  {
    id: 'juno-vs-mila-video',
    kind: 'battle',
    title: 'Juno Eats vs Mila Builds',
    question: 'Whose next YouTube upload has more views 48h after it goes live?',
    platform: 'youtube',
    metric: 'Views at 48h',
    metricUnit: 'views',
    a: creators.juno,
    b: creators.mila,
    startTs: BASE + 20 * HOUR,
    endTs: BASE + 68 * HOUR,
    status: 'upcoming',
    priceA: 0.5,
    volume: 0,
    traders: 0,
    liquidity: 1_000,
    series: [],
    trades: [],
    affiliated: false,
  },
  {
    id: 'kairo-vs-rook-followers',
    kind: 'battle',
    title: 'Kairo vs RookieRush',
    question: 'Who gained more Twitch followers (%) from 28 Nov to 3 Dec?',
    platform: 'twitch',
    metric: 'Follower growth',
    metricUnit: '%',
    a: creators.kairo,
    b: creators.rook,
    startTs: BASE - 6 * 24 * HOUR,
    endTs: BASE - 20 * HOUR,
    status: 'settled',
    priceA: 0.02,
    volume: 6_740,
    traders: 219,
    liquidity: 2_000,
    series: series(55, 20, 6 * HOUR, BASE - 6 * 24 * HOUR, 100, 100, [0, 0.02]),
    trades: trades(55, 8, BASE - 20 * HOUR),
    affiliated: true,
    winner: 'b',
    marketPda: '5xSFHztHnePutDVfSkXruCoEPtuKCWoPCK78BcK6VwA4',
    evidence: [
      { label: 'Start snapshot', sha256: '1f0a9b…3c44', memoSig: '46C88z…mqi3M', t: BASE - 6 * 24 * HOUR },
      { label: 'End snapshot', sha256: 'e77d02…b9a1', memoSig: '4MTFQv…FHGkJ', t: BASE - 20 * HOUR },
    ],
  },
];

/* ── Extra demo markets (appended so the original IDs/order stay intact) ── */
MARKETS.push(
  {
    id: 'zed-vs-sable-subathon',
    kind: 'live_battle',
    title: 'ZedZoom vs Sable',
    question: 'Who hits the higher peak live viewers on Twitch during tonight’s subathon window (until the timer ends)?',
    platform: 'twitch',
    metric: 'Peak live viewers',
    metricUnit: 'viewers',
    a: creators.zed,
    b: creators.sable,
    startTs: BASE - 3 * HOUR,
    endTs: BASE + HOUR + 4 * 60_000,
    status: 'live',
    priceA: 0.47,
    volume: 9_640,
    traders: 311,
    liquidity: 4_000,
    series: series(66, 30, 6 * 60_000, BASE - 3 * HOUR, 14_100, 15_300, [0.014, 0.006]),
    trades: trades(66, 12, BASE),
    affiliated: false,
  },
  {
    id: 'pandora-vs-bruno-week',
    kind: 'battle',
    title: 'Pixel Pandora vs Bruno Bytes',
    question: 'Who gains more TikTok followers from Mon 30 Nov 00:00 to Sun 6 Dec 23:59 UTC?',
    platform: 'tiktok',
    metric: 'Followers gained',
    metricUnit: 'followers',
    a: creators.pandora,
    b: creators.bruno,
    startTs: BASE - 4 * 24 * HOUR,
    endTs: BASE + 2 * 24 * HOUR + 6 * HOUR,
    status: 'live',
    priceA: 0.62,
    volume: 21_480,
    traders: 655,
    liquidity: 8_000,
    series: series(77, 24, 4 * HOUR, BASE - 4 * 24 * HOUR, 41_000, 38_500, [0.04, 0.031]),
    trades: trades(77, 12, BASE),
    affiliated: true,
  },
  {
    id: 'zed-15k-tonight',
    kind: 'over_under',
    title: 'ZedZoom over 15K peak viewers?',
    question: 'Will ZedZoom peak above 15,000 live viewers on Twitch before the stream window closes tonight?',
    platform: 'twitch',
    metric: 'Peak live viewers',
    metricUnit: 'viewers',
    a: creators.zed,
    threshold: 15_000,
    startTs: BASE - HOUR,
    endTs: BASE + HOUR + 12 * 60_000,
    status: 'live',
    priceA: 0.54,
    volume: 2_870,
    traders: 96,
    liquidity: 1_500,
    series: series(88, 18, 5 * 60_000, BASE - HOUR, 13_200, null, [0.008, 0]),
    trades: trades(88, 10, BASE),
    affiliated: true,
  },
  {
    id: 'lumi-1m',
    kind: 'milestone',
    title: 'Lumi Lux to 1M followers?',
    question: 'Will Lumi Lux reach 1,000,000 Instagram followers before 24 Dec 23:59 UTC?',
    platform: 'instagram',
    metric: 'Followers',
    metricUnit: 'followers',
    a: creators.lumi,
    threshold: 1_000_000,
    startTs: BASE - 72 * HOUR,
    endTs: BASE + 20 * 24 * HOUR,
    status: 'live',
    priceA: 0.72,
    volume: 5_310,
    traders: 174,
    liquidity: 2_000,
    series: series(99, 20, 3 * HOUR, BASE - 72 * HOUR, 951_000, null, [0.0011, 0]),
    trades: trades(99, 8, BASE),
    affiliated: true,
  },
  {
    id: 'tavi-vs-juno-premiere',
    kind: 'battle',
    title: 'Tavi Tunes vs Juno Eats',
    question: 'Whose Saturday premiere has more YouTube views 24h after it goes live?',
    platform: 'youtube',
    metric: 'Views at 24h',
    metricUnit: 'views',
    a: creators.tavi,
    b: creators.juno,
    startTs: BASE + 9 * HOUR,
    endTs: BASE + 33 * HOUR,
    status: 'upcoming',
    priceA: 0.5,
    volume: 0,
    traders: 0,
    liquidity: 1_500,
    series: [],
    trades: [],
    affiliated: false,
  },
);

/** Top predictors (fictional wallets) for the home leaderboard. */
export interface Predictor {
  wallet: string;
  pnl: number; // USDC, all time
  winRate: number; // 0..1
  streak: number; // current consecutive wins
  bets: number;
}
export const TOP_PREDICTORS: Predictor[] = [
  { wallet: 'Hq8T…v1Ys', pnl: 2_184.4, winRate: 0.71, streak: 7, bets: 58 },
  { wallet: '7xKp…9QeR', pnl: 1_612.9, winRate: 0.66, streak: 4, bets: 73 },
  { wallet: 'Ec2R…Jt7N', pnl: 1_095.2, winRate: 0.62, streak: 5, bets: 41 },
  { wallet: 'Bz3m…Lk2P', pnl: 744.0, winRate: 0.58, streak: 2, bets: 66 },
  { wallet: '9fWc…Pm4D', pnl: 391.6, winRate: 0.55, streak: 3, bets: 29 },
];

/** Recent big wins for the live ticker (fictional wallets; settled market IDs). */
export const RECENT_WINS: { wallet: string; marketId: string; side: 'a' | 'b'; payout: number }[] = [
  { wallet: 'Hq8T…v1Ys', marketId: 'kairo-vs-rook-followers', side: 'b', payout: 182.4 },
  { wallet: 'Ec2R…Jt7N', marketId: 'kairo-vs-rook-followers', side: 'b', payout: 96.1 },
];

export const POSITIONS: Position[] = [
  { marketId: 'nova-vs-kairo-peak', side: 'a', shares: 34.2, cost: 18 },
  { marketId: 'mila-vs-dex-week', side: 'b', shares: 21.9, cost: 12 },
  { marketId: 'kairo-vs-rook-followers', side: 'b', shares: 40.5, cost: 20 },
];

export const marketById = (id: string) => MARKETS.find((m) => m.id === id);
