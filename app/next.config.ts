import type { NextConfig } from 'next';

/** The Solana RPC the browser talks to (src/hypewar/chain.ts), plus its WebSocket twin: web3.js confirms
 *  transactions over wss on the same host (port + 1 when the URL names a port). */
function rpcOrigins(): string[] {
  const u = new URL(process.env.NEXT_PUBLIC_SOLANA_RPC_URL || 'https://api.devnet.solana.com');
  const ws = new URL(u.origin);
  ws.protocol = u.protocol === 'https:' ? 'wss:' : 'ws:';
  if (u.port) ws.port = String(Number(u.port) + 1);
  return [u.origin, ws.origin];
}

const dev = process.env.NODE_ENV !== 'production';

/**
 * Content Security Policy. The guest wallet keeps a signing key in localStorage and signs without a prompt, so:
 *  - frame-ancestors 'none': no other site can load Hypewar in a hidden frame and steer a click onto "Lock it in";
 *  - scripts only from this site (no third-party script can read the key). Next.js needs inline scripts for its page
 *    data, so 'unsafe-inline' stays until pages move to per-request nonces (middleware + dynamic rendering);
 *  - the browser only calls this site (/api/hw) and the Solana RPC.
 * Wallet extensions (Phantom, Solflare…) run as content scripts and aren't limited by the page's CSP.
 */
const CSP = [
  "default-src 'self'",
  `script-src 'self' 'unsafe-inline'${dev ? " 'unsafe-eval'" : ''}`,
  "style-src 'self' 'unsafe-inline'", // React style props, ApexCharts
  "img-src 'self' data: blob: https:", // Twitch avatars, wallet icons (data:)
  "font-src 'self' data:", // next/font serves the fonts from this site
  `connect-src 'self' ${rpcOrigins().join(' ')}${dev ? ' ws:' : ''}`,
  "worker-src 'self' blob:",
  "frame-src 'none'",
  "frame-ancestors 'none'",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  ...(dev ? [] : ['upgrade-insecure-requests']),
].join('; ');

const SECURITY_HEADERS = [
  { key: 'Content-Security-Policy', value: CSP },
  { key: 'X-Frame-Options', value: 'DENY' }, // older browsers that ignore frame-ancestors
  { key: 'X-Content-Type-Options', value: 'nosniff' },
  { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
  { key: 'Permissions-Policy', value: 'camera=(), microphone=(), geolocation=()' },
];

const nextConfig: NextConfig = {
  async headers() {
    return [{ source: '/:path*', headers: SECURITY_HEADERS }];
  },
  // Proof files (raw Twitch readings) at www.hypewar.fun/evidence/..., forwarded to the API like every other call.
  async rewrites() {
    return [{ source: '/evidence/:path*', destination: '/api/hw/evidence/:path*' }];
  },
  // Solana libs (Anchor's NodeWallet path) reference Node built-ins that are never
  // called in the browser — stub them out of the client bundle.
  webpack(config, { isServer }) {
    if (!isServer) {
      config.resolve.fallback = { ...(config.resolve.fallback ?? {}), fs: false, path: false, os: false, crypto: false };
    }
    return config;
  },
};

export default nextConfig;
